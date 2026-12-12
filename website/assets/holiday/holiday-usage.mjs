// Count completed UI interactions, never animation frames or the contents of a card.
const actions = new Set([
  'fireworks_auto',
  'fireworks_login',
  'fireworks_click',
  'wish_draw',
  'wish_auto',
  'wish_bonus',
  'snow_brush',
  'snow_scroll',
  'download',
  'download_nav',
  'upload',
  'archive',
  'download_manager',
  'upload_manager'
])
const campaignPattern = /^(christmas|new-year|spring-festival|national-day)-20\d{2}$/

export function recordHolidayAction(action) {
  document.dispatchEvent(new CustomEvent('qzone-holiday-action', { detail: action }))
}

export function mountHolidayUsage(send) {
  let campaign = ''
  let viewed = false
  let timer
  const counts = new Map()
  const listeners = new AbortController()
  const opts = { signal: listeners.signal }

  function flush(unload = false) {
    clearTimeout(timer)
    timer = undefined
    for (const [action, count] of counts) send({ campaign, action, count }, unload)
    counts.clear()
  }
  function refresh() {
    const id = document.documentElement.dataset.holidayCampaign || ''
    const next = campaignPattern.test(id) ? id : ''
    if (next !== campaign) {
      flush()
      campaign = next
      viewed = false
    }
    if (campaign && !viewed && !document.hidden) {
      viewed = true
      send({ campaign, action: 'view', count: 1 }, false)
    }
  }
  function record(action) {
    if (!campaign || !viewed || document.hidden || !actions.has(action)) return
    const count = (counts.get(action) || 0) + 1
    counts.set(action, count)
    if (count >= 100) flush()
    else timer ??= setTimeout(flush, 1500)
  }
  document.addEventListener('qzone-holiday-action', (event) => record(event.detail), opts)
  document.addEventListener(
    'click',
    (event) => {
      if (!campaign) return
      const control = event.target?.closest?.('[data-holiday-action]')
      if (control && !control.matches(':disabled, [aria-disabled="true"], .is-disabled')) {
        record(control.dataset.holidayAction)
      }
    },
    { ...opts, capture: true, passive: true }
  )
  document.addEventListener(
    'visibilitychange',
    () => (document.hidden ? flush(true) : refresh()),
    opts
  )
  window.addEventListener('pagehide', () => flush(true), opts)
  refresh()
  return {
    refresh,
    destroy() {
      listeners.abort()
      flush(true)
    }
  }
}
