import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { app, BrowserWindow } from 'electron'
import { setTimeout as delay } from 'node:timers/promises'

app.setPath('userData', process.env.QZONE_ARCHIVE_BROWSER_DIR)
app.disableHardwareAcceleration()
app
  .whenReady()
  .then(async () => {
    app.dock?.hide()
    const window = new BrowserWindow({
      show: false,
      webPreferences: {
        sandbox: true,
        backgroundThrottling: false,
        partition: `archive-${process.pid}`
      }
    })
    const errors = []
    const remote = []
    window.webContents.on('console-message', (event) => {
      if (event.level === 'error') errors.push(event.message)
    })
    window.webContents.session.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*'] },
      (details, callback) => {
        remote.push(details.url)
        callback({ cancel: true })
      }
    )
    window.webContents.session.enableNetworkEmulation({ offline: true })
    try {
      for (const width of [375, 768, 1280]) {
        window.setContentSize(width, 900)
        await window.loadFile(process.env.QZONE_ARCHIVE_BROWSER_HTML)
        await window.webContents.executeJavaScript(
          `document.querySelectorAll('img').forEach(image => image.loading = 'eager')`
        )
        let result
        for (let attempt = 0; attempt < 100; attempt++) {
          result = await window.webContents.executeJavaScript(
            `({images:[...document.images].map(image=>({complete:image.complete,width:image.naturalWidth})),articles:document.querySelectorAll('article').length,overflow:document.documentElement.scrollWidth>innerWidth+1,script:!!window.__archiveAttack,years:document.querySelectorAll('nav a').length,hasText:document.body.innerText.includes('<script>window.__archiveAttack = true</script>')})`
          )
          if (result.images.every((image) => image.complete)) break
          await delay(20)
        }
        assert.equal(result.articles, 12)
        assert.ok(
          result.images.every((image) => image.width > 0),
          JSON.stringify(result)
        )
        assert.equal(result.overflow, false)
        assert.equal(result.script, false)
        assert.equal(result.hasText, true)
        assert.ok(result.years > 5)
        if (width === 1280 && process.env.QZONE_ARCHIVE_SCREENSHOT)
          await fs.writeFile(
            process.env.QZONE_ARCHIVE_SCREENSHOT,
            (await window.webContents.capturePage()).toPNG()
          )
      }
      assert.deepEqual(remote, [])
      assert.deepEqual(errors, [])
      console.log(
        'FEED_ARCHIVE_BROWSER_OK: moved folder, offline images, escaped text, 3 viewport sizes, zero remote requests'
      )
      window.destroy()
      app.exit(0)
    } catch (error) {
      console.error(error)
      console.error('Renderer errors:', errors)
      window.destroy()
      app.exit(1)
    }
  })
  .catch((error) => {
    console.error(error)
    app.exit(1)
  })
