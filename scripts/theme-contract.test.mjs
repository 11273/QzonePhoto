import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import {
  SPRING_WISHES,
  createSpringFireworks,
  createSpringWishDraw,
  createSpringWishInterval
} from '../website/assets/holiday/spring-effects.mjs'
import { createSnowMounds } from '../website/assets/holiday/spring-snow.mjs'
import {
  DEFAULT_THEME_ID,
  FORBIDDEN_THEME_ASSETS,
  REQUIRED_THEME_TOKENS,
  SEASONAL_THEME_SCHEDULES,
  THEME_CLOCK_CACHE_KEY,
  THEME_CONSOLE_GLOBAL,
  THEME_MANIFEST,
  THEME_PREVIEW_STORAGE_KEY,
  THEME_REGISTRY,
  THEME_TIME_ZONE,
  applyTheme,
  getThemeClock,
  getTheme,
  resolveThemeForDate,
  resolveThemeStateForDate,
  startThemeRuntime,
  syncThemeClock,
  validateTheme
} from '../src/renderer/src/theme/index.mjs'

test('default renderer theme implements the complete token contract', () => {
  const theme = getTheme()
  assert.equal(theme.id, DEFAULT_THEME_ID)
  assert.equal(validateTheme(theme), true)
  for (const token of REQUIRED_THEME_TOKENS) {
    assert.equal(typeof theme.tokens[token], 'string')
    assert.notEqual(theme.tokens[token].trim(), '')
  }
})

test('every registered renderer theme implements the complete token contract', () => {
  for (const theme of Object.values(THEME_REGISTRY)) {
    assert.equal(validateTheme(theme), true, `${theme.id} must be valid`)
    assert.equal('logo' in (theme.assets || {}), false, `${theme.id} must not theme the logo`)
  }
})

test('Christmas and New Year primary actions remain readable in all three states', () => {
  const luminance = (hex) => {
    const channels = hex.match(/[\da-f]{2}/gi).map((value) => parseInt(value, 16) / 255)
    const linear = channels.map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    )
    return linear.reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
  }
  for (const id of ['christmas-dark', 'new-year-dark']) {
    const { tokens } = THEME_REGISTRY[id]
    for (const property of ['brand', 'brandHover', 'brandPressed']) {
      const [dark, light] = [luminance(tokens[property]), luminance(tokens.textInverse)].sort(
        (a, b) => a - b
      )
      assert.ok((light + 0.05) / (dark + 0.05) >= 4.5, `${id} ${property}: primary text contrast`)
    }
    for (const semantic of ['info', 'success', 'warning', 'danger', 'privacyBackdrop']) {
      assert.equal(tokens[semantic], THEME_REGISTRY[DEFAULT_THEME_ID].tokens[semantic], semantic)
    }
  }
})

test('Christmas and New Year artwork uses small, self-contained local vectors', () => {
  for (const [name, maxBytes] of [
    ['christmas-tree', 25 * 1024],
    ['christmas-baubles', 5 * 1024],
    ['christmas-evergreens', 4096],
    ['christmas-starlight', 4096],
    ['new-year-plum', 4096],
    ['new-year-plum-line', 4096],
    ['new-year-window-corner', 4096],
    ['new-year-button-flower', 4096]
  ]) {
    const source = readFileSync(
      new URL(`../website/assets/holiday/${name}.svg`, import.meta.url),
      'utf8'
    )
    assert.ok(Buffer.byteLength(source) < maxBytes, `${name}: lightweight asset`)
    assert.match(source, /<svg[^>]+viewBox=/)
    assert.doesNotMatch(source, /<(?:script|image|foreignObject|animate\w*|filter)\b/i)
    assert.doesNotMatch(source, /(?:href|src)\s*=\s*["'](?:https?:|\/\/|data:)/i)
  }
})

test('Spring Festival uses bounded local vectors and preserves functional status colors', () => {
  for (const [name, maxBytes] of [
    ['lantern', 8 * 1024],
    ['snowflake', 8 * 1024],
    ['chun', 8 * 1024],
    ['knot', 8 * 1024],
    ['snowcap', 1024],
    ['snowbank', 1024],
    ['snowdrift', 1024],
    ['snowmelt', 1024],
    ['star-snow', 2048],
    ['title-etch', 1024],
    ['fireworks', 48 * 1024]
  ]) {
    const source = readFileSync(
      new URL(`../website/assets/holiday/spring-festival-${name}.svg`, import.meta.url),
      'utf8'
    )
    assert.ok(Buffer.byteLength(source) < maxBytes, `${name}: bounded local asset`)
    assert.match(source, /<svg[^>]+viewBox=/)
    assert.doesNotMatch(source, /<(?:script|image|foreignObject|animate\w*|filter)\b/i)
    assert.doesNotMatch(source, /(?:href|src)\s*=\s*["'](?:https?:|\/\/|data:)/i)
  }
  const tokens = THEME_REGISTRY['spring-festival-dark'].tokens
  for (const semantic of ['info', 'success', 'warning', 'danger', 'privacyBackdrop']) {
    assert.equal(tokens[semantic], THEME_REGISTRY[DEFAULT_THEME_ID].tokens[semantic], semantic)
  }
  const luminance = (hex) =>
    hex
      .match(/[\da-f]{2}/gi)
      .map((value) => parseInt(value, 16) / 255)
      .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
      .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
  for (const property of ['brand', 'brandHover', 'brandPressed']) {
    const values = [luminance(tokens[property]), luminance(tokens.textInverse)].sort(
      (a, b) => a - b
    )
    assert.ok((values[1] + 0.05) / (values[0] + 0.05) >= 4.5, `${property}: primary text contrast`)
  }
})

test('Spring snow stays stable across refreshes and seasonal controls follow actual theme changes', () => {
  const root = { dataset: {}, classList: { toggle() {} }, style: { setProperty() {} } }
  const debugTarget = {}
  const seen = []
  const stop = startThemeRuntime({ root, debugTarget, onThemeChange: (id) => seen.push(id) })
  try {
    debugTarget.QzoneTheme.use(DEFAULT_THEME_ID)
    seen.length = 0
    debugTarget.QzoneTheme.use('spring-festival-dark')
    const snow = root.dataset.springSnow
    assert.match(snow, /^[012]$/)
    debugTarget.QzoneTheme.use('spring-festival-dark')
    assert.equal(root.dataset.springSnow, snow)
    debugTarget.QzoneTheme.use('new-year-dark')
    assert.equal(root.dataset.springSnow, undefined)
    assert.deepEqual(seen, ['spring-festival-dark', 'new-year-dark'])
  } finally {
    stop()
  }
})

test('snow alternates between scattered, broken and broad banks within the usable rim', () => {
  for (const [place, width] of [
    ['profile', 104],
    ['cover', 164],
    ['feed', 354],
    ['feed', 768],
    ['product', 652]
  ]) {
    const initialFormations = new Set()
    for (const seed of [0, 1, 2]) {
      const next = createSnowMounds(place, seed)
      let previous
      for (let i = 0; i < 20; i++) {
        const { life, delay, pieces } = next(width)
        assert.ok(life >= 26 && life <= 49)
        assert.ok(i === 0 ? delay < 0 && delay > -life : delay === 0)
        let covered = 0
        let end = 0
        let banks = 0
        for (const piece of pieces) {
          const right = piece.start + piece.width
          assert.ok(piece.start >= 0 && right <= 1 + 1e-9 && right > end)
          assert.ok(piece.height > 0 && piece.height <= 17)
          const center = piece.start + piece.width / 2
          if (piece.melt) {
            const meltX = (piece.start + piece.width * piece.melt.at) * width
            assert.ok(piece.height >= 7 && meltX > 24 && width - meltX > 24)
            assert.ok(piece.melt.depth > 0 && piece.melt.depth <= Math.min(12, piece.height * 0.95))
          }
          // Even the outermost segment cannot carry a deep overhang at a rounded end.
          assert.ok(piece.height <= 3 + Math.min(center, 1 - center) * width * 0.22)
          if (!banks || piece.start > end + 1e-9) banks++
          covered += right - Math.max(end, piece.start)
          end = right
        }
        const mode = covered < 0.4 ? 'scattered' : covered < 0.8 ? 'broken' : 'broad'
        const [min, max] = { scattered: [0.18, 0.34], broken: [0.44, 0.72], broad: [0.91, 1] }[mode]
        assert.ok(covered >= min - 1e-9 && covered <= max + 1e-9)
        assert.notEqual(mode, previous)
        if (width > 600) {
          if (mode === 'broad') {
            assert.equal(banks, 1)
            assert.ok(pieces.length >= 8)
            assert.ok(pieces.some((piece) => piece.melt))
          } else {
            assert.ok(banks >= 2)
          }
        }
        previous = mode
        if (i === 0) initialFormations.add(mode)
      }
    }
    assert.equal(initialFormations.size, 3)
  }
  assert.deepEqual(createSnowMounds('star', 0)(80).pieces, [])
})

test('photo snow stays inside the exposed covers and leaves their gaps and corners clear', () => {
  const tiles = [
    { left: 236, width: 108 },
    { left: 350, width: 108 }
  ]
  const next = createSnowMounds('media', 0, tiles)
  for (let i = 0; i < 50; i++) {
    const { pieces } = next(820)
    assert.ok(pieces.length >= 2)
    for (const piece of pieces) {
      const start = piece.start * 820
      const end = (piece.start + piece.width) * 820
      assert.ok(tiles.some(({ left, width }) => start >= left + 5.99 && end <= left + width - 5.99))
      assert.ok(piece.height <= 9 && !piece.melt)
    }
  }
})

test('Spring fortunes draw without replacement, including across deck boundaries', () => {
  const draw = createSpringWishDraw()
  let previous
  for (let round = 0; round < 4; round++) {
    const wishes = Array.from({ length: SPRING_WISHES.length }, draw)
    assert.deepEqual(new Set(wishes), new Set(SPRING_WISHES))
    assert.equal(new Set(wishes).size, wishes.length)
    assert.ok(wishes.some((wish) => [...wish].length === 4))
    const letters = wishes.filter((wish) => wish.includes('\n'))
    assert.equal(letters.length * 2, wishes.length)
    for (const wish of wishes) {
      const lines = wish.split('\n')
      assert.ok(lines.length <= 2)
      assert.ok(
        lines.every((line) => line.length > 0 && [...line].length <= 9),
        wish
      )
    }
    assert.notEqual(wishes[0], previous)
    previous = wishes.at(-1)
  }
})

test('Spring wish lettering ships locally with the character set used to build it', () => {
  const assets = new URL('../website/assets/holiday/', import.meta.url)
  const { fortuneLettering, icons } = JSON.parse(
    readFileSync(new URL('spring-festival-sources.json', assets), 'utf8')
  )
  const sha256 = (data) => createHash('sha256').update(data).digest('hex')
  const characters = [...new Set(SPRING_WISHES.join('').replaceAll('\n', ''))].sort().join('')
  assert.equal(
    sha256(characters),
    fortuneLettering.characterSetSha256,
    'rebuild the wish font subset'
  )
  const font = readFileSync(new URL('spring-wishes/brush.woff2', assets))
  assert.equal(sha256(font), fortuneLettering.localSha256)
  for (const icon of icons) {
    assert.equal(sha256(readFileSync(new URL(icon.file, assets))), icon.localSha256, icon.file)
  }
})

test('each surprise arrives after three to five launches', () => {
  const shouldWish = createSpringWishInterval()
  const draw = createSpringWishDraw()
  const automatic = new Set()
  for (const wish of SPRING_WISHES.filter((text) => text.includes('\n'))) {
    const letter = draw(true)
    assert.ok(letter.includes('\n'))
    assert.ok(!automatic.has(letter), wish)
    automatic.add(letter)
  }
  for (let round = 0; round < 80; round++) {
    const four = [draw(), draw(), draw(), draw()]
    assert.equal(four.filter((wish) => wish.includes('\n')).length, 2)
    let count = 1
    while (!shouldWish() && count <= 5) count++
    assert.ok(count >= 3 && count <= 5)
  }
})

test('a Spring firework show stays bounded with distinct colors, shapes and screen lanes', () => {
  for (let i = 0; i < 24; i++) {
    const show = createSpringFireworks()
    assert.ok(show.length >= 2 && show.length <= 5)
    assert.equal(new Set(show.map((burst) => burst.tone)).size, show.length)
    assert.ok(new Set(show.map((burst) => burst.shape)).size >= 2)
    assert.equal(
      new Set(show.map((b) => Math.floor(b.style['--burst-x'] * show.length))).size,
      show.length
    )
    for (const burst of show) {
      assert.ok(burst.end > 0 && burst.end < 3300)
      assert.ok(burst.style['--burst-y'] >= 0 && burst.style['--burst-y'] < 1)
      for (const path of [burst.trails, burst.tips, burst.embers]) {
        assert.match(path, /^M[\d .MQl-]+$/)
      }
    }
  }
})

test('default theme stylesheet exposes every required token as a root custom property', () => {
  const stylesheet = readFileSync(
    new URL('../src/renderer/src/styles/themes/qzone-dark.css', import.meta.url),
    'utf8'
  )

  for (const token of REQUIRED_THEME_TOKENS) {
    const property = `--theme-${token.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`
    assert.match(stylesheet, new RegExp(`${property}\\s*:`), `missing ${property}`)
  }
})

test('default theme uses the bundled ambient canvas texture', () => {
  const theme = THEME_REGISTRY[DEFAULT_THEME_ID]
  const assetUrl = new URL('../src/renderer/src/assets/ambient-canvas.svg', import.meta.url)
  const stylesheet = readFileSync(
    new URL('../src/renderer/src/styles/themes/qzone-dark.css', import.meta.url),
    'utf8'
  )

  assert.equal(theme.assets.backgroundTexture, 'ambient-canvas')
  assert.equal(existsSync(assetUrl), true)
  assert.match(stylesheet, /ambient-canvas\.svg/)
})

test('unknown theme ids fall back to the default theme', () => {
  assert.equal(getTheme('not-registered'), THEME_REGISTRY[DEFAULT_THEME_ID])
})

test('themes cannot replace or recolor the product logo', () => {
  assert.deepEqual(FORBIDDEN_THEME_ASSETS, ['logo'])
  assert.equal('logo' in (THEME_REGISTRY[DEFAULT_THEME_ID].assets || {}), false)
  assert.equal(
    validateTheme({
      ...THEME_REGISTRY[DEFAULT_THEME_ID],
      assets: { ...THEME_REGISTRY[DEFAULT_THEME_ID].assets, logo: 'seasonal-logo.svg' }
    }),
    false
  )

  const titleBar = readFileSync(
    new URL('../src/renderer/src/components/CustomTitleBar/index.vue', import.meta.url),
    'utf8'
  )
  const logoRule = titleBar.match(/\.app-logo\s*\{([^}]+)\}/)?.[1] || ''
  assert.match(logoRule, /var\(--brand-logo-color\)/)
  assert.match(logoRule, /var\(--brand-logo-shadow\)/)
  assert.doesNotMatch(logoRule, /var\(--theme-/)
})

test('the title logo opens the official website without becoming a themed asset', () => {
  const titleBar = readFileSync(
    new URL('../src/renderer/src/components/CustomTitleBar/index.vue', import.meta.url),
    'utf8'
  )

  assert.match(titleBar, /APP_WEBSITE/)
  assert.match(titleBar, /aria-label="打开企鹅相册官网"/)
  assert.match(titleBar, /IPC_SHELL\.OPEN_EXTERNAL, APP_WEBSITE/)
})

test('festival themes use repository-owned shared holiday assets', () => {
  const theme = THEME_REGISTRY['national-day-dark']
  const lanternUrl = new URL('../website/assets/holiday/national-day-lantern.svg', import.meta.url)
  const patternUrl = new URL('../website/assets/holiday/national-day-pattern.svg', import.meta.url)
  const stylesheet = readFileSync(
    new URL('../src/renderer/src/styles/themes/festival-dark.css', import.meta.url),
    'utf8'
  )
  const newYearUrl = new URL('../website/assets/holiday/new-year-fireworks.svg', import.meta.url)
  const springFestivalUrl = new URL(
    '../website/assets/holiday/spring-festival-pattern.svg',
    import.meta.url
  )

  assert.equal(theme.assets.decoration, 'national-day-lantern')
  assert.equal(existsSync(lanternUrl), true)
  assert.equal(existsSync(patternUrl), true)
  assert.equal(existsSync(newYearUrl), true)
  assert.equal(existsSync(springFestivalUrl), true)
  assert.match(stylesheet, /website\/assets\/holiday\/national-day-lantern\.svg/)
  assert.match(stylesheet, /website\/assets\/holiday\/national-day-pattern\.svg/)
})

test('applying a theme updates root metadata and visual tokens without replacing business state', () => {
  const properties = new Map()
  const root = {
    dataset: { businessState: 'preserved' },
    classList: { toggle: () => {} },
    style: { setProperty: (name, value) => properties.set(name, value) },
    childNodes: [{ id: 'page-state' }]
  }

  const originalChildren = root.childNodes
  applyTheme(DEFAULT_THEME_ID, root, 'off')

  assert.equal(root.dataset.theme, DEFAULT_THEME_ID)
  assert.equal(root.dataset.themeMode, 'dark')
  assert.equal(root.dataset.themePhase, 'off')
  assert.equal(root.dataset.businessState, 'preserved')
  assert.equal(root.childNodes, originalChildren)
  assert.equal(properties.get('--theme-brand'), THEME_REGISTRY[DEFAULT_THEME_ID].tokens.brand)
  assert.equal(
    properties.get('--theme-privacy-backdrop'),
    THEME_REGISTRY[DEFAULT_THEME_ID].tokens.privacyBackdrop
  )
  assert.equal(properties.get('--theme-pattern-opacity'), '0.44')
  assert.equal(properties.get('--theme-decoration-opacity'), '0.72')
})

test('holiday themes use one stable holiday state and expose the festival family', () => {
  const properties = new Map()
  const root = {
    dataset: {},
    classList: { toggle: () => {} },
    style: { setProperty: (name, value) => properties.set(name, value) }
  }

  applyTheme('national-day-dark', root, 'holiday')
  assert.equal(properties.get('--theme-brand'), THEME_REGISTRY['national-day-dark'].tokens.brand)
  assert.equal(properties.get('--theme-pattern-opacity'), '0.42')
  assert.equal(properties.get('--theme-decoration-opacity'), '0.48')
  assert.equal(root.dataset.themeFamily, 'festival')
  assert.equal(root.dataset.themePhase, 'holiday')
})

test('the shared manifest exposes National Day, New Year and Spring Festival windows', () => {
  assert.equal(THEME_TIME_ZONE, 'Asia/Shanghai')
  assert.equal(THEME_MANIFEST.targets.includes('desktop'), true)
  assert.equal(THEME_MANIFEST.targets.includes('website'), true)
  assert.deepEqual(resolveThemeStateForDate(new Date('2026-09-27T15:59:59.000Z')), {
    themeId: DEFAULT_THEME_ID,
    campaignId: '',
    phaseId: 'off',
    timezone: THEME_TIME_ZONE
  })
  assert.equal(resolveThemeStateForDate(new Date('2026-09-27T16:00:00.000Z')).phaseId, 'holiday')
  assert.equal(
    resolveThemeStateForDate(new Date('2026-10-07T15:59:59.000Z')).themeId,
    'national-day-dark'
  )
  assert.equal(
    resolveThemeStateForDate(new Date('2026-10-07T16:00:00.000Z')).themeId,
    DEFAULT_THEME_ID
  )
  assert.equal(resolveThemeForDate(new Date('2026-09-27T16:00:00.000Z')), 'national-day-dark')
  assert.equal(
    resolveThemeStateForDate(new Date('2027-01-01T00:00:00+08:00')).themeId,
    'new-year-dark'
  )
  assert.equal(
    resolveThemeStateForDate(new Date('2027-01-04T00:00:00+08:00')).themeId,
    DEFAULT_THEME_ID
  )
  assert.equal(
    resolveThemeStateForDate(new Date('2027-01-30T00:00:00+08:00')).themeId,
    'spring-festival-dark'
  )
  assert.equal(
    resolveThemeStateForDate(new Date('2027-02-21T00:00:00+08:00')).themeId,
    DEFAULT_THEME_ID
  )
})

test('desktop and website holiday manifests stay byte-for-byte equivalent as data', () => {
  const websiteManifest = JSON.parse(
    readFileSync(new URL('../website/holiday-theme-manifest.json', import.meta.url), 'utf8')
  )
  assert.deepEqual(websiteManifest, JSON.parse(JSON.stringify(THEME_MANIFEST)))
})

test('Christmas Eve and Christmas Day share one skin on both sides of Beijing midnight', () => {
  for (const [instant, expected] of [
    ['2026-12-23T15:59:59.999Z', DEFAULT_THEME_ID],
    ['2026-12-23T16:00:00.000Z', 'christmas-dark'],
    ['2026-12-24T15:59:59.999Z', 'christmas-dark'],
    ['2026-12-24T16:00:00.000Z', 'christmas-dark'],
    ['2026-12-25T15:59:59.999Z', 'christmas-dark'],
    ['2026-12-25T16:00:00.000Z', DEFAULT_THEME_ID]
  ]) {
    for (const target of ['desktop', 'website']) {
      assert.equal(
        resolveThemeStateForDate(new Date(instant), THEME_MANIFEST, target).themeId,
        expected,
        instant
      )
    }
  }
})

test('the finalized 2027 New Year skin appears only on January 1–3 in Beijing time', () => {
  const campaign = THEME_MANIFEST.campaigns.find(({ id }) => id === 'new-year-2027')
  assert.deepEqual(campaign.phases, [
    {
      id: 'holiday',
      start: '2027-01-01T00:00:00+08:00',
      end: '2027-01-03T23:59:59+08:00'
    }
  ])
  for (const [instant, expected] of [
    ['2026-12-31T15:59:59.999Z', DEFAULT_THEME_ID],
    ['2026-12-31T16:00:00.000Z', 'new-year-dark'],
    ['2026-12-31T08:00:00-08:00', 'new-year-dark'],
    ['2027-01-03T15:59:59.999Z', 'new-year-dark'],
    ['2027-01-03T16:00:00.000Z', DEFAULT_THEME_ID],
    ['2028-01-01T00:00:00+08:00', DEFAULT_THEME_ID]
  ]) {
    assert.equal(resolveThemeStateForDate(new Date(instant)).themeId, expected, instant)
  }
})

test('the 2027 Spring Festival window covers Little New Year through Lantern Festival', () => {
  for (const [instant, expected] of [
    ['2027-01-29T15:59:59.999Z', DEFAULT_THEME_ID],
    ['2027-01-29T16:00:00.000Z', 'spring-festival-dark'],
    ['2027-02-06T00:00:00+08:00', 'spring-festival-dark'],
    ['2027-02-20T15:59:59.999Z', 'spring-festival-dark'],
    ['2027-02-20T16:00:00.000Z', DEFAULT_THEME_ID]
  ]) {
    assert.equal(resolveThemeStateForDate(new Date(instant)).themeId, expected, instant)
  }
})

test('an expired manifest fails closed to the default theme', () => {
  const expiredManifest = {
    ...THEME_MANIFEST,
    validUntil: '2026-09-27T23:59:59+08:00'
  }
  assert.equal(
    resolveThemeStateForDate(new Date('2026-09-28T00:00:00+08:00'), expiredManifest).themeId,
    DEFAULT_THEME_ID
  )
})

test('every public website page loads the independent holiday runtime', () => {
  for (const path of [
    '../website/index.html',
    '../website/features/index.html',
    '../website/privacy/index.html',
    '../website/404.html'
  ]) {
    const html = readFileSync(new URL(path, import.meta.url), 'utf8')
    assert.match(html, /holiday-theme\.js\?v=/, `${path} must load the holiday runtime`)
  }
})

test('website presentation does not restore cursor-following light effects', () => {
  const runtime = readFileSync(new URL('../website/main.js', import.meta.url), 'utf8')
  const stylesheet = readFileSync(new URL('../website/styles.css', import.meta.url), 'utf8')

  assert.doesNotMatch(runtime, /pointermove|setupSurfaceMotion|--spotlight-/)
  assert.doesNotMatch(stylesheet, /--spotlight-|--depth-|--material-[xy]|is-depth-active/)
})

test('fixed date windows support future lunar holiday themes', () => {
  const schedules = [
    { themeId: 'national-day-dark', kind: 'fixed', start: '2027-02-05', end: '2027-02-20' }
  ]
  assert.equal(
    resolveThemeForDate(new Date('2027-02-10T04:00:00.000Z'), schedules),
    'national-day-dark'
  )
  assert.equal(
    resolveThemeForDate(new Date('2027-02-21T04:00:00.000Z'), schedules),
    DEFAULT_THEME_ID
  )
  assert.equal(SEASONAL_THEME_SCHEDULES[0].kind, 'fixed')
})

test('server time calibration is cached and used without blocking offline launches', async () => {
  const values = new Map()
  const storage = {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value)
  }
  const serverTime = 'Mon, 28 Sep 2026 04:00:00 GMT'
  const clock = await syncThemeClock({
    url: 'https://example.test/holiday-theme-manifest.json',
    storage,
    fetchImpl: async () => ({
      ok: true,
      headers: { get: (name) => (name.toLowerCase() === 'date' ? serverTime : null) },
      json: async () => THEME_MANIFEST
    })
  })

  assert.equal(clock.source, 'server')
  assert.equal(values.has(THEME_CLOCK_CACHE_KEY), true)
  const cached = getThemeClock(storage, JSON.parse(values.get(THEME_CLOCK_CACHE_KEY)).observedAt)
  assert.equal(cached.source, 'server-cache')
  assert.ok(Number.isFinite(cached.offsetMs))
})

test('development theme console previews and restores themes without replacing page state', () => {
  const properties = new Map()
  const root = {
    dataset: { pageState: 'preserved' },
    classList: { toggle: () => {} },
    style: { setProperty: (name, value) => properties.set(name, value) },
    childNodes: [{ id: 'current-page' }]
  }
  const originalChildren = root.childNodes
  const debugTarget = {}
  const stop = startThemeRuntime({ root, debugTarget })
  const themeConsole = debugTarget[THEME_CONSOLE_GLOBAL]

  assert.deepEqual(
    themeConsole.list().map(({ id }) => id),
    ['qzone-dark', 'national-day-dark', 'christmas-dark', 'new-year-dark', 'spring-festival-dark']
  )
  themeConsole.use('national-day-dark')
  assert.equal(root.dataset.theme, 'national-day-dark')
  assert.equal(root.dataset.themePhase, 'holiday')
  assert.equal(root.dataset.themeTimeSource, 'console')
  assert.equal(root.dataset.pageState, 'preserved')
  assert.equal(root.childNodes, originalChildren)

  themeConsole.use('qzone-dark')
  assert.equal(root.dataset.theme, 'qzone-dark')
  assert.equal(root.dataset.themePhase, 'off')
  assert.throws(() => themeConsole.use('not-registered'), /未知主题/)

  themeConsole.auto()
  assert.notEqual(root.dataset.themeTimeSource, 'console')
  stop()
  assert.equal(THEME_CONSOLE_GLOBAL in debugTarget, false)
})

test('a development preview survives reloads in its window and auto clears it', () => {
  const values = new Map()
  const sessionStorage = {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key)
  }
  const root = { dataset: {}, classList: { toggle() {} }, style: { setProperty() {} } }
  const firstWindow = { sessionStorage }
  const firstStop = startThemeRuntime({ root, debugTarget: firstWindow })
  firstWindow.QzoneTheme.use('new-year-dark')
  assert.equal(values.get(THEME_PREVIEW_STORAGE_KEY), 'new-year-dark')
  firstStop()

  const reloadedWindow = { sessionStorage }
  const stop = startThemeRuntime({ root, debugTarget: reloadedWindow })
  assert.equal(root.dataset.theme, 'new-year-dark')
  assert.equal(reloadedWindow.QzoneTheme.current().source, 'console')
  reloadedWindow.QzoneTheme.auto()
  assert.equal(values.has(THEME_PREVIEW_STORAGE_KEY), false)
  assert.notEqual(reloadedWindow.QzoneTheme.current().source, 'console')
  stop()
})

test('production ignores development preview storage and keeps the date policy', () => {
  const root = { dataset: {}, classList: { toggle() {} }, style: { setProperty() {} } }
  const savedStorage = globalThis.sessionStorage
  globalThis.sessionStorage = {
    getItem() {
      throw new Error('Production must not read the development preview')
    }
  }
  let stop
  try {
    stop = startThemeRuntime({ root })
    assert.equal(root.dataset.theme, resolveThemeForDate(new Date()))
    assert.notEqual(root.dataset.themeTimeSource, 'console')
  } finally {
    stop?.()
    if (savedStorage === undefined) delete globalThis.sessionStorage
    else globalThis.sessionStorage = savedStorage
  }
})

test('invalid or unavailable development preview storage safely falls back', () => {
  const root = { dataset: {}, classList: { toggle() {} }, style: { setProperty() {} } }
  let removed = false
  const invalid = {
    sessionStorage: {
      getItem: () => 'constructor',
      removeItem: () => {
        removed = true
      }
    }
  }
  const firstStop = startThemeRuntime({ root, debugTarget: invalid })
  assert.equal(removed, true)
  assert.notEqual(root.dataset.themeTimeSource, 'console')
  assert.throws(() => invalid.QzoneTheme.use('constructor'), /未知主题/)
  firstStop()

  const blocked = {
    sessionStorage: {
      getItem() {
        throw new Error('blocked')
      },
      setItem() {
        throw new Error('blocked')
      },
      removeItem() {
        throw new Error('blocked')
      }
    }
  }
  const stop = startThemeRuntime({ root, debugTarget: blocked })
  assert.doesNotThrow(() => blocked.QzoneTheme.use('new-year-dark'))
  assert.equal(root.dataset.theme, 'new-year-dark')
  assert.doesNotThrow(() => blocked.QzoneTheme.auto())
  stop()
})
