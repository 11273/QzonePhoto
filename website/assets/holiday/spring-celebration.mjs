import { createPressGesture } from '../press-gesture.mjs'
import { recordHolidayAction } from './holiday-usage.mjs'
import {
  createSpringFireworks,
  createSpringWishDraw,
  createSpringWishInterval
} from './spring-effects.mjs'

const MAX_SHOWS = 2
const element = (tag, className) => {
  const node = document.createElement(tag)
  node.className = className
  return node
}

function svgNode(tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value)
  return node
}

function fireworkShow(bursts) {
  const show = element('div', 'spring-firework-show')
  show.setAttribute('aria-hidden', 'true')
  for (const burst of bursts) {
    const svg = svgNode('svg', {
      class: 'spring-burst spring-burst--' + burst.tone,
      viewBox: '0 0 100 100',
      fill: 'none',
      'stroke-linecap': 'round',
      focusable: 'false'
    })
    for (const [name, value] of Object.entries(burst.style)) svg.style.setProperty(name, value)
    svg.style.transformOrigin = '50% ' + burst.originY + '%'
    const path = (d, stroke, width, opacity = 1) =>
      svgNode('path', { d, stroke, 'stroke-width': width, opacity })
    const flash = svgNode('g', { class: 'spring-flash' })
    flash.append(
      svgNode('circle', { cx: 50, cy: burst.originY, r: 3, fill: 'currentColor', opacity: 0.19 }),
      svgNode('circle', { cx: 50, cy: burst.originY, r: 1.15, fill: 'var(--spark-tip)' })
    )
    svg.append(
      path(burst.trails, 'currentColor', 1.35, 0.14),
      path(burst.trails, 'currentColor', 0.47, 0.85),
      path(burst.tips, 'var(--spark-tip)', 0.64),
      path(burst.embers, 'var(--spark-tip)', 0.78),
      flash
    )
    show.append(svg)
  }
  return show
}

function fortuneLettering(wish, life) {
  const lines = wish.split('\n')
  const note = element('strong', 'spring-fortune')
  note.setAttribute('aria-hidden', 'true')
  note.classList.toggle('spring-fortune--verse', lines.length > 1)
  note.style.setProperty('--line-length', Math.max(...lines.map((line) => [...line].length)))
  note.style.setProperty('--wish-life', life + 'ms')
  for (const line of lines) {
    const row = element('span', 'spring-wish-line')
    const letters = [...line]
    letters.forEach((letter, index) => {
      const glyph = element('span', 'spring-wish-glyph')
      const distance = (letters.length - 1) / 2 - index
      glyph.style.setProperty('--spread', distance.toString())
      glyph.style.setProperty('--pause', Math.round(Math.abs(distance) * 19) + 'ms')
      glyph.textContent = letter
      row.append(glyph)
    })
    note.append(row)
  }
  return note
}

// A visible instance claims one welcome per festival edition across the same storage origin.
export function watchSpringWelcome(button, signal, play) {
  let checkedCampaign
  async function welcome() {
    const campaign = document.documentElement.dataset.holidayCampaign
    if (
      document.hidden ||
      checkedCampaign === campaign ||
      !/^spring-festival-20\d{2}$/.test(campaign || '')
    )
      return
    const key = 'qzonephoto:welcome-fireworks:' + campaign
    const claim = () => {
      if (
        signal.aborted ||
        document.hidden ||
        !button.isConnected ||
        document.documentElement.dataset.holidayCampaign !== campaign
      )
        return
      checkedCampaign = campaign
      if (
        localStorage.getItem(key) ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return
      localStorage.setItem(key, '1')
      play()
    }
    try {
      if (navigator.locks) await navigator.locks.request(key, claim)
      else claim()
    } catch {
      // A browser that cannot remember the welcome should keep it user-initiated.
      checkedCampaign = campaign
    }
  }
  document.addEventListener('visibilitychange', welcome, { signal })
  const changes = new MutationObserver(welcome)
  changes.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-holiday-campaign']
  })
  signal.addEventListener('abort', () => changes.disconnect(), { once: true })
  void welcome()
}

// The website and Electron mount exactly the same seal. Each show owns its DOM and expiry.
export function mountSpringCelebration(button, status, { desktop = false } = {}) {
  const draw = createSpringWishDraw()
  let surprise = createSpringWishInterval()
  const shows = new Map()
  let note
  let noteTimer
  const listeners = new AbortController()
  const opts = { signal: listeners.signal }

  function removeNote() {
    clearTimeout(noteTimer)
    note?.remove()
    note = null
    status.textContent = ''
  }

  function drawFortune(action = 'wish_draw') {
    removeNote()
    const wish = draw(action === 'wish_bonus')
    const life = wish.includes('\n') ? Math.max(6500, [...wish].length * 320) : 4000
    note = fortuneLettering(wish, life)
    document.body.append(note)
    recordHolidayAction(action)
    status.textContent = '新春福签，' + wish.replaceAll('\n', '')
    noteTimer = setTimeout(removeNote, life)
  }

  function removeShow(show) {
    clearTimeout(shows.get(show))
    shows.delete(show)
    show.remove()
    if (!shows.size && !note) status.textContent = ''
  }

  function lightFireworks(action = 'fireworks_click') {
    if (shows.size >= MAX_SHOWS) removeShow(shows.keys().next().value)
    const bursts = createSpringFireworks()
    const show = fireworkShow(bursts)
    document.body.append(show)
    const life = Math.max(...bursts.map((burst) => burst.end)) + 50
    shows.set(
      show,
      setTimeout(() => removeShow(show), life)
    )
    recordHolidayAction(action)
    if (action === 'fireworks_click' && surprise() && !note) drawFortune('wish_bonus')
    else if (!note) status.textContent = '新春烟花绽放'
  }

  const press = createPressGesture({ click: () => lightFireworks(), hold: () => drawFortune() })
  function dismiss() {
    press.abort()
    for (const show of shows.keys()) removeShow(show)
    removeNote()
    surprise = createSpringWishInterval()
  }
  for (const [event, handle] of Object.entries({
    pointerdown: press.start,
    pointermove: press.move,
    pointerup: press.cancel,
    pointerleave: press.abort,
    pointercancel: press.abort,
    blur: press.abort,
    click: press.click
  }))
    button.addEventListener(event, handle, opts)
  button.addEventListener('contextmenu', (event) => event.preventDefault(), opts)
  button.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Enter' && event.shiftKey) {
        event.preventDefault()
        if (!event.repeat) drawFortune()
      }
    },
    opts
  )
  window.addEventListener('blur', dismiss, opts)
  window.addEventListener('pagehide', dismiss, opts)
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') dismiss()
    },
    opts
  )
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) dismiss()
    },
    opts
  )
  if (!desktop) watchSpringWelcome(button, listeners.signal, () => lightFireworks('fireworks_auto'))
  return {
    welcome(action) {
      lightFireworks(action)
      drawFortune('wish_auto')
    },
    dismiss,
    destroy() {
      listeners.abort()
      dismiss()
    }
  }
}
