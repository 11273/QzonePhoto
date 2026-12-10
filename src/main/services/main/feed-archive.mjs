import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import axios from 'axios'
import { imageSize } from 'image-size'
import {
  archiveImageUrl,
  archiveVideoUrl,
  buildFeedArchiveFiles,
  normalizeFeedArchive,
  upgradeFeedArchiveSnapshot,
  feedArchiveStyle,
  feedArchiveScript
} from '../../../shared/feed-archive.mjs'
import { RollingDownloadThroughput } from '../../../shared/download-throughput.mjs'
import { readMediaFileSignature } from '../../utils/download-media-file.mjs'
import { downloadHlsVideo, isHlsDownload } from '../../utils/hls-download.mjs'
import {
  isTransientDownloadError,
  retryAfterMilliseconds
} from '../../../shared/download-concurrency.mjs'
import { archiveTelemetryProperties } from '../../../shared/archive-telemetry.mjs'
import { reportHealthEvent, telemetryBuckets } from '@main/services/app-telemetry'

const sourceName = '.qzone-archive-source.json'
const stateName = '.qzone-archive-state.json'
const assetPath =
  /^images\/image-\d{6}\.(?:jpg|png|gif|webp|bmp|avif|heic|heif)$|^videos\/video-\d{6}\.(?:mp4|mov|webm|avi)$/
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
  task.backup_detail = `${snapshot.feeds.length} 条${snapshot.sections?.length ? '记录' : '动态'}，等待保存 ${snapshot.assets.length} 项资源`
  task.output_path = output
  setFeedArchiveAuth(service, headers)
  service.db.data.tasks.push(task)
  service.activeTasks.set(task.id, task)
  try {
    await database.write()
  } catch (error) {
    // A rejected handoff must not leave an unacknowledged task that a retry duplicates.
    database.data.tasks = database.data.tasks.filter((item) => item.id !== task.id)
    service.activeTasks.delete(task.id)
    await fs.rm(output, { recursive: true, force: true }).catch(() => {})
    throw error
  }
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
  onData = () => {},
  kind = 'image',
  headersForUrl = () => headers
}) {
  const allowed = kind === 'video' ? archiveVideoUrl : archiveImageUrl
  const request = async (target, range, signal) => {
    if (!allowed(target)) throw new Error('媒体地址不是受支持的 QQ 空间地址')
    return axios({
      method: 'get',
      url: target,
      responseType: 'stream',
      timeout: 30000,
      maxRedirects: 5,
      cancelToken: cancelToken.token,
      signal,
      headers: {
        'User-Agent': 'Mozilla/5.0',
        ...headersForUrl(target),
        ...(range ? { Range: range } : {})
      },
      beforeRedirect: (options) => {
        if (
          !allowed(
            `${options.protocol}//${options.hostname}${options.port ? `:${options.port}` : ''}${options.path}`
          )
        )
          throw new Error('媒体跳转到了不支持的地址')
      }
    })
  }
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
    response = await request(url)
    if (kind === 'video' && isHlsDownload(url, response.headers['content-type'])) {
      // Segment fetching, merging, cancellation and total bandwidth are shared with normal video downloads.
      // HLS deliberately waits on the limiter; do not treat that wait as an HTTP timeout.
      response.request?.setTimeout?.(0)
      await downloadHlsVideo({
        url,
        filePath: destination,
        response,
        fetchResource: async (...args) => {
          const resource = await request(...args)
          resource.request?.setTimeout?.(0)
          return resource
        },
        limiter,
        cancelToken,
        onData
      })
      const media = await readMediaFileSignature(destination)
      if (media?.kind !== 'video') throw new Error('返回的文件不是有效视频')
      return media
    }
    if (
      /^(?:text\/|application\/(?:json|xml|javascript|xhtml))/i.test(
        String(response.headers['content-type'] || '')
      )
    )
      throw new Error('媒体地址返回了网页或错误信息')
    transfer = limiter.createStream((waiting) =>
      response.request?.setTimeout?.(waiting ? 0 : 30000)
    )
    transfer.on('data', onData)
    writer = createWriteStream(destination, { mode: 0o600 })
    await pipeline(response.data, transfer, writer)
    cancelToken.token.throwIfRequested()
    const media = await readMediaFileSignature(destination)
    if (media?.kind !== kind)
      throw new Error(kind === 'video' ? '返回的文件不是有效视频' : '返回的文件不是有效图片')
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

// Header-sized reads avoid holding large original photos in memory just to choose their layout.
async function imageDimensions(file) {
  const handle = await fs.open(file, 'r')
  try {
    const buffer = Buffer.alloc(64 * 1024)
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
    const info = imageSize(buffer.subarray(0, bytesRead))
    return [5, 6, 7, 8].includes(info.orientation)
      ? { width: info.height, height: info.width }
      : { width: info.width, height: info.height }
  } catch {
    return {}
  } finally {
    await handle.close()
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
  const startedAt = Date.now()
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
  let styleWritten = false
  const writePage = async (finished) => {
    const files = buildFeedArchiveFiles(snapshot, saved, { finished })
    if (!styleWritten) {
      await fs.writeFile(
        path.join(directory, 'assets/archive.css'),
        files.styles || feedArchiveStyle,
        { mode: 0o600 }
      )
      styleWritten = true
    }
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
    await fs.mkdir(path.join(directory, 'videos'), { recursive: true })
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
      const kind = asset.kind === 'video' ? 'video' : 'image'
      if (!(kind === 'video' ? /^video-\d{6}$/ : /^image-\d{6}$/).test(asset.id))
        throw new Error('归档媒体记录无效')
      const folder = kind === 'video' ? 'videos' : 'images'
      let result = saved[asset.id]
      if (
        result?.file &&
        assetPath.test(result.file) &&
        result.file.startsWith(`${folder}/${asset.id}.`)
      ) {
        const media = await readMediaFileSignature(path.join(directory, result.file)).catch(
          () => null
        )
        if (media?.kind !== kind) result = null
        else if (kind === 'image' && asset.kind === 'photo' && !result.width)
          Object.assign(result, await imageDimensions(path.join(directory, result.file)))
      } else result = null
      if (!result) {
        const temporary = path.join(directory, folder, `${asset.id}.part`)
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
                kind,
                headersForUrl: (target) =>
                  asset.kind === 'emoji' || asset.kind === 'avatar'
                    ? {}
                    : service.buildDownloadRequestHeaders({
                        url: target,
                        request_headers: service.feedArchiveHeaders
                      }),
                onData: (chunk) => {
                  const now = Date.now()
                  service.downloadThroughput.record(chunk.length, now)
                  service.taskThroughputs.get(task.id)?.record(chunk.length, now)
                }
              })
              check()
              const file = `${folder}/${asset.id}${media.extension}`
              await fs.rename(temporary, path.join(directory, file))
              result = {
                file,
                fallback: index > 0,
                ...(kind === 'image' && asset.kind === 'photo'
                  ? await imageDimensions(path.join(directory, file))
                  : {})
              }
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
          result = { error: String(lastError?.message || '媒体未保存').slice(0, 160) }
          saved[asset.id] = result
          result = null
        }
      }
      if (result) saved[asset.id] = result
      processed++
      task.downloaded = processed
      task.total = snapshot.assets.length + 1
      task.progress = Math.min(99, Math.floor((processed / task.total) * 100))
      task.backup_detail = `${snapshot.feeds.length} 条${snapshot.sections?.length ? '记录' : '动态'}，已处理 ${processed} / ${snapshot.assets.length} 项资源`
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
    task.archive_warning_count =
      snapshot.warnings.length + (snapshot.complete ? 0 : 1) + (result.interactionsComplete ? 0 : 1)
    if (result.missing) throw new Error(result.missingMessage)
    task.status = 'completed'
    task.progress = 100
    task.error = null
    task.backup_detail = `${snapshot.feeds.length} 条${snapshot.sections?.length ? '记录' : '动态'}，${result.downloaded} 张图片${result.counts.videos ? `，${result.counts.downloadedVideos} 个视频` : ''}${result.counts.comments ? `，${result.counts.comments} 条评论与回复` : ''}${result.counts.likers ? `，${result.counts.likers} 条点赞记录` : ''}${task.archive_warning_count ? '（部分数据未读全，详见归档说明）' : ''}`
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
        reportArchiveResult(task, snapshot, startedAt)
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

function reportArchiveResult(task, snapshot, startedAt) {
  try {
    const succeeded = task.status === 'completed'
    if (!succeeded && task.status !== 'error') return
    void reportHealthEvent({
      event: succeeded ? 'export_succeeded' : 'export_failed',
      page: 'main:archive',
      success: succeeded,
      ...(succeeded ? {} : { errorCode: 'archive_save_failed' }),
      properties: {
        ...archiveTelemetryProperties(snapshot),
        stage: 'save',
        status: succeeded ? (task.archive_warning_count ? 'partial' : 'completed') : 'failed',
        countBucket: telemetryBuckets.count(snapshot?.feeds?.length || 0),
        durationBucket: telemetryBuckets.duration(Date.now() - startedAt)
      }
    }).catch(() => {})
  } catch {
    // A slow, unavailable or disabled backend must not affect the download queue.
  }
}
