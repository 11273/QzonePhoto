import assert from 'node:assert/strict'
import test from 'node:test'
import { createPinia, setActivePinia } from 'pinia'
import { effectScope } from 'vue'
import { build } from 'esbuild'
import { compileFunction } from 'node:vm'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { useArchiveStore } from '../src/renderer/src/store/archive.store.js'
import { collectArchiveInteractions } from '../src/renderer/src/utils/feedArchive.js'
import { archiveTelemetryProperties } from '../src/shared/archive-telemetry.mjs'
import { sanitizeTelemetryProperties } from '../src/main/services/telemetry-safety.mjs'

const setup = (submit = async () => ({ taskId: 'saved' }), report) => {
  const events = []
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      QzoneAPI: {
        download: { startFeedArchive: submit },
        app: {
          reportHealth: (payload) => {
            events.push(structuredClone(payload))
            return report?.(payload)
          }
        }
      }
    }
  })
  setActivePinia(createPinia())
  const store = useArchiveStore()
  let account = '10001'
  const begin = (options = {}) =>
    store.begin({
      accountUin: account,
      label: '我的空间',
      sections: [{ key: 'blog', label: '日志' }],
      isCurrent: () => account === '10001',
      ...options
    })
  return {
    store,
    begin,
    events,
    switchAccount: () => {
      account = '20002'
    }
  }
}
const payload = () => ({
  complete: false,
  warnings: ['后续内容未读全'],
  feeds: [{ tid: 'one', contentText: '已经读取的正文' }]
})

test('archive analytics only serializes fixed choices and keeps omitted content compatible', () => {
  const properties = archiveTelemetryProperties({
    scope: 'loaded',
    sections: [{ key: 'blog' }, { key: 'blog' }, { key: '/Users/private/100012345' }],
    contentOptions: { media: false, comments: true, likes: false },
    ownerUin: '100012345',
    ownerName: 'private-owner',
    feeds: [{ contentText: 'private-text', comments: [{ text: 'private-reply' }] }]
  })
  assert.deepEqual(properties, {
    module: 'space_archive',
    source: 'space_archive',
    scope: 'loaded',
    target: 'blog',
    mode: 'comments'
  })
  assert.deepEqual(sanitizeTelemetryProperties(properties), properties)
  assert.doesNotMatch(JSON.stringify(properties), /private|100012345/)
  assert.equal(archiveTelemetryProperties().mode, 'media+comments+likes')
  assert.equal(
    archiveTelemetryProperties({ contentOptions: { media: false, comments: false, likes: false } })
      .mode,
    'text'
  )
})

test('archive lifecycle reports start and queue/read failures once without progress or private data', async () => {
  let attempt = 0
  const app = setup(async () => {
    if (!attempt++) throw Error('private failure /Users/private/100012345')
    return { taskId: 'saved' }
  })
  const task = app.begin({ scope: 'loaded', contentOptions: { likes: false } })
  assert.equal(app.begin(), null)
  app.store.visible = false
  app.store.show()
  task.updateSection('blog', { count: 20, processed: 10 })
  assert.equal(app.events.length, 1)
  assert.equal(app.events[0].event, 'export_started')
  assert.equal(app.events[0].properties.mode, 'media+comments')
  assert.equal(app.events[0].properties.scope, 'loaded')
  await app.store.save(task, payload())
  assert.equal(app.store.job.state, 'save-error')
  assert.equal(app.events[1].event, 'export_failed')
  assert.equal(app.events[1].properties.stage, 'queue')
  assert.equal(app.events[1].success, false)
  await app.store.retry()
  app.store.syncTask({ id: 'saved', status: 'paused' })
  app.store.syncTask({ id: 'saved', status: 'completed', progress: 100 })
  assert.equal(app.events.length, 2, 'queue polling cannot duplicate the main-process result event')
  assert.doesNotMatch(JSON.stringify(app.events), /private|10001|already|正文|后续内容/)
  const next = app.begin()
  app.store.fail(next, Error('private read failure'))
  app.store.fail(next, Error('late duplicate'))
  assert.equal(
    app.events.filter(
      (event) => event.properties.stage === 'collect' && event.event === 'export_failed'
    ).length,
    1
  )
})

test('slow, rejected and synchronously broken analytics cannot block collection or handoff', async () => {
  for (const report of [
    () => new Promise(() => {}),
    () => Promise.reject(Error('offline')),
    () => {
      throw Error('disabled')
    }
  ]) {
    const app = setup(async () => ({ taskId: 'saved' }), report)
    const task = app.begin()
    await app.store.save(task, payload())
    assert.equal(app.store.job.state, 'queued')
    assert.equal(app.store.job.taskId, 'saved')
    assert.equal(app.events.length, 1)
  }
})

test('archive collection outlives the originating pane and hands partial content directly to downloads', async () => {
  let saved
  const app = setup(async (snapshot) => {
    saved = snapshot
    return { taskId: 'saved' }
  })
  const scope = effectScope()
  const task = scope.run(app.begin)
  scope.stop()
  task.update({ count: 1, stage: '正在读取日志' })
  task.updateSection('blog', { count: 1, state: 'reading' })
  app.store.stop()
  assert.equal(task.shouldStop(), true)
  assert.equal(task.signal.aborted, false, 'soft stop retains the in-flight read')
  await app.store.save(task, payload())
  assert.equal(saved.feeds[0].contentText, '已经读取的正文')
  assert.equal(saved.complete, false)
  assert.equal(app.store.job.taskId, 'saved')
  assert.equal(app.store.busy, false)
})

test('failed handoff keeps an immutable snapshot for retry and ignores duplicate submissions', async () => {
  let attempts = 0,
    release
  const app = setup(async (snapshot) => {
    attempts++
    if (attempts === 1) throw Error('磁盘暂不可用')
    await new Promise((resolve) => {
      release = resolve
    })
    assert.equal(snapshot.feeds[0].contentText, '已经读取的正文')
    return { taskId: 'retry-saved' }
  })
  const task = app.begin(),
    original = payload()
  await app.store.save(task, original)
  original.feeds[0].contentText = '页面已经变化'
  assert.equal(app.store.job.state, 'save-error')
  assert.equal(app.store.busy, true)
  assert.equal(app.begin(), null, 'prepared content must not be replaced by a new job')
  const pending = app.store.retry()
  await app.store.retry()
  assert.equal(attempts, 2)
  release()
  await pending
  assert.equal(app.store.job.taskId, 'retry-saved')
})

test('account switches discard old collection and pending snapshots before further requests', async () => {
  let attempts = 0
  const app = setup(async () => {
    attempts++
    throw Error('offline')
  })
  const task = app.begin()
  await app.store.save(task, payload())
  app.switchAccount()
  await app.store.retry()
  assert.equal(attempts, 1)
  assert.equal(app.store.job, null)
  assert.equal(task.signal.aborted, true)
  assert.throws(task.check, { name: 'AbortError' })
})

test('late queue responses and progress updates cannot overwrite another job', async () => {
  let release
  const app = setup(
    () =>
      new Promise((resolve) => {
        release = resolve
      })
  )
  const first = app.begin()
  const pending = app.store.save(first, payload())
  app.store.reset()
  const next = app.begin()
  release({ taskId: 'old-account-task' })
  await pending
  app.store.syncTask({ id: 'old-account-task', status: 'completed', progress: 100 }, first.id)
  assert.equal(app.store.job.id, next.id)
  assert.equal(app.store.job.state, 'collecting')
  assert.equal(app.store.job.taskId, '')
})

test('soft stop preserves comment pages already read and skips further comments and likes', async () => {
  let stop = false,
    requests = 0
  const feeds = [
    { tid: 'one', appid: 311, cmtCount: 3, likeCount: 3 },
    { tid: 'two', appid: 311, inlineComments: [{ id: 'known', text: '列表已有评论' }] }
  ]
  const result = await collectArchiveInteractions(feeds, {
    shouldStop: () => stop,
    readComments: async (_feed, _initial, onPage) => {
      requests++
      onPage([{ id: 'read', text: '已经读取的评论' }])
      stop = true
      throw Error('停止后续读取')
    },
    readLikers: () => {
      throw Error('must not load likes after stop')
    }
  })
  assert.equal(requests, 1)
  assert.equal(result.complete, false)
  assert.equal(feeds[0].archiveComments[0].text, '已经读取的评论')
  assert.equal(feeds[1].archiveComments[0].text, '列表已有评论')
  assert.equal(feeds[0].archiveLikesComplete, false)
  assert.equal(feeds[1].archiveCommentsComplete, false)
})

test('single-task status reads use the current account task and preserve existing paginated reads', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const boundaries = {
    '@main/services/main/download': 'export class DownloadService {}',
    '@main/services/service-manager': 'export const ServiceNames = {DOWNLOAD:"download"}',
    '@shared/ipc-channels': 'export const IPC_DOWNLOAD = new Proxy({}, {get:(_target,key)=>key})',
    '@main/services/download-event-pusher':
      'export const downloadEventPusher = {setDownloadService(){},startPush(){}}'
  }
  const bundle = await build({
    entryPoints: [path.join(root, 'src/main/ipc/modules/download.ipc.js')],
    write: false,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    plugins: [
      {
        name: 'status-boundaries',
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
  const module = { exports: {} }
  compileFunction(bundle.outputFiles[0].text, ['require', 'module', 'exports'])(
    createRequire(import.meta.url),
    module,
    module.exports
  )
  const active = { id: 'active', progress: 72 },
    stored = { id: 'stored', status: 'completed' }
  let pages = 0
  const service = {
    activeTasks: new Map([['active', active]]),
    getTaskFromDB: (id) => (id === 'stored' ? stored : null),
    getTasks: () => {
      pages++
      return { tasks: [stored] }
    }
  }
  const handlers = module.exports.createDownloadHandlers({ get: () => service })
  assert.deepEqual(await handlers.GET_TASKS(null, { payload: { taskId: 'active' } }), {
    tasks: [active]
  })
  assert.deepEqual(await handlers.GET_TASKS(null, { payload: { taskId: 'stored' } }), {
    tasks: [stored]
  })
  assert.deepEqual(await handlers.GET_TASKS(null, { payload: { taskId: 'previous-account' } }), {
    tasks: []
  })
  assert.equal(pages, 0, 'status reads do not sort or copy the entire download history')
  assert.deepEqual(await handlers.GET_TASKS(null, { payload: { page: 1, pageSize: 50 } }), {
    tasks: [stored]
  })
  assert.equal(pages, 1)
})
