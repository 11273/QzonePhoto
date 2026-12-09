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

const setup = (submit = async () => ({ taskId: 'saved' })) => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { QzoneAPI: { download: { startFeedArchive: submit } } }
  })
  setActivePinia(createPinia())
  const store = useArchiveStore()
  let account = '10001'
  const begin = () =>
    store.begin({
      accountUin: account,
      label: '我的空间',
      sections: [{ key: 'blog', label: '日志' }],
      isCurrent: () => account === '10001'
    })
  return {
    store,
    begin,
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
