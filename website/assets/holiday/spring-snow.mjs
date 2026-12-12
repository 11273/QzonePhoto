import { recordHolidayAction } from './holiday-usage.mjs'

const shapes = ['snowcap', 'snowdrift', 'snowbank']
const ledgeOffsets = { profile: 0, cover: 1, feed: 2, star: 0, product: 2, download: 1 }
const formations = [
  { coverage: [0.18, 0.34], depth: [5, 10], spacing: 185 },
  { coverage: [0.44, 0.72], depth: [8, 15], spacing: 275 },
  { coverage: [0.91, 1.06], depth: [13, 17], spacing: Infinity }
]
const rand = (min, max) => min + Math.random() * (max - min)

function divideLength(length, count) {
  const weights = Array.from({ length: count }, () => rand(0.45, 1.55))
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  return weights.map((weight) => (length * weight) / total)
}

// 位置按可积雪的边缘取比例，厚度和融雪滴按像素计算。
function laySnow(ledgeWidth, formation) {
  const coverage = Math.min(1, rand(...formation.coverage))
  const count = Math.min(4, Math.max(1, Math.round(ledgeWidth / formation.spacing)))
  const banks = divideLength(coverage, count)
  const gaps = divideLength(1 - coverage, count + 1)
  const pieces = []
  let start = gaps[0]
  for (const [index, bank] of banks.entries()) {
    const sections = Math.max(1, Math.min(16, Math.round((ledgeWidth * bank) / 68)))
    const lengths = divideLength(bank, sections)
    const depth = rand(...formation.depth)
    const crest = start + bank * rand(0.23, 0.77)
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

export function createSnowMounds(place, seed) {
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
    return { life, delay, pieces: place === 'star' ? [] : laySnow(ledgeWidth, formations[mode]) }
  }
}

export function mountSnowCap(button, place, seed = Math.floor(Math.random() * formations.length)) {
  const nextMound = createSnowMounds(place, seed)
  const labels = {
    profile: '资料卡',
    cover: '动态概览',
    feed: '主页动态',
    star: '五星',
    product: '预览图边缘'
  }
  if (labels[place]) {
    const label = '轻碰' + labels[place] + '上的积雪，拂落雪粒'
    button.setAttribute('aria-label', label)
    button.title = label
  }
  let regrowth
  let brushed = false
  let ledgeWidth = 0
  function settle() {
    brushed = false
    const { life, delay, pieces } = nextMound(ledgeWidth)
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
  }
}
