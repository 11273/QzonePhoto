import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { compileFunction } from 'node:vm'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import ffmpeg from 'ffmpeg-static'
import { build } from 'esbuild'
import axios from 'axios'
import { RollingDownloadThroughput } from '../src/shared/download-throughput.mjs'
import { createArchiveMediaFixture } from './fixtures/archive-media.mjs'
import { toCountBucket, toDurationBucket } from '../src/main/services/telemetry-safety.mjs'

const mediaDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'qzone-archive-media-'))
await createArchiveMediaFixture(mediaDirectory)
const videoBytes = await fs.readFile(path.join(mediaDirectory, 'sample.mp4'))
test.after(() => fs.rm(mediaDirectory, { recursive: true, force: true }))

const root = fileURLToPath(new URL('../', import.meta.url))
const boundaries = {
  electron:
    'export const app = {}, dialog = {}, shell = { openPath: async (file) => __runtime.opened.push(file) && "" }',
  axios:
    'export default new Proxy(__runtime.axios, { apply(target, self, args) { return target({ ...args[0], url: args[0].url.replace(/^https:/,"http:"), proxy: false, httpAgent: __runtime.agent }) } })',
  '@electron-toolkit/utils': 'export const is = { dev: false }',
  '@main/core/logger': 'export default { error() {}, warn() {} }',
  '@main/services/app-telemetry':
    'export const reportHealthEvent = (payload) => __runtime.report(payload); export const telemetryBuckets = __runtime.buckets'
}
const bundle = await build({
  entryPoints: [path.join(root, 'src/main/services/main/download.js')],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  packages: 'external',
  alias: { '@main': path.join(root, 'src/main'), '@shared': path.join(root, 'src/shared') },
  plugins: [
    {
      name: 'archive-loopback',
      setup(build) {
        build.onResolve({ filter: /.*/ }, ({ path }) =>
          Object.hasOwn(boundaries, path) ? { path, namespace: 'boundary' } : undefined
        )
        build.onLoad({ filter: /.*/, namespace: 'boundary' }, ({ path }) => ({
          contents: boundaries[path],
          loader: 'js'
        }))
      }
    }
  ]
})

const waitUntil = async (condition) => {
  for (let count = 0; count < 800; count++) {
    if (await condition()) return
    await delay(10)
  }
  assert.fail('archive did not reach the expected state')
}
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/6N8AAAAASUVORK5CYII=',
  'base64'
)
const setup = async (t) => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qzone-feed-archive-'))
  const requests = []
  const controls = { fail: true, large: false, failEmoji: false }
  const server = http.createServer(async (req, res) => {
    requests.push({ url: req.url, cookie: req.headers.cookie || '' })
    if (
      (req.url === '/denied' && controls.fail) ||
      (req.url.includes('/qzone/em/') && controls.failEmoji)
    ) {
      res.writeHead(403)
      res.end('denied')
      return
    }
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: 'http://127.0.0.1/private' })
      res.end()
      return
    }
    if (req.url === '/invalid.mp4') {
      res.writeHead(200, { 'content-type': 'application/json' }).end('{"error":"expired"}')
      return
    }
    if (req.url === '/bad.m3u8') {
      res
        .writeHead(200, { 'content-type': 'application/vnd.apple.mpegurl' })
        .end(
          '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\nhttp://127.0.0.1/private\n#EXT-X-ENDLIST\n'
        )
      return
    }
    if (req.url === '/sample.m3u8' || /^\/segment-\d+\.ts$/.test(req.url)) {
      res.writeHead(200, {
        'content-type': req.url.endsWith('.ts') ? 'video/mp2t' : 'application/vnd.apple.mpegurl'
      })
      res.end(await fs.readFile(path.join(mediaDirectory, req.url.slice(1))))
      return
    }
    if (req.url.endsWith('.mp4')) {
      if (controls.fail && req.url === '/retry.mp4') {
        res.writeHead(403).end('expired')
        return
      }
      res.writeHead(200, { 'content-type': 'video/mp4' })
      res.end(videoBytes)
      return
    }
    res.writeHead(200, { 'content-type': 'image/png' })
    res.end(
      controls.large && req.url.includes('large')
        ? Buffer.concat([png, Buffer.alloc(128 * 1024)])
        : png
    )
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const agent = new http.Agent({ keepAlive: true })
  agent.createConnection = () => net.connect({ host: '127.0.0.1', port: server.address().port })
  const events = []
  const runtime = {
    agent,
    axios,
    opened: [],
    buckets: { count: toCountBucket, duration: toDurationBucket },
    report: (payload) => {
      events.push(structuredClone(payload))
      if (controls.telemetry === 'pending') return new Promise(() => {})
      if (controls.telemetry === 'reject') return Promise.reject(Error('analytics offline'))
      return Promise.resolve({ stored: true })
    }
  }
  const module = { exports: {} }
  compileFunction(bundle.outputFiles[0].text, ['require', 'module', 'exports', '__runtime'])(
    createRequire(import.meta.url),
    module,
    module.exports,
    runtime
  )
  const service = Object.assign(Object.create(module.exports.DownloadService.prototype), {
    db: { data: { tasks: [], settings: {}, batches: [] }, write: async () => {} },
    dbInitialized: true,
    downloadPath: directory,
    currentUin: '10001',
    activeTasks: new Map(),
    downloadingTasks: new Set(),
    cancelTokens: new Map(),
    downloadThroughput: new RollingDownloadThroughput(),
    taskThroughputs: new Map(),
    concurrency: 3,
    maxActiveTasksInMemory: 1000,
    updateTrigger: () => {}
  })
  t.after(async () => {
    service.processQueue = () => {}
    await service.cancelAll()
    service.speedLimiter?.setRate(0)
    clearTimeout(service._writeTimeout)
    clearTimeout(service.queueWakeTimer)
    agent.destroy()
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
    await fs.rm(directory, { recursive: true, force: true })
  })
  const start = (media = [], extra = {}) =>
    service.startFeedArchive(
      {
        title: '归档回归',
        feeds: [
          {
            tid: 'text',
            name: '测试',
            contentText: '纯文字\n完整正文',
            abstime: 1700000000,
            media: []
          },
          {
            tid: 'photos',
            name: '测试',
            contentText: '<img onerror=alert(1)>',
            abstime: 1700000100,
            media
          }
        ],
        ...extra
      },
      { uin: '10001', p_skey: 'synthetic-only' }
    )
  return {
    service,
    requests,
    controls,
    start,
    directory,
    opened: runtime.opened,
    events,
    task: (id) => service.getTaskFromDB(id)
  }
}

test('archive results report completed, partial and failed attempts without waiting for analytics', async (t) => {
  const app = await setup(t)
  app.controls.telemetry = 'pending'
  const complete = await app.start([], {
    sections: [{ key: 'blog', label: '日志', scope: 'loaded' }],
    contentOptions: { media: false, comments: false, likes: false }
  })
  await waitUntil(
    () => app.task(complete.taskId)?.status === 'completed' && !app.service.downloadingTasks.size
  )
  assert.equal(app.events.length, 1)
  assert.equal(app.events[0].event, 'export_succeeded')
  assert.equal(app.events[0].properties.status, 'completed')
  assert.equal(app.events[0].properties.mode, 'text')
  assert.equal(app.events[0].properties.scope, 'loaded')
  assert.equal(app.events[0].properties.target, 'blog')

  app.controls.telemetry = 'reject'
  const partial = await app.start([], { complete: false, warnings: ['private source failure'] })
  await waitUntil(
    () => app.task(partial.taskId)?.status === 'completed' && !app.service.downloadingTasks.size
  )
  assert.equal(app.events[1].event, 'export_succeeded')
  assert.equal(app.events[1].properties.status, 'partial')

  const failed = await app.start([{ origin: 'http://a.qpic.cn/denied' }])
  await waitUntil(
    () => app.task(failed.taskId)?.status === 'error' && !app.service.downloadingTasks.size
  )
  assert.equal(app.events[2].event, 'export_failed')
  assert.equal(app.events[2].success, false)
  assert.equal(app.events[2].properties.stage, 'save')
  app.controls.fail = false
  await app.service.retryTask(failed.taskId)
  await waitUntil(
    () => app.task(failed.taskId)?.status === 'completed' && !app.service.downloadingTasks.size
  )
  assert.equal(app.events[3].event, 'export_succeeded')
  assert.doesNotMatch(
    JSON.stringify(app.events),
    /private|synthetic|10001|测试|归档回归|http|p_skey|\/Users/
  )
})

test('real archive queue writes text and verified images locally; no cookie or remote media reaches HTML/JSON', async (t) => {
  const app = await setup(t)
  const result = await app.start([
    { origin: 'http://a.qpic.cn/first.jpg' },
    { origin: 'http://a.qpic.cn/second.jpg' }
  ])
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  const html = await fs.readFile(path.join(result.directory, 'index.html'), 'utf8')
  const records = JSON.parse(
    await fs.readFile(path.join(result.directory, '动态记录.json'), 'utf8')
  )
  assert.equal(records.records.length, 2)
  assert.equal(records.complete, true)
  assert.match(html, /纯文字\n完整正文/)
  assert.match(html, /&lt;img onerror=alert\(1\)&gt;/)
  assert.doesNotMatch(html, /src="http|synthetic-only|p_skey|<script>/)
  assert.equal((html.match(/<script/g) || []).length, 1)
  assert.match(
    await fs.readFile(path.join(result.directory, 'assets/archive.js'), 'utf8'),
    /showModal/
  )
  for (const media of records.records.flatMap((item) => item.media))
    assert.deepEqual(await fs.readFile(path.join(result.directory, media.file)), png)
  assert.equal(app.requests.length, 2)
  assert.ok(app.requests.every((request) => request.cookie.includes('synthetic-only')))
  assert.equal((await app.service.openFeedArchive(result.taskId)).success, true)
  assert.equal(app.opened[0], path.join(result.directory, 'index.html'))
})

test('failed archive queue persistence rolls back the unaccepted task and retries exactly once', async (t) => {
  const app = await setup(t)
  let fail = true
  app.service.db.write = async () => {
    if (fail) throw Error('database write failed')
  }
  await assert.rejects(
    app.start([{ origin: 'https://a.qpic.cn/first.jpg' }]),
    /database write failed/
  )
  assert.equal(app.service.db.data.tasks.length, 0)
  assert.equal(app.service.activeTasks.size, 0)
  assert.deepEqual(await fs.readdir(path.join(app.directory, '10001', '动态归档')), [])
  fail = false
  const result = await app.start([{ origin: 'https://a.qpic.cn/first.jpg' }])
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  assert.equal(app.service.db.data.tasks.length, 1)
})

test('emoji and avatars are downloaded without credentials, persist offline and retry without redownloading photos', async (t) => {
  const app = await setup(t)
  app.controls.failEmoji = true
  const result = await app.start([], {
    ownerUin: '10001',
    ownerName: '测试[em]e100[/em]',
    feeds: [
      {
        tid: 'one',
        uin: '10001',
        name: '测试[em]e100[/em]',
        contentText: '你好[em]e100[/em] [em]e100[/em]',
        media: [{ origin: 'http://a.qpic.cn/first.jpg' }]
      }
    ]
  })
  await waitUntil(
    () => app.task(result.taskId)?.status === 'error' && !app.service.downloadingTasks.size
  )
  app.controls.failEmoji = false
  await app.service.retryTask(result.taskId)
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  assert.equal(app.requests.filter((req) => req.url === '/first.jpg').length, 1)
  assert.equal(app.requests.filter((req) => req.url === '/qzone/em/e100.gif').length, 2)
  assert.equal(app.requests.filter((req) => req.url === '/qzone/10001/10001/100').length, 1)
  assert.ok(app.requests.filter((req) => req.url.includes('/qzone/')).every((req) => !req.cookie))
  const data = JSON.parse(await fs.readFile(path.join(result.directory, '动态记录.json'), 'utf8'))
  assert.equal(data.complete, true)
  assert.ok(data.owner.avatar)
  assert.ok(data.emojis.e100)
  assert.deepEqual(await fs.readFile(path.join(result.directory, data.emojis.e100)), png)
  const html = await fs.readFile(path.join(result.directory, 'index.html'), 'utf8')
  assert.doesNotMatch(html, /\[em\]|src="http|synthetic-only/)
})

test('text-only archive finishes without networking and preserves the JSON metadata', async (t) => {
  const app = await setup(t)
  const result = await app.start()
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  assert.equal(app.requests.length, 0)
  assert.equal(app.task(result.taskId).progress, 100)
  assert.match(await fs.readFile(path.join(result.directory, 'index.html'), 'utf8'), /2 条动态/)
})

test('the real archive queue never requests excluded media or interaction assets', async (t) => {
  const app = await setup(t)
  const result = await app.start([], {
    ownerUin: '10001',
    contentOptions: { media: false, comments: false, likes: false },
    feeds: [
      {
        tid: 'minimal',
        uin: '10001',
        contentText: '正文与表情[em]e100[/em]',
        cmtCount: 1,
        likeCount: 1,
        media: [
          { origin: 'http://a.qpic.cn/denied' },
          { type: 'video', raw: 'http://v.qq.com/retry.mp4' }
        ],
        comments: [
          {
            id: 'unselected',
            uin: '20002',
            text: 'excluded comment',
            media: [{ origin: 'http://a.qpic.cn/denied' }]
          }
        ],
        likers: [{ uin: '30003', name: 'excluded liker' }]
      }
    ]
  })
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  assert.ok(app.requests.every((request) => request.url.includes('/qzone/')))
  assert.equal(app.requests.length, 2)
  assert.equal(app.task(result.taskId).archive_warning_count, 0)
  const data = JSON.parse(await fs.readFile(path.join(result.directory, '动态记录.json'), 'utf8'))
  assert.equal(data.complete, true)
  assert.deepEqual(data.contentOptions, { media: false, comments: false, likes: false })
  assert.deepEqual(data.records[0].comments, [])
  assert.deepEqual(data.records[0].likers, [])
  assert.deepEqual(data.records[0].media, [])
  assert.doesNotMatch(JSON.stringify(data), /excluded|20002|30003/)
})

test('unavailable photo addresses preserve readable content and never report a missing video', async (t) => {
  const app = await setup(t)
  const result = await app.start([{ origin: 'https://untrusted.example/unavailable.jpg' }])
  await waitUntil(
    () => app.task(result.taskId)?.status === 'error' && !app.service.downloadingTasks.size
  )
  const task = app.task(result.taskId)
  assert.match(task.error, /1 张图片未取得可下载地址/)
  assert.match(task.error, /重新归档/)
  assert.doesNotMatch(task.error, /视频|重试补齐/)
  assert.equal(app.requests.length, 0)
  const html = await fs.readFile(path.join(result.directory, 'index.html'), 'utf8')
  assert.match(html, /完整正文/)
  assert.match(html, /1 张图片未取得可下载地址/)
  assert.equal((await app.service.openFeedArchive(result.taskId)).success, true)
})

test('a failed image keeps a readable partial archive; retry only downloads missing images', async (t) => {
  const app = await setup(t)
  const result = await app.start([
    { origin: 'http://a.qpic.cn/ok' },
    { origin: 'http://a.qpic.cn/denied' }
  ])
  await waitUntil(
    () => app.task(result.taskId)?.status === 'error' && !app.service.downloadingTasks.size
  )
  assert.ok(app.task(result.taskId).progress < 100)
  assert.match(await fs.readFile(path.join(result.directory, 'index.html'), 'utf8'), /完整正文/)
  assert.equal((await app.service.openFeedArchive(result.taskId)).success, true)
  app.controls.fail = false
  await app.service.retryTask(result.taskId)
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  assert.equal(app.requests.filter((item) => item.url === '/ok').length, 1)
  assert.equal(app.requests.filter((item) => item.url === '/denied').length, 2)
  assert.equal(
    JSON.parse(await fs.readFile(path.join(result.directory, '动态记录.json'), 'utf8')).complete,
    true
  )
})

test('shared limit, prompt pause, immediate resume and returning to unlimited preserve files and queue state', async (t) => {
  const app = await setup(t)
  app.controls.large = true
  await app.service.setSpeedLimit(32 * 1024)
  const result = await app.start([{ origin: 'http://a.qpic.cn/large' }])
  await waitUntil(() => app.service.getSpeedLimiter().queue.length > 0)
  const started = performance.now()
  await app.service.pauseTask(result.taskId)
  assert.equal(app.events.length, 0, 'pausing is not an export failure')
  await app.service.resumeTask(result.taskId)
  await app.service.setSpeedLimit(0)
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  assert.ok(performance.now() - started < 1500)
  assert.equal(app.requests.length, 2)
  assert.equal(app.service.cancelTokens.size, 0)
  assert.equal(app.service.getSpeedLimiter().queue.length, 0)
  assert.deepEqual(
    app.events.map((event) => event.event),
    ['export_succeeded']
  )
  const images = await fs.readdir(path.join(result.directory, 'images'))
  assert.deepEqual(images, ['image-000001.png'])
  assert.deepEqual(
    await fs.readFile(path.join(result.directory, 'images', images[0])),
    Buffer.concat([png, Buffer.alloc(128 * 1024)])
  )
})

test('redirects to local services are refused, and deleting an active archive cannot recreate it', async (t) => {
  const app = await setup(t)
  const result = await app.start([{ origin: 'http://a.qpic.cn/redirect' }])
  await waitUntil(
    () => app.task(result.taskId)?.status === 'error' && !app.service.downloadingTasks.size
  )
  assert.equal(
    app.requests.some((item) => item.url === '/private'),
    false
  )
  app.controls.large = true
  await app.service.setSpeedLimit(1024)
  const active = await app.start([{ origin: 'http://a.qpic.cn/large' }])
  await waitUntil(() => app.service.getSpeedLimiter().queue.length > 0)
  await app.service.deleteTask(active.taskId, true)
  await delay(40)
  assert.equal(app.events.length, 1, 'deleting the active archive cannot report a false failure')
  assert.equal(app.task(active.taskId), null)
  assert.equal(await fs.stat(active.directory).catch(() => null), null)
  assert.equal(app.service.downloadingTasks.size, 0)
})

test('archive and ordinary image downloads consume one shared total bandwidth budget', async (t) => {
  const app = await setup(t)
  app.controls.large = true
  await app.service.setSpeedLimit(128 * 1024)
  const started = performance.now()
  const archive = await app.start([{ origin: 'http://a.qpic.cn/large-archive' }])
  const task = app.service.createTask({
    url: 'http://a.qpic.cn/large-normal',
    filename: 'normal.png',
    directory: app.directory,
    type: 'image'
  })
  app.service.db.data.tasks.push(task)
  app.service.activeTasks.set(task.id, task)
  app.service.processQueue()
  await waitUntil(() =>
    [archive.taskId, task.id].every((id) => app.task(id)?.status === 'completed')
  )
  const elapsed = performance.now() - started
  assert.ok(elapsed >= (((png.length + 128 * 1024) * 2) / (128 * 1024)) * 970, String(elapsed))
  assert.ok(elapsed < 5000)
  assert.equal(app.service.getSpeedLimit(), 128 * 1024)
  t.diagnostic(`archive + image at total 128KB/s: ${Math.round(elapsed)}ms`)
})

test('a paused archive resumes from its persisted records after memory is reloaded', async (t) => {
  const app = await setup(t)
  app.controls.large = true
  await app.service.setSpeedLimit(32 * 1024)
  const result = await app.start([
    { origin: 'http://a.qpic.cn/small' },
    { origin: 'http://a.qpic.cn/large' }
  ])
  await waitUntil(
    () => app.task(result.taskId)?.downloaded >= 1 && app.service.getSpeedLimiter().queue.length > 0
  )
  await app.service.cancelAll()
  app.service.clearMemoryData()
  app.service.loadActiveTasks()
  app.service.setFeedArchiveAuth({ uin: '10001', p_skey: 'synthetic-only' })
  await app.service.resumeTask(result.taskId)
  await app.service.setSpeedLimit(0)
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  assert.equal(app.requests.filter((item) => item.url === '/small').length, 1)
  assert.equal(app.requests.filter((item) => item.url === '/large').length, 2)
  assert.equal(
    (await fs.readdir(result.directory)).some((name) => name.startsWith('.qzone-archive')),
    false
  )
})

test('unavailable originals fall back to a verified local image with an explicit quality note', async (t) => {
  const app = await setup(t)
  const result = await app.start([
    { origin: 'http://a.qpic.cn/denied', thumb: 'http://a.qpic.cn/thumbnail' }
  ])
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  assert.deepEqual(
    app.requests.map((item) => item.url),
    ['/denied', '/thumbnail']
  )
  assert.match(
    await fs.readFile(path.join(result.directory, 'index.html'), 'utf8'),
    /已保存可用预览图/
  )
})

test('archive saves verified MP4 and HLS locally, falls back from JSON errors and retries only missing video', async (t) => {
  const app = await setup(t)
  const result = await app.start([
    {
      type: 'video',
      pre: 'http://a.qpic.cn/cover',
      video_download_url: 'http://v.qq.com/invalid.mp4',
      raw: 'http://v.qq.com/sample.mp4'
    },
    { type: 'video', pre: 'http://a.qpic.cn/cover', raw: 'http://v.qq.com/sample.m3u8' },
    { type: 'video', raw: 'http://v.qq.com/retry.mp4' }
  ])
  await waitUntil(
    () => app.task(result.taskId)?.status === 'error' && !app.service.downloadingTasks.size
  )
  const partial = JSON.parse(
    await fs.readFile(path.join(result.directory, '动态记录.json'), 'utf8')
  )
  assert.equal(partial.complete, false)
  assert.ok(
    partial.records[0].media.slice(0, 2).every((media) => media.videoFile?.endsWith('.mp4'))
  )
  app.controls.fail = false
  await app.service.retryTask(result.taskId)
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  const data = JSON.parse(await fs.readFile(path.join(result.directory, '动态记录.json'), 'utf8'))
  assert.equal(data.complete, true)
  assert.doesNotMatch(JSON.stringify(data), /https?:|synthetic-only/)
  assert.equal(app.requests.filter((req) => req.url === '/sample.mp4').length, 1)
  assert.equal(app.requests.filter((req) => req.url === '/sample.m3u8').length, 1)
  assert.equal(app.requests.filter((req) => req.url === '/retry.mp4').length, 2)
  const media = data.records[0].media
  assert.deepEqual(await fs.readFile(path.join(result.directory, media[0].videoFile)), videoBytes)
  for (const item of media) {
    const file = await fs.readFile(path.join(result.directory, item.videoFile))
    assert.equal(file.toString('ascii', 4, 8), 'ftyp')
    assert.ok(file.length > 10000)
    await promisify(execFile)(ffmpeg, [
      '-nostdin',
      '-v',
      'error',
      '-i',
      path.join(result.directory, item.videoFile),
      '-f',
      'null',
      '-'
    ])
  }
  const html = await fs.readFile(path.join(result.directory, 'index.html'), 'utf8')
  assert.equal((html.match(/<video /g) || []).length, 3)
  assert.doesNotMatch(html, /autoplay|src="http|synthetic-only/)
  assert.match(html, /preload="none"/)
})

test('video archive shares the total limit, pauses promptly and resumes without corrupt files or stale partials', async (t) => {
  const app = await setup(t)
  await app.service.setSpeedLimit(32 * 1024)
  const result = await app.start([{ type: 'video', raw: 'http://v.qq.com/sample.mp4' }])
  await waitUntil(() => app.service.getSpeedLimiter().queue.length > 0)
  const started = performance.now()
  await app.service.pauseTask(result.taskId)
  await app.service.resumeTask(result.taskId)
  await app.service.setSpeedLimit(0)
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  assert.ok(performance.now() - started < 1500)
  const files = await fs.readdir(path.join(result.directory, 'videos'))
  assert.equal(files.length, 1)
  assert.match(files[0], /\.mp4$/)
  assert.deepEqual(await fs.readFile(path.join(result.directory, 'videos', files[0])), videoBytes)
  assert.equal(app.service.getSpeedLimiter().queue.length, 0)
  assert.equal(app.service.cancelTokens.size, 0)
})

test('archive HLS refuses segments outside QQ hosts before any local service request', async (t) => {
  const app = await setup(t)
  const result = await app.start([{ type: 'video', raw: 'http://v.qq.com/bad.m3u8' }])
  await waitUntil(
    () => app.task(result.taskId)?.status === 'error' && !app.service.downloadingTasks.size
  )
  assert.equal(
    app.requests.some((req) => req.url === '/private'),
    false
  )
  assert.deepEqual(await fs.readdir(path.join(result.directory, 'videos')), [])
})

test('HLS archive pauses during segment transfer, closes its merger and resumes with existing covers', async (t) => {
  const app = await setup(t)
  await app.service.setSpeedLimit(32 * 1024)
  const result = await app.start([
    { type: 'video', pre: 'http://a.qpic.cn/cover', raw: 'http://v.qq.com/sample.m3u8' }
  ])
  await waitUntil(
    () =>
      app.requests.some((req) => req.url.endsWith('.ts')) &&
      app.service.getSpeedLimiter().queue.length > 0
  )
  const started = performance.now()
  await app.service.pauseTask(result.taskId)
  await waitUntil(() => app.service.cancelTokens.size === 0)
  assert.equal(app.service.cancelTokens.size, 0)
  assert.deepEqual(await fs.readdir(path.join(result.directory, 'videos')), [])
  assert.ok(performance.now() - started < 1500)
  await app.service.resumeTask(result.taskId)
  await app.service.setSpeedLimit(0)
  await waitUntil(() => app.task(result.taskId)?.status === 'completed')
  assert.equal(app.requests.filter((req) => req.url === '/cover').length, 1)
  const record = JSON.parse(await fs.readFile(path.join(result.directory, '动态记录.json'), 'utf8'))
    .records[0]
  await promisify(execFile)(ffmpeg, [
    '-nostdin',
    '-v',
    'error',
    '-i',
    path.join(result.directory, record.media[0].videoFile),
    '-f',
    'null',
    '-'
  ])
})

test('social data and participant media are stored offline; partial archives can delete just the task or all local files', async (t) => {
  const app = await setup(t)
  for (const deleteFile of [false, true]) {
    const result = await app.start([], {
      feeds: [
        {
          tid: 'social',
          name: '测试',
          cmtCount: 2,
          likeCount: 1,
          commentsComplete: true,
          likesComplete: true,
          comments: [
            {
              id: 'one',
              uin: '20002',
              author: '甲',
              text: '评论[em]e100[/em]',
              media: [{ origin: 'http://a.qpic.cn/denied' }],
              responses: [
                { id: 'reply', uin: '20003', author: '乙', text: '回复', targetNick: '甲' }
              ]
            }
          ],
          likers: [{ uin: '20002', name: '甲' }]
        }
      ]
    })
    await waitUntil(
      () => app.task(result.taskId)?.status === 'error' && !app.service.downloadingTasks.size
    )
    const html = await fs.readFile(path.join(result.directory, 'index.html'), 'utf8')
    const data = JSON.parse(await fs.readFile(path.join(result.directory, '动态记录.json'), 'utf8'))
    assert.match(html, /已保存的评论与回复/)
    assert.ok(data.records[0].comments[0].avatar)
    assert.ok(data.records[0].likers[0].avatar)
    assert.equal(data.complete, false)
    assert.doesNotMatch(html, /src="http|synthetic-only/)
    assert.ok(app.requests.filter((req) => req.url.includes('/qzone/')).every((req) => !req.cookie))
    await app.service.deleteTask(result.taskId, deleteFile)
    assert.equal(app.task(result.taskId), null)
    assert.equal(!!(await fs.stat(result.directory).catch(() => null)), !deleteFile)
  }
})
