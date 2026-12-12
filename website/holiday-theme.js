;(function () {
  'use strict'

  const MANIFEST_URL = '/holiday-theme-manifest.json'
  const RESYNC_INTERVAL_MS = 10 * 60 * 1000
  // Apply the known calendar before the stylesheet is parsed. The network
  // manifest remains authoritative and will immediately correct this seed.
  // This avoids a full-page restyle and large paint immediately after first render.
  const BOOTSTRAP_MANIFEST = {
    revision: '2026-holiday-calendar-v4',
    validUntil: '2027-02-28T23:59:59+08:00',
    killSwitch: false,
    targets: ['website'],
    campaigns: [
      {
        id: 'national-day-2026',
        themeId: 'national-day-dark',
        phases: [
          {
            id: 'holiday',
            start: '2026-09-28T00:00:00+08:00',
            end: '2026-10-07T23:59:59+08:00'
          }
        ]
      },
      {
        id: 'christmas-2026',
        themeId: 'christmas-dark',
        phases: [
          {
            id: 'holiday',
            start: '2026-12-24T00:00:00+08:00',
            end: '2026-12-25T23:59:59+08:00'
          }
        ]
      },
      {
        id: 'new-year-2027',
        themeId: 'new-year-dark',
        phases: [
          {
            id: 'holiday',
            start: '2027-01-01T00:00:00+08:00',
            end: '2027-01-03T23:59:59+08:00'
          }
        ]
      },
      {
        id: 'spring-festival-2027',
        themeId: 'spring-festival-dark',
        phases: [
          {
            id: 'holiday',
            start: '2027-01-30T00:00:00+08:00',
            end: '2027-02-20T23:59:59+08:00'
          }
        ]
      }
    ]
  }
  const root = document.documentElement
  let manifest = BOOTSTRAP_MANIFEST
  let clockSource = 'local'
  let clockAnchor = null
  let lastSyncAt = -Infinity
  const springSheets = new Map()
  let springAssets
  let springSeal
  let mountingSeal = false
  let usageModule
  let usage
  let contentReady = document.readyState === 'complete'

  renderTheme()
  document.addEventListener(
    'DOMContentLoaded',
    () => {
      contentReady = true
      syncHoliday()
    },
    { once: true }
  )
  syncThemeManifest().catch(() => {
    // 节日装饰是渐进增强能力，任何异常都不能影响官网的主要内容与下载入口。
  })
  window.setInterval(refreshTheme, 60_000)
  window.addEventListener('focus', refreshTheme)
  document.addEventListener('visibilitychange', refreshTheme)

  function monotonicNow() {
    return window.performance?.now?.() ?? Date.now()
  }

  function currentTime() {
    if (!clockAnchor) return Date.now()
    return clockAnchor.nowMs + Math.max(0, monotonicNow() - clockAnchor.monotonicMs)
  }

  function refreshTheme() {
    renderTheme()
    if (monotonicNow() - lastSyncAt >= RESYNC_INTERVAL_MS) {
      syncThemeManifest().catch(() => {})
    }
  }

  async function syncThemeManifest() {
    lastSyncAt = monotonicNow()
    const response = await fetch(MANIFEST_URL, {
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    })
    if (!response.ok) return

    const remoteManifest = await response.json()
    const serverNow = Date.parse(response.headers.get('date') || '')
    clockSource = Number.isFinite(serverNow) ? 'server' : 'local'
    clockAnchor = {
      nowMs: Number.isFinite(serverNow) ? serverNow : Date.now(),
      monotonicMs: monotonicNow()
    }
    manifest = remoteManifest
    renderTheme()
  }

  function clearTheme() {
    delete root.dataset.holidayCampaign
    delete root.dataset.holidayTheme
    delete root.dataset.holidayFamily
    delete root.dataset.holidayPhase
    delete root.dataset.holidayRevision
    delete root.dataset.holidayTimeSource
    const themeMeta = document.querySelector('meta[name="theme-color"]')
    if (themeMeta?.dataset.defaultContent) themeMeta.content = themeMeta.dataset.defaultContent
    syncHoliday()
  }

  function renderTheme() {
    if (!manifest) return
    // Calendar endpoints include the full final second, as in the desktop client.
    const now = Math.floor(currentTime() / 1000) * 1000
    if (
      manifest?.killSwitch ||
      !Array.isArray(manifest?.targets) ||
      !manifest.targets.includes('website') ||
      !Array.isArray(manifest.campaigns) ||
      (manifest.validUntil && now > Date.parse(manifest.validUntil))
    ) {
      clearTheme()
      return
    }

    const active = manifest.campaigns
      .flatMap((campaign) => (campaign.phases || []).map((phase) => ({ campaign, phase })))
      .find(({ phase }) => now >= Date.parse(phase.start) && now <= Date.parse(phase.end))
    if (!active) {
      clearTheme()
      return
    }

    root.dataset.holidayTheme = active.campaign.themeId
    root.dataset.holidayCampaign = active.campaign.id || ''
    root.dataset.holidayFamily = 'festival'
    root.dataset.holidayPhase = active.phase.id
    root.dataset.holidayRevision = manifest.revision || ''
    root.dataset.holidayTimeSource = clockSource

    const themeMeta = document.querySelector('meta[name="theme-color"]')
    if (themeMeta) {
      if (!themeMeta.dataset.defaultContent) themeMeta.dataset.defaultContent = themeMeta.content
      const themeColors = {
        'national-day-dark': '#fbfaf8',
        'christmas-dark': '#193c32',
        'new-year-dark': '#322427',
        'spring-festival-dark': '#2c171b'
      }
      themeMeta.content = themeColors[active.campaign.themeId] || '#f7f7f8'
    }
    syncHoliday()
  }

  async function syncHoliday() {
    if (!contentReady) return
    if (root.dataset.holidayCampaign && !usage) {
      try {
        usageModule ??= import('/assets/holiday/holiday-usage.mjs')
        const { mountHolidayUsage } = await usageModule
        usage ??= mountHolidayUsage((properties, unload) => {
          document.dispatchEvent(
            new CustomEvent('qzone-website-holiday', { detail: { properties, unload } })
          )
        })
      } catch {
        usageModule = null
      }
    }
    usage?.refresh()
    syncSpringSeal()
  }

  function loadSpringStyles(name) {
    if (springSheets.has(name)) return springSheets.get(name)
    const loaded = new Promise((resolve, reject) => {
      const sheet = document.createElement('link')
      sheet.rel = 'stylesheet'
      sheet.href = '/assets/holiday/' + name + '.css'
      sheet.onload = resolve
      sheet.onerror = () => {
        springSheets.delete(name)
        sheet.remove()
        reject(new Error('Spring style unavailable'))
      }
      document.head.append(sheet)
    })
    springSheets.set(name, loaded)
    return loaded
  }

  async function syncSpringSeal() {
    if (root.dataset.holidayTheme !== 'spring-festival-dark') {
      springSeal?.destroy()
      springSeal = null
      return
    }
    if (document.readyState === 'loading' || springSeal || mountingSeal) return
    const brand = document.querySelector('.site-header .brand')
    if (!brand) return
    mountingSeal = true
    try {
      springAssets ??= Promise.all([
        import('/assets/holiday/spring-celebration.mjs'),
        import('/assets/holiday/spring-snow.mjs'),
        loadSpringStyles('spring-celebration'),
        loadSpringStyles('spring-snow')
      ])
      const [{ mountSpringCelebration }, { mountSnowCap }] = await springAssets
      if (root.dataset.holidayTheme !== 'spring-festival-dark') return
      const host = document.createElement('span')
      host.className = 'site-spring-seal'
      const button = document.createElement('button')
      button.type = 'button'
      button.title = '点击放烟花，长按抽福签（Shift + Enter）'
      button.setAttribute('aria-label', '春，点击放烟花，长按或按 Shift + Enter 抽福签')
      button.setAttribute('aria-keyshortcuts', 'Shift+Enter')
      const stamp = document.createElement('span')
      stamp.textContent = '春'
      button.append(stamp)
      const status = document.createElement('span')
      status.className = 'site-season-status'
      status.setAttribute('role', 'status')
      status.setAttribute('aria-atomic', 'true')
      host.append(button, status)
      brand.after(host)
      const celebration = mountSpringCelebration(button, status)
      const frame = document.querySelector('.hero-product .product-frame')
      const decorations = []
      if (frame) {
        const cap = document.createElement('button')
        cap.type = 'button'
        cap.className = 'spring-snow-cap spring-snow-cap--product'
        frame.append(cap)
        decorations.push([cap, mountSnowCap(cap, 'product')])
      }
      const download = document.querySelector('[data-smart-download]')
      if (download) {
        const cap = document.createElement('span')
        cap.className = 'spring-snow-cap spring-snow-cap--download'
        cap.setAttribute('aria-hidden', 'true')
        download.append(cap)
        decorations.push([cap, mountSnowCap(cap, 'download', Math.floor(Math.random() * 2))])
      }
      springSeal = {
        destroy() {
          celebration.destroy()
          for (const [cap, stop] of decorations) {
            stop()
            cap.remove()
          }
          host.remove()
        }
      }
    } catch {
      springAssets = null
    } finally {
      mountingSeal = false
    }
  }
})()
