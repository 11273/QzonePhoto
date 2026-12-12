import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { mountHolidayUsage, recordHolidayAction } from '../website/assets/holiday/holiday-usage.mjs'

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
