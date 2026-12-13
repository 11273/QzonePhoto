import { recordHolidayAction } from './holiday-usage.mjs'

const shapes = ['snowcap', 'snowdrift', 'snowbank']
const ledgeOffsets = { profile: 0, cover: 1, feed: 2, star: 0, product: 2, download: 1, media: 0 }
const formations = [
  { coverage: [0.18, 0.34], depth: [5, 10], spacing: 185 },
  { coverage: [0.44, 0.72], depth: [8, 15], spacing: 275 },
  { coverage: [0.91, 1.06], depth: [13, 17], spacing: Infinity }
]
const rand = (min, max) => min + Math.random() * (max - min)

function divideLength(length, count, gap = false) {
  const weights = Array.from({ length: count }, () => (gap ? rand(0.08, 1) ** 2 : rand(0.45, 1.55)))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  return weights.map((weight) => (length * weight) / total)
}

// 位置按可积雪的边缘取比例，厚度和融雪滴按像素计算。
function laySnow(ledgeWidth, formation) {
  const coverage = Math.min(1, rand(...formation.coverage))
  const density = (ledgeWidth / formation.spacing) * rand(0.58, 1.42)
  const count = Math.min(4, Math.max(ledgeWidth > 600 && density ? 2 : 1, Math.round(density)))
  const banks = divideLength(coverage, count)
  const gaps = divideLength(1 - coverage, count + 1, true)
  const pieces = []
  let start = gaps[0]
  for (const [index, bank] of banks.entries()) {
    const sections = Math.max(1, Math.min(16, Math.round((ledgeWidth * bank) / 68)))
    const lengths = divideLength(bank, sections)
    const depth = rand(...formation.depth)
    const crest = start + bank * rand(0.17, 0.83)
    let previous = 0
    for (const length of lengths) {
      // 同一段的雪堆略微重叠，两段之间留出裸露的卡边。
      const overlap = Math.min(previous, length) * rand(0.2, 0.38)
      const left = start - overlap
      const span = length + overlap
      const middle = left + span / 2
      const toCorner = Math.min(middle, 1 - middle) * ledgeWidth
      const shoulder = Math.max(0, 1 - Math.abs(middle - crest) / (bank * 0.54))
      const height = Math.min(
        depth * (0.38 + 0.62 * shoulder) * rand(0.82, 1),
        ledgeWidth * length * 0.32,
        3 + toCorner * 0.22
      )
      const piece = {
        start: left,
        width: span,
        height,
        shape: shapes[Math.floor(Math.random() * shapes.length)],
        direction: Math.random() < 0.5 ? 1 : -1
      }
      // 厚雪会下垂，靠近圆角的薄雪只留浅痕。
      const at = rand(0.29, 0.73)
      const meltX = piece.start + piece.width * at
      const holdsMelt = Math.min(meltX, 1 - meltX) * ledgeWidth > 24
      const atCrest = crest >= start && crest < start + length
      if (holdsMelt && height >= 7 && (atCrest || Math.random() < 0.26)) {
        const reach = atCrest ? rand(0.67, 0.95) : rand(0.34, 0.68)
        piece.melt = { at, width: height * rand(0.8, 1.4), depth: Math.min(12, height * reach) }
      }
      pieces.push(piece)
      start += length
      previous = length
    }
    start += gaps[index + 1]
  }
  return pieces
}

// 同一行只监听一次滚动。每张露出的封面分别积雪，留出圆角和网格间隙。
function layMediaSnow(tiles, width) {
  return tiles.flatMap(({ left, width: tileWidth }) => {
    const innerWidth = tileWidth - 12
    if (innerWidth < 1) return []
    const formation = formations[Math.floor(rand(0, formations.length))]
    return laySnow(innerWidth, formation).map((piece) => ({
      ...piece,
      start: (left + 6 + piece.start * innerWidth) / width,
      width: (piece.width * innerWidth) / width,
      height: Math.min(piece.height, 9),
      melt: null
    }))
  })
}

export function createSnowMounds(place, seed, tiles = []) {
  let mode = (seed + ledgeOffsets[place]) % formations.length
  let first = true
  return (ledgeWidth) => {
    if (!first) {
      const step = 1 + Math.floor(Math.random() * (formations.length - 1))
      mode = (mode + step) % formations.length
    }
    const life = rand(26, 49)
    const delay = first ? -life * rand(0.36, 0.65) : 0
    first = false
    let pieces = []
    if (place === 'media') pieces = layMediaSnow(tiles, ledgeWidth)
    else if (place !== 'star') pieces = laySnow(ledgeWidth, formations[mode])
    return { life, delay, pieces }
  }
}

// 雪沿随卡片滚走，碎雪留在碰撞位置。按现有雪段落下，空隙处不产生雪粒。
function scatterSnow(button, pieces, edge) {
  const bounds = button.getBoundingClientRect()
  const spray = document.createElement('div')
  spray.className = 'spring-snow-spill'
  spray.setAttribute('aria-hidden', 'true')
  spray.style.top = edge + 'px'
  spray.style.left = bounds.left + 'px'
  spray.style.width = bounds.width + 'px'
  for (const piece of pieces) {
    const count = piece.height > 7 ? 3 : 2
    for (let i = 0; i < count; i++) {
      const chip = document.createElement('span')
      const x = piece.start + piece.width * ((i + rand(0.15, 0.85)) / count)
      const size = i === 0 ? Math.min(9, piece.height * 0.72) : rand(1.6, 3.6)
      chip.style.left = x * 100 + '%'
      chip.style.height = size + 'px'
      chip.style.width = (i === 0 ? size * rand(1.6, 2.8) : size) + 'px'
      if (i === 0) chip.style.setProperty('--mound-mask', 'var(--spring-' + piece.shape + ')')
      chip.style.setProperty('--drift', Math.round(rand(-18, 18)) + 'px')
      chip.style.setProperty('--drop', Math.round(rand(23, 57)) + 'px')
      chip.style.setProperty('--turn', Math.round(rand(-125, 125)) + 'deg')
      chip.style.animationDuration = Math.round(rand(410, 680)) + 'ms'
      chip.style.animationDelay = Math.round(rand(0, 75)) + 'ms'
      spray.append(chip)
    }
  }
  document.body.append(spray)
  return spray
}

export function watchSnowEdge(button, place, signal, onHit, onReturn, headerHeight = 0) {
  const onPage = place === 'product' || place === 'download'
  const header = onPage && document.querySelector('.site-header')
  const pane = button.closest('.el-scrollbar__wrap, [data-snow-scroll]')
  if (!pane && !header) return
  const scrollTop = () => (pane ? pane.scrollTop : window.scrollY)
  let previous = scrollTop()
  let frame
  let cleared = false
  function update() {
    frame = undefined
    const current = scrollTop()
    const travel = current - previous
    previous = current
    if (!button.isConnected || !travel) return
    if (cleared ? travel > 0 : travel < 0) return
    const edge = pane
      ? pane.getBoundingClientRect().top + headerHeight
      : header.getBoundingClientRect().bottom
    const bounds = button.getBoundingClientRect()
    if (cleared && (current <= 0 || bounds.top >= edge)) {
      cleared = false
      onReturn()
    } else if (!cleared && bounds.top <= edge && bounds.bottom + travel > edge) {
      // 滚轮可能在一帧内越过整张卡片，只在雪沿经过边界时测量实际雪峰。
      cleared = onHit(edge)
    }
  }
  const target = pane || window
  target.addEventListener(
    'scroll',
    () => {
      frame ??= requestAnimationFrame(update)
    },
    { passive: true, signal }
  )
  signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true })
}

export function mountSnowCap(button, place, row) {
  const seed = Math.floor(Math.random() * formations.length)
  const nextMound = createSnowMounds(place, seed, row?.tiles)
  const labels = {
    profile: '资料卡',
    cover: '动态概览',
    feed: '首张卡片',
    star: '五星',
    product: '预览图边缘'
  }
  if (labels[place]) {
    const label = '轻碰' + labels[place] + '上的积雪，拂落雪粒'
    button.setAttribute('aria-label', label)
    button.title = label
  }
  let regrowth
  let spill
  let spillTimer
  let snowPieces
  let brushed = false
  let ledgeWidth = 0
  function settle() {
    brushed = false
    const { life, delay, pieces } = nextMound(ledgeWidth)
    snowPieces = pieces
    const pile = document.createElement('span')
    pile.className = 'spring-snow-mound'
    pile.setAttribute('aria-hidden', 'true')
    pile.style.setProperty('--mound-life', life.toFixed(2) + 's')
    pile.style.setProperty('--mound-delay', delay.toFixed(2) + 's')
    for (const piece of pieces) {
      const span = document.createElement('span')
      span.className = 'spring-snow-piece'
      span.style.left = (piece.start * 100).toFixed(3) + '%'
      span.style.width = (piece.width * 100).toFixed(3) + '%'
      span.style.setProperty('--snow-depth', piece.height.toFixed(2) + 'px')
      span.style.setProperty('--mound-mask', 'var(--spring-' + piece.shape + ')')
      span.style.setProperty('--mound-direction', piece.direction)
      if (piece.melt) {
        span.classList.add('has-melt')
        span.style.setProperty('--melt-at', (piece.melt.at * 100).toFixed(2) + '%')
        span.style.setProperty('--melt-width', piece.melt.width.toFixed(2) + 'px')
        span.style.setProperty('--melt-depth', piece.melt.depth.toFixed(2) + 'px')
      }
      pile.append(span)
    }
    button.replaceChildren(pile)
  }
  function finished(event) {
    if (event.target.classList.contains('spring-snow-mound')) settle()
  }
  function removeSpill() {
    clearTimeout(spillTimer)
    spill?.remove()
    spill = null
  }
  function knockOff(edge) {
    const pile = button.firstElementChild
    if (document.hidden || brushed || !pile || !snowPieces.length || !button.offsetWidth) {
      return false
    }
    const touching = [...pile.children].some((piece) => piece.getBoundingClientRect().top <= edge)
    if (!touching || Number(getComputedStyle(pile).opacity) < 0.1) return false
    removeSpill()
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      spill = scatterSnow(button, snowPieces, edge)
      spillTimer = setTimeout(removeSpill, 800)
    }
    brushed = true
    pile.remove()
    recordHolidayAction('snow_scroll')
    return true
  }
  function brush(event) {
    event.stopPropagation()
    if (brushed || !ledgeWidth) return
    brushed = true
    recordHolidayAction('snow_brush')
    const grains = []
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const bounds = button.getBoundingClientRect()
      const target = button.querySelector('.spring-snow-piece')?.getBoundingClientRect() || bounds
      const x = event.detail ? event.clientX : target.left + target.width / 2
      const count = 3 + Math.floor(Math.random() * 4)
      for (let i = 0; i < count; i++) {
        const grain = document.createElement('span')
        grain.className = 'spring-snow-grain'
        grain.setAttribute('aria-hidden', 'true')
        grain.style.left = Math.max(0, Math.min(bounds.width, x - bounds.left + rand(-8, 8))) + 'px'
        grain.style.setProperty('--grain-x', Math.round(rand(-14, 14)) + 'px')
        grain.style.setProperty('--grain-y', Math.round(rand(11, 27)) + 'px')
        grain.style.setProperty('--grain-size', rand(1.3, 3).toFixed(1) + 'px')
        grain.style.setProperty('--grain-life', Math.round(rand(460, 720)) + 'ms')
        grains.push(grain)
      }
    }
    button.replaceChildren(...grains)
    regrowth = setTimeout(settle, rand(1200, 3100))
  }
  const pause = () => button.classList.toggle('snow-paused', document.hidden)
  const listeners = new AbortController()
  const opts = { signal: listeners.signal }
  watchSnowEdge(
    button,
    place,
    listeners.signal,
    knockOff,
    () => {
      regrowth = setTimeout(settle, rand(350, 700))
    },
    row?.headerHeight
  )
  if (labels[place]) button.addEventListener('click', brush, opts)
  button.addEventListener('animationend', finished, opts)
  document.addEventListener('visibilitychange', pause, opts)
  pause()
  // 等卡片可见后再铺雪。调整窗口时沿用当前位置，下一轮按新宽度分布。
  const observer = new ResizeObserver(([entry]) => {
    if (!entry.contentRect.width) return
    const firstLayout = !ledgeWidth
    ledgeWidth = entry.contentRect.width
    if (firstLayout) settle()
  })
  observer.observe(button)
  return () => {
    observer.disconnect()
    listeners.abort()
    clearTimeout(regrowth)
    removeSpill()
  }
}
