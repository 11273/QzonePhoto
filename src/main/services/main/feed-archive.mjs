import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import axios from 'axios'
import {
  archiveImageUrl,
  buildFeedArchiveFiles,
  normalizeFeedArchive,
  upgradeFeedArchiveSnapshot,
  feedArchiveStyle,
  feedArchiveScript
} from '../../../shared/feed-archive.mjs'
import { RollingDownloadThroughput } from '../../../shared/download-throughput.mjs'
import { readMediaFileSignature } from '../../utils/download-media-file.mjs'
import {
  isTransientDownloadError,
  retryAfterMilliseconds
} from '../../../shared/download-concurrency.mjs'

const sourceName = '.qzone-archive-source.json'
const stateName = '.qzone-archive-state.json'
const assetPath = /^images\/image-\d{6}\.(?:jpg|png|gif|webp|bmp|avif|heic|heif)$/
const uin = (value) => String(value || '').replace(/^o/, '')

const writeJson = async (file, value) => {
  const temporary = `${file}.tmp`
  await fs.writeFile(temporary, JSON.stringify(value), { mode: 0o600 })
  await fs.rename(temporary, file)
}

export const feedArchiveDirectory = (task) => {
  if (!task.directory || !task.filename || path.basename(task.filename) !== task.filename)
    throw new Error('归档位置无效')
  return path.join(task.directory, task.filename)
}

export function setFeedArchiveAuth(service, headers = {}) {
  if (uin(headers.uin) === uin(service.currentUin)) {
    service.feedArchiveHeaders = service.buildQzoneImageRequestHeaders({}, headers, headers)
  }
}

export async function startFeedArchive(service, input, headers) {
  if (!service.currentUin || !service.dbInitialized) throw new Error('请先登录再归档')
  const account = service.currentUin
  const database = service.db
  if (headers?.uin && uin(headers.uin) !== uin(account))
    throw new Error('登录账号已变化，请重新打开归档')
  const snapshot = normalizeFeedArchive(input)
  const directory = path.join(
    service.downloadPath,
    service.sanitizeFilename(uin(service.currentUin)),
    '动态归档'
  )
  const date = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)
  const filename = `${date}_${service.sanitizeFilename(snapshot.title).slice(0, 50)}_${crypto.randomUUID().slice(0, 8)}`
  const output = path.join(directory, filename)
  await fs.mkdir(output, { recursive: true })
  await writeJson(path.join(output, sourceName), snapshot)
  if (service.currentUin !== account || service.db !== database) {
    await fs.rm(output, { recursive: true, force: true })
    throw new Error('登录账号已变化，归档已停止')
  }
  const task = service.createTask({
    url: '',
    filename,
    directory,
    type: 'feed-archive',
    total: snapshot.assets.length + 1,
    thumbnailUrl: ''
  })
  task.backup_title = `${snapshot.title} · 离线归档`
  task.backup_detail = `${snapshot.feeds.length} 条动态，等待保存 ${snapshot.assets.length} 张图片`
  task.output_path = output
  setFeedArchiveAuth(service, headers)
  service.db.data.tasks.push(task)
  service.activeTasks.set(task.id, task)
  await service.db.write()
  service.triggerUpdate([task.id])
  service.processQueue()
  return {
    taskId: task.id,
    directory: output,
    feedCount: snapshot.feeds.length,
    imageCount: snapshot.assets.length,
    complete: snapshot.complete
  }
}

// The archive has one transfer in flight, uses the existing total limit, and never executes remote markup.
export async function downloadArchiveImage({
  url,
  destination,
  limiter,
  cancelToken,
  headers = {},
  onData = () => {}
}) {
  if (!archiveImageUrl(url)) throw new Error('图片地址不是受支持的 QQ 空间图片地址')
  let response
  let transfer
  let writer
  const abort = (reason) => {
    response?.data.destroy()
    transfer?.destroy(reason)
    writer?.destroy(reason)
  }
  cancelToken.token.subscribe(abort)
  try {
    cancelToken.token.throwIfRequested()
    response = await axios({
      method: 'get',
      url,
      responseType: 'stream',
      timeout: 30000,
      maxRedirects: 5,
      cancelToken: cancelToken.token,
      headers: { 'User-Agent': 'Mozilla/5.0', ...headers },
      beforeRedirect: (options) => {
        if (!archiveImageUrl(`${options.protocol}//${options.hostname}${options.path}`))
          throw new Error('图片跳转到了不支持的地址')
      }
    })
    if (
      /^(?:text\/|application\/(?:json|xml|javascript|xhtml))/i.test(
        String(response.headers['content-type'] || '')
      )
    )
      throw new Error('图片地址返回了网页或错误信息')
    transfer = limiter.createStream((waiting) =>
      response.request?.setTimeout?.(waiting ? 0 : 30000)
    )
    transfer.on('data', onData)
    writer = createWriteStream(destination, { mode: 0o600 })
    await pipeline(response.data, transfer, writer)
    cancelToken.token.throwIfRequested()
    const media = await readMediaFileSignature(destination)
    if (media?.kind !== 'image') throw new Error('返回的文件不是有效图片')
    return media
  } catch (error) {
    response?.data.destroy()
    error.response?.data?.destroy?.()
    transfer?.destroy()
    writer?.destroy()
    await fs.rm(destination, { force: true })
    throw error
  } finally {
    cancelToken.token.unsubscribe(abort)
  }
}

const cancelledDelay = (milliseconds, token) =>
  new Promise((resolve, reject) => {
    token.throwIfRequested()
    const abort = (reason) => {
      clearTimeout(timer)
      token.unsubscribe(abort)
      reject(reason)
    }
    const timer = setTimeout(() => {
      token.unsubscribe(abort)
      resolve()
    }, milliseconds)
    token.subscribe(abort)
  })

export async function executeFeedArchive(service, task) {
  if (service.downloadingTasks.has(task.id)) return
  const cancelToken = axios.CancelToken.source()
  let finish
  cancelToken.archiveDone = new Promise((resolve) => {
    finish = resolve
  })
  service.downloadingTasks.add(task.id)
  service.cancelTokens.set(task.id, cancelToken)
  service.taskThroughputs.set(task.id, new RollingDownloadThroughput())
  task.status = 'downloading'
  task.speed = 0
  const account = service.currentUin
  const current = () => service.currentUin === account && service.activeTasks.get(task.id) === task
  const check = () => {
    cancelToken.token.throwIfRequested()
    if (!current()) throw new axios.CanceledError('归档已停止')
  }
  let snapshot
  let directory
  let saved = {}
  const writePage = async (finished) => {
    const files = buildFeedArchiveFiles(snapshot, saved, { finished })
    await writeJson(path.join(directory, stateName), saved)
    await fs.writeFile(path.join(directory, 'index.html.tmp'), files.html, { mode: 0o600 })
    await fs.rename(path.join(directory, 'index.html.tmp'), path.join(directory, 'index.html'))
    await fs.writeFile(path.join(directory, '动态记录.json'), files.json, { mode: 0o600 })
    return files
  }
  try {
    check()
    directory = feedArchiveDirectory(task)
    snapshot = upgradeFeedArchiveSnapshot(
      JSON.parse(await fs.readFile(path.join(directory, sourceName), 'utf8'))
    )
    await writeJson(path.join(directory, sourceName), snapshot)
    saved = await fs
      .readFile(path.join(directory, stateName), 'utf8')
      .then(JSON.parse)
      .catch(() => ({}))
    await fs.mkdir(path.join(directory, 'images'), { recursive: true })
    await fs.mkdir(path.join(directory, 'assets'), { recursive: true })
    await fs.writeFile(path.join(directory, 'assets/archive.css'), feedArchiveStyle, {
      mode: 0o600
    })
    await fs.writeFile(path.join(directory, 'assets/archive.js'), feedArchiveScript, {
      mode: 0o600
    })
    await writePage(false)
    let processed = 0
    let lastSaved = Date.now()
    for (const asset of snapshot.assets) {
      check()
      if (!/^image-\d{6}$/.test(asset.id)) throw new Error('归档图片记录无效')
      let result = saved[asset.id]
      if (result?.file && assetPath.test(result.file)) {
        const media = await readMediaFileSignature(path.join(directory, result.file)).catch(
          () => null
        )
        if (media?.kind !== 'image') result = null
      } else result = null
      if (!result) {
        const temporary = path.join(directory, 'images', `${asset.id}.part`)
        for (const [index, url] of asset.urls.entries()) {
          check()
          let lastError
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const media = await downloadArchiveImage({
                url,
                destination: temporary,
                limiter: service.getSpeedLimiter(),
                cancelToken,
                headers:
                  asset.kind === 'emoji' || asset.kind === 'avatar'
                    ? {}
                    : service.buildDownloadRequestHeaders({
                        url,
                        request_headers: service.feedArchiveHeaders
                      }),
                onData: (chunk) => {
                  const now = Date.now()
                  service.downloadThroughput.record(chunk.length, now)
                  service.taskThroughputs.get(task.id)?.record(chunk.length, now)
                }
              })
              check()
              const file = `images/${asset.id}${media.extension}`
              await fs.rename(temporary, path.join(directory, file))
              result = { file, fallback: index > 0 }
              break
            } catch (error) {
              check()
              lastError = error
              if (attempt || !isTransientDownloadError(error)) break
              const retryAfter = error.response?.headers?.['retry-after']
              const waitMs = Math.max(
                500,
                Math.min(60000, retryAfterMilliseconds(retryAfter) || 1000)
              )
              await cancelledDelay(waitMs, cancelToken.token)
            }
          }
          if (result) break
          result = { error: String(lastError?.message || '图片未保存').slice(0, 160) }
          saved[asset.id] = result
          result = null
        }
      }
      if (result) saved[asset.id] = result
      processed++
      task.downloaded = processed
      task.total = snapshot.assets.length + 1
      task.progress = Math.min(99, Math.floor((processed / task.total) * 100))
      task.backup_detail = `${snapshot.feeds.length} 条动态，已保存 ${processed} / ${snapshot.assets.length} 项图片、头像与表情`
      await service.updateTaskInDB(task)
      service.triggerUpdate([task.id])
      if (Date.now() - lastSaved > 1000) {
        await writeJson(path.join(directory, stateName), saved)
        lastSaved = Date.now()
      }
    }
    check()
    const result = await writePage(true)
    check()
    task.downloaded = snapshot.assets.length + 1
    task.archive_warning_count = snapshot.warnings.length + (snapshot.complete ? 0 : 1)
    if (result.missing)
      throw new Error(`${result.missing} 项图片、头像或表情未保存，文字和时间已保留。请重试补齐。`)
    task.status = 'completed'
    task.progress = 100
    task.error = null
    task.backup_detail = `${snapshot.feeds.length} 条动态，${result.downloaded} 张图片${result.counts.emojis ? `，${result.counts.emojis} 个表情` : ''}${task.archive_warning_count ? '（部分动态未读全，详见归档说明）' : ''}`
    // Completed folders contain only the offline page, readable records and images.
    await fs.rm(path.join(directory, sourceName), { force: true }).catch(() => {})
    await fs.rm(path.join(directory, stateName), { force: true }).catch(() => {})
  } catch (error) {
    if (current() && snapshot && directory) await writePage(false).catch(() => {})
    if (!(cancelToken.token.reason && ['paused', 'waiting'].includes(task.status))) {
      task.status = axios.isCancel(error) ? 'cancelled' : 'error'
      task.error = axios.isCancel(error)
        ? null
        : String(error.message || '离线归档失败').slice(0, 180)
      task.backup_detail = task.error || '归档已停止，可稍后继续'
    }
  } finally {
    try {
      task.speed = 0
      if (current()) {
        await service.updateTaskInDB(task)
        await service.saveDatabase()
        service.triggerUpdate([task.id])
        if (task.status === 'completed') service.activeTasks.delete(task.id)
      }
    } finally {
      if (service.cancelTokens.get(task.id) === cancelToken) {
        service.cancelTokens.delete(task.id)
        service.downloadingTasks.delete(task.id)
        service.taskThroughputs.delete(task.id)
      }
      finish()
      setImmediate(() => service.processQueue())
    }
  }
}
