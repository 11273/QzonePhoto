import assert from 'node:assert/strict'
import test from 'node:test'
import { createPinia, setActivePinia } from 'pinia'
import { usePrivacyStore } from '../src/renderer/src/store/privacy.store.js'
import { createPressGesture } from '../src/shared/press-gesture.mjs'

const memory = () => {
  const data = new Map()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key)
  }
}
const fresh = ({ local = memory(), session = memory() } = {}) => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: local })
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session })
  setActivePinia(createPinia())
  return { store: usePrivacyStore(), local, session }
}

test('privacy defaults to hidden, keeps a session choice and resets on a new session without remembering', () => {
  const { store, local, session } = fresh()
  assert.equal(store.privacyMode, true)
  store.togglePrivacyMode()
  assert.equal(store.privacyMode, false)
  assert.equal(fresh({ local, session }).store.privacyMode, false)
  assert.equal(fresh({ local }).store.privacyMode, true)
})

test('remembered public or private choice survives restart and follows later single clicks', () => {
  const { store, local } = fresh()
  store.setPrivacyMode(false)
  store.toggleRememberPrivacyMode()
  const restored = fresh({ local }).store
  assert.equal(restored.rememberPrivacyMode, true)
  assert.equal(restored.privacyMode, false)
  restored.togglePrivacyMode()
  assert.equal(fresh({ local }).store.privacyMode, true)
})

test('cancelling remember keeps the current session but restores the safe startup default', () => {
  const { store, local, session } = fresh()
  store.setPrivacyMode(false)
  store.toggleRememberPrivacyMode()
  store.toggleRememberPrivacyMode()
  assert.equal(store.rememberPrivacyMode, false)
  assert.equal(store.privacyMode, false)
  assert.equal(fresh({ local, session }).store.privacyMode, false)
  assert.equal(fresh({ local }).store.privacyMode, true)
})

test('damaged or blocked storage cannot expose photos by default or break the session toggle', () => {
  const local = memory()
  local.setItem('global-privacy-preference', '{broken')
  assert.equal(fresh({ local }).store.privacyMode, true)
  const blocked = {
    getItem() {
      throw Error('blocked')
    },
    setItem() {
      throw Error('blocked')
    },
    removeItem() {
      throw Error('blocked')
    }
  }
  const { store } = fresh({ local: blocked, session: blocked })
  assert.equal(store.privacyMode, true)
  store.togglePrivacyMode()
  assert.equal(store.privacyMode, false)
  assert.throws(() => store.toggleRememberPrivacyMode(), /blocked/)
  assert.equal(store.rememberPrivacyMode, false)
})

test('short press toggles once; long press remembers once without the trailing click changing privacy', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let clicked = 0,
    held = 0,
    prevented = 0
  const press = createPressGesture({ click: () => clicked++, hold: () => held++ })
  const event = { button: 0, clientX: 10, clientY: 10, preventDefault: () => prevented++ }
  press.start(event)
  t.mock.timers.tick(200)
  press.cancel()
  press.click(event)
  assert.deepEqual([clicked, held], [1, 0])
  press.start(event)
  t.mock.timers.tick(650)
  press.cancel()
  press.click(event)
  assert.deepEqual([clicked, held, prevented], [1, 1, 1])
  press.start(event)
  press.cancel()
  press.click(event)
  assert.deepEqual([clicked, held], [2, 1])
})

test('dragging, leaving, secondary clicks and disposal never trigger accidental remembering', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let clicked = 0,
    held = 0
  const press = createPressGesture({ click: () => clicked++, hold: () => held++ })
  const event = { button: 0, clientX: 0, clientY: 0, preventDefault() {} }
  press.start(event)
  press.move({ clientX: 30, clientY: 0 })
  t.mock.timers.tick(1000)
  press.click(event)
  press.start(event)
  press.cancel()
  t.mock.timers.tick(1000)
  press.start({ ...event, button: 2 })
  t.mock.timers.tick(1000)
  assert.deepEqual([clicked, held], [0, 0])
  press.click({ ...event, shiftKey: true })
  assert.equal(held, 1)
})

test('a long press followed by leaving the button does not consume later keyboard activation', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let clicked = 0,
    held = 0
  const press = createPressGesture({ click: () => clicked++, hold: () => held++ })
  press.start({ button: 0, clientX: 0, clientY: 0 })
  t.mock.timers.tick(650)
  press.cancel()
  press.click({ detail: 0, preventDefault: () => assert.fail('keyboard click was consumed') })
  assert.deepEqual([clicked, held], [1, 1])
})

test('aborting a pending press consumes the release click and allows the next press', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const actions = []
  const press = createPressGesture({
    click: () => actions.push('tap'),
    hold: () => actions.push('hold')
  })
  const pointer = { button: 0, detail: 1, clientX: 10, clientY: 10, preventDefault() {} }
  press.start(pointer)
  press.abort()
  t.mock.timers.tick(700)
  press.click(pointer)
  assert.deepEqual(actions, [])
  press.start(pointer)
  press.cancel()
  press.click(pointer)
  assert.deepEqual(actions, ['tap'])
})
