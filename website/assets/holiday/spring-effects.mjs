// 客户端与官网共用本地字库。句内换行是题签的自然停顿。
export const SPRING_WISHES = Object.freeze([
  '新春快乐',
  '羊年大吉',
  '三阳开泰',
  '吉羊纳福',
  '五福临门',
  '福星高照',
  '吉庆有余',
  '万事如意',
  '岁岁平安',
  '阖家安康',
  '福寿康宁',
  '四季安泰',
  '出入平安',
  '身体康健',
  '福寿绵长',
  '笑口常开',
  '阖家团圆',
  '家和业兴',
  '和气致祥',
  '喜气盈门',
  '家庭和睦',
  '幸福美满',
  '福满门庭',
  '岁岁同欢',
  '年年有余',
  '财源广进',
  '生意兴隆',
  '招财进宝',
  '五谷丰登',
  '人寿年丰',
  '富贵吉祥',
  '福禄双全',
  '一帆风顺',
  '大展宏图',
  '前程似锦',
  '鹏程万里',
  '学业有成',
  '金榜题名',
  '事业顺遂',
  '步步高升',
  '心想事成',
  '好事成双',
  '喜上眉梢',
  '百事顺心',
  '吉祥如意',
  '新岁添福',
  '福运常在',
  '诸事圆满',
  '给你拜年了！\n祝你和家人平安喜乐。',
  '愿你岁岁安康，\n与家人年年团圆。',
  '新春到，福气到。\n祝你开门迎喜，万事顺意！',
  '愿新岁里的每一天，\n都有好心情、好身体。',
  '祝你羊年行好运，\n件件喜事都进门。',
  '祝你所盼皆有喜，\n所行皆顺遂。',
  '新的一年，\n愿你的好日子越过越红火。',
  '愿你家中长辈身体康健，\n孩子们平安长大。',
  '愿你福气常在，\n笑口常开。',
  '祝你事业更上一层楼，\n日子一年胜一年。',
  '愿你出门一路顺风，\n回家满堂欢喜。',
  '新岁启程，\n祝你前程似锦，一路顺意。',
  '愿你一家人和和美美，\n团团圆圆过好年。',
  '祝你学有所成，\n心中的志向都能实现。',
  '愿你忙有所获，\n新一年事事有好结果。',
  '祝你生意兴隆通四海，\n财源广进达三江。',
  '愿你春来添福，\n岁末丰收。',
  '愿你日日舒心，\n四季平安。',
  '福到家门，喜上眉梢。\n给你拜个吉祥年！',
  '祝你新岁身体好，\n吃得香甜，睡得安稳。',
  '愿你新春得好彩，\n一年都有好消息。',
  '三阳开泰，万象更新。\n祝你羊年吉祥，阖家安泰。',
  '愿你福寿双全，\n儿孙绕膝，共享天伦。',
  '迎春接福，\n祝你年年有余，岁岁如意。'
])

function shuffled(items) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

function drawFrom(items) {
  let remaining = []
  let last
  return () => {
    if (!remaining.length) {
      remaining = shuffled(items)
      if (remaining.at(-1) === last) remaining.unshift(remaining.pop())
    }
    last = remaining.pop()
    return last
  }
}

export function createSpringWishDraw() {
  const short = drawFrom(SPRING_WISHES.filter((wish) => !wish.includes('\n')))
  const verse = drawFrom(SPRING_WISHES.filter((wish) => wish.includes('\n')))
  let order = []
  return (verseOnly = false) => {
    if (verseOnly) return verse()
    // A handwritten sentence appears among the first three draws. Fireworks
    // use the same verse deck, so they cannot repeat the previous long wish.
    if (!order.length) order = shuffled([short, short, verse])
    return order.pop()()
  }
}

const randomBetween = (low, high) => low + Math.random() * (high - low)
const tones = ['azure', 'gold', 'peach', 'lilac', 'jade']
const shapes = ['willow', 'peony', 'ring']

// Each ray follows a short ballistic arc. Batch the trails, tips and embers into three
// SVG paths; the renderer only animates the complete burst.
function fireworkPaths(shape) {
  const willow = shape === 'willow'
  const ring = shape === 'ring'
  const originY = willow ? 34 : 47
  const rays = Math.round(randomBetween(38, 58))
  const rotation = randomBetween(0, Math.PI * 2)
  const paths = { trails: '', tips: '', embers: '' }
  for (let i = 0; i < rays; i++) {
    const angle = rotation + ((i + randomBetween(-0.26, 0.26)) * 2 * Math.PI) / rays
    const outerRing = ring && i % 3 !== 0
    const radius = outerRing
      ? randomBetween(34, 43)
      : ring
        ? randomBetween(11, 24)
        : randomBetween(19, 44)
    const dx = Math.cos(angle) * radius
    const dy = Math.sin(angle) * radius * (willow ? 0.8 : 0.95)
    const drop = willow ? randomBetween(16, 29) : randomBetween(1, 6)
    const point = (t) => [50 + dx * t, originY + dy * t + drop * t * t]
    const pair = ([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1)
    const arc = (from, to) => {
      const [x, y] = point(from)
      const half = (to - from) / 2
      const control = [x + dx * half, y + (dy + 2 * drop * from) * half]
      return 'M' + pair([x, y]) + 'Q' + pair(control) + ' ' + pair(point(to))
    }
    paths.trails += arc(outerRing ? randomBetween(0.65, 0.92) : randomBetween(0.07, 0.37), 0.98)
    if (i % 2 === 0) paths.tips += arc(randomBetween(0.82, 0.96), 1)
    paths.embers += 'M' + pair(point(randomBetween(0.98, 1.065))) + 'l.04 .08'
    if (i % 3 === 0) paths.embers += 'M' + pair(point(randomBetween(0.54, 0.85))) + 'l.04 .08'
  }
  return { ...paths, originY }
}

export function createSpringFireworks() {
  const count = Math.floor(randomBetween(2, 6))
  const lanes = shuffled(Array.from({ length: count }, (_, i) => i))
  const colors = shuffled(tones)
  const forms = shuffled(shapes)
  let delay = Math.round(randomBetween(15, 75))
  return lanes.map((lane, i) => {
    const shape = forms[i % forms.length]
    const duration = Math.round(randomBetween(1200, 1850))
    const burst = {
      ...fireworkPaths(shape),
      tone: colors[i],
      shape,
      end: delay + duration,
      style: {
        '--burst-x': (lane + randomBetween(0.06, 0.94)) / count,
        '--burst-y': Math.random(),
        '--burst-size': Math.round(randomBetween(i === 0 ? 35 : 22, 47)) + 'vmin',
        '--burst-delay': delay + 'ms',
        '--burst-duration': duration + 'ms'
      }
    }
    delay += Math.round(randomBetween(150, 320))
    return burst
  })
}

// Count deliberate launches only. Each surprise starts a fresh, independently drawn interval.
export function createSpringWishInterval() {
  const next = () => 3 + Math.floor(Math.random() * 3)
  let remaining = next()
  return () => {
    if (--remaining > 0) return false
    remaining = next()
    return true
  }
}
