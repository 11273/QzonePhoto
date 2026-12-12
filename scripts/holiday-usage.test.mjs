import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { mountHolidayUsage, recordHolidayAction } from '../website/assets/holiday/holiday-usage.mjs'
import { watchSpringWelcome } from '../website/assets/holiday/spring-celebration.mjs'
import { watchSnowEdge } from '../website/assets/holiday/spring-snow.mjs'
import { claimDesktopWelcome } from '../src/renderer/src/theme/spring-welcome.mjs'

test('only visible campaigns count, and leaving a page preserves each manual click', (t) => {
  const doc = Object.assign(new EventTarget(), { documentElement: { dataset: {} }, hidden: false })
  globalThis.document = doc
  globalThis.window = new EventTarget()
  const events = []
  const usage = mountHolidayUsage((properties, unload) => events.push({ ...properties, unload }))
  t.after(() => {
    usage.destroy()
    delete globalThis.document
    delete globalThis.window
  })
  const change = (id) => {
    doc.documentElement.dataset.holidayCampaign = id
    usage.refresh()
  }
  change('console-preview')
  recordHolidayAction('fireworks_click')
  doc.hidden = true
  change('spring-festival-2027')
  assert.deepEqual(events, [])
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  usage.refresh()
  recordHolidayAction('fireworks_auto')
  for (let i = 0; i < 3; i++) recordHolidayAction('fireworks_click')
  recordHolidayAction('unrecognized')
  window.dispatchEvent(new Event('pagehide'))
  assert.deepEqual(
    events.map(({ action, count, unload }) => [action, count, unload]),
    [
      ['view', 1, false],
      ['fireworks_auto', 1, true],
      ['fireworks_click', 3, true]
    ]
  )
  recordHolidayAction('wish_draw')
  change('new-year-2027')
  assert.equal(events.at(-2).campaign, 'spring-festival-2027')
  assert.equal(events.at(-1).campaign, 'new-year-2027')
  change('')
  recordHolidayAction('download')
  assert.equal(events.length, 5)
})

test('each snow mask resolves relative to the shared stylesheet that paints the mound', () => {
  const sheet = new URL('../website/assets/holiday/spring-snow.css', import.meta.url)
  const css = readFileSync(sheet, 'utf8')
  for (const shape of ['snowcap', 'snowbank', 'snowdrift']) {
    const url = css.match(new RegExp('--spring-' + shape + ": url\\('([^']+)'\\)"))?.[1]
    assert.ok(url && existsSync(new URL(url, sheet)), shape)
  }
})

test('a slow scroll or a wheel jump clears an edge once until the card returns', (t) => {
  const controller = new AbortController()
  const pane = Object.assign(new EventTarget(), {
    scrollTop: 0,
    getBoundingClientRect: () => ({ top: 134 })
  })
  const cap = {
    isConnected: true,
    closest: () => pane,
    getBoundingClientRect: () => ({ top: 140 - pane.scrollTop, bottom: 163 - pane.scrollTop })
  }
  let frame
  globalThis.requestAnimationFrame = (fn) => {
    frame = fn
    return 1
  }
  globalThis.cancelAnimationFrame = () => {
    frame = undefined
  }
  t.after(() => {
    controller.abort()
    delete globalThis.requestAnimationFrame
    delete globalThis.cancelAnimationFrame
  })
  const events = []
  watchSnowEdge(
    cap,
    'feed',
    controller.signal,
    (edge) => {
      if (pane.scrollTop < 10) return false // 雪峰还没有碰到栏沿
      events.push(edge)
      return true
    },
    () => events.push('return')
  )
  function scroll(top) {
    pane.scrollTop = top
    pane.dispatchEvent(new Event('scroll'))
    frame?.()
    frame = undefined
  }
  for (const top of [1, 6, 9]) scroll(top)
  assert.deepEqual(events, [])
  for (const top of [10, 15, 110, 22, 0, 365, 380]) scroll(top)
  assert.deepEqual(events, [134, 'return', 134])
  controller.abort()
  scroll(0)
  assert.equal(events.length, 3)
})

test('desktop greets fresh installs once, then waits for one successful login per launch', (t) => {
  const store = () => {
    const data = new Map()
    return { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }
  }
  for (const name of ['localStorage', 'sessionStorage']) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: store() })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else delete globalThis[name]
    })
  }
  const claim = (path, login = false) => claimDesktopWelcome('spring-festival-2027', path, login)
  assert.equal(claimDesktopWelcome('console-preview', '/login'), undefined)
  assert.equal(claim('/'), undefined)
  assert.equal(claim('/login'), 'fireworks_auto')
  assert.equal(claim('/login'), undefined)
  assert.equal(claim('/index', true), undefined)
  globalThis.sessionStorage = store()
  assert.equal(claim('/login'), undefined)
  assert.equal(claim('/index', true), 'fireworks_login')
  assert.equal(claim('/login'), undefined)
  assert.equal(claim('/index', true), undefined)
  globalThis.sessionStorage = store()
  assert.equal(claim('/index'), undefined)
  assert.equal(claim('/login'), undefined)
  assert.equal(claim('/index', true), 'fireworks_login')
  assert.equal(claimDesktopWelcome('spring-festival-2028', '/index', false), undefined)
  assert.equal(claimDesktopWelcome('spring-festival-2028', '/login', false), undefined)
  assert.equal(claimDesktopWelcome('spring-festival-2028', '/index', true), 'fireworks_login')
  globalThis.localStorage = {
    getItem() {
      throw new Error('unavailable')
    }
  }
  assert.equal(claimDesktopWelcome('spring-festival-2029', '/login', false), undefined)
})

function welcomeFixture(t) {
  const root = { dataset: { holidayCampaign: 'spring-festival-2027' } }
  const doc = Object.assign(new EventTarget(), { documentElement: root, hidden: false })
  const storage = new Map()
  const queued = []
  const observers = new Set()
  const preference = { matches: false }
  const globals = {
    document: doc,
    window: { matchMedia: () => preference },
    localStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value)
    },
    navigator: {
      locks: {
        request(key, claim) {
          queued.push({ key, claim })
        }
      }
    },
    MutationObserver: class {
      constructor(callback) {
        this.notify = callback
      }
      observe() {
        observers.add(this.notify)
      }
      disconnect() {
        observers.delete(this.notify)
      }
    }
  }
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else delete globalThis[name]
    })
  }
  return {
    doc,
    storage,
    queued,
    preference,
    mount(play) {
      const controller = new AbortController()
      watchSpringWelcome({ isConnected: true }, controller.signal, play)
      t.after(() => controller.abort())
      return controller
    },
    grantLocks() {
      for (const { claim } of queued.splice(0)) claim()
    },
    setCampaign(id) {
      root.dataset.holidayCampaign = id
      for (const notify of observers) notify()
    }
  }
}

test('concurrent first opens share a lock and reopening does not replay the welcome', (t) => {
  const view = welcomeFixture(t)
  const played = []
  view.mount(() => played.push('first'))
  view.mount(() => played.push('second'))
  const key = 'qzonephoto:welcome-fireworks:spring-festival-2027'
  assert.deepEqual(
    view.queued.map((request) => request.key),
    [key, key]
  )
  view.grantLocks()
  view.mount(() => played.push('reopened'))
  view.grantLocks()
  assert.equal(view.storage.get(key), '1')
  assert.deepEqual(played, ['first'])

  view.setCampaign('spring-festival-2028')
  view.grantLocks()
  assert.deepEqual(played, ['first', 'first'])
})

test('hidden, unmounted, preview and reduced-motion pages leave the welcome unclaimed', (t) => {
  const view = welcomeFixture(t)
  let shows = 0
  const play = () => shows++
  view.doc.hidden = true
  const first = view.mount(play)
  assert.equal(view.queued.length, 0)
  view.doc.hidden = false
  view.doc.dispatchEvent(new Event('visibilitychange'))
  first.abort()
  view.grantLocks()
  view.mount(play)
  view.setCampaign('console-preview')
  view.grantLocks()
  view.preference.matches = true
  view.setCampaign('spring-festival-2027')
  view.grantLocks()
  assert.equal(view.storage.size, 0)
  assert.equal(shows, 0)
  view.preference.matches = false
  view.mount(play)
  view.grantLocks()
  assert.equal(shows, 1)
})
