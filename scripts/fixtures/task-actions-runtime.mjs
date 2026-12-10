import assert from 'node:assert/strict'
import { app, BrowserWindow } from 'electron'
import { setTimeout as delay } from 'node:timers/promises'

app.setPath('userData', process.env.QZONE_ACTIONS_PROFILE)
app.disableHardwareAcceleration()
app
  .whenReady()
  .then(async () => {
    app.dock?.hide()
    const window = new BrowserWindow({
      // Xvfb needs a mapped window for animation frames and transitions.
      show: process.platform === 'linux',
      width: 1080,
      height: 750,
      webPreferences: {
        sandbox: true,
        backgroundThrottling: false,
        partition: `actions-${process.pid}`
      }
    })
    const errors = []
    window.webContents.on('console-message', (event) => {
      if (event.level === 'error') errors.push(event.message)
    })
    const evaluate = (code) => window.webContents.executeJavaScript(code)
    const reload = async () => {
      const loaded = new Promise((resolve) => window.webContents.once('did-finish-load', resolve))
      window.reload()
      await loaded
    }
    const ready = async (expression) => {
      for (let attempt = 0; attempt < 500; attempt++) {
        if (await evaluate(expression)) return
        await delay(30)
      }
      throw Error('UI did not become ready: ' + expression)
    }
    try {
      await window.loadURL(process.env.QZONE_ACTIONS_URL + '/scripts/fixtures/download-layout.html')
      await ready('typeof window.exerciseTaskDeletionOptions === "function"')
      const count = await evaluate('window.exerciseTaskDeletionOptions()')
      assert.equal(count, 24)
      await evaluate('sessionStorage.clear();localStorage.removeItem("global-privacy-preference")')
      await window.loadURL(
        process.env.QZONE_ACTIONS_URL + '/scripts/fixtures/privacy-controls.html'
      )
      await ready('typeof window.privacySnapshot === "function"')
      assert.deepEqual(await evaluate('window.privacySnapshot()'), {
        mode: true,
        remember: false,
        saved: null,
        label: '隐私'
      })
      assert.equal((await evaluate('window.privacyPress(50)')).mode, false)
      let result = await evaluate('window.privacyPress(800)')
      assert.deepEqual(result, {
        mode: false,
        remember: true,
        saved: { mode: false },
        label: '公开'
      })
      await evaluate('window.privacyNewSession()')
      await reload()
      await ready('typeof window.privacySnapshot === "function"')
      assert.equal((await evaluate('window.privacySnapshot()')).mode, false)
      result = await evaluate('window.privacyPress(50)')
      assert.deepEqual(result, { mode: true, remember: true, saved: { mode: true }, label: '隐私' })
      result = await evaluate('window.privacyPress(800)')
      assert.deepEqual(result, { mode: true, remember: false, saved: null, label: '隐私' })
      await evaluate('window.privacyPress(50);')
      await evaluate('window.privacyNewSession()')
      await reload()
      await ready('typeof window.privacySnapshot === "function"')
      assert.equal((await evaluate('window.privacySnapshot()')).mode, true)
      assert.deepEqual(errors, [])
      console.log(
        'TASK_ACTIONS_OK: 24 kind/status deletion menus, cancel/confirm and local file choices; actual titlebar short/long press, no trailing toggle, remembered public/private state and safe restart'
      )
      window.destroy()
      app.exit(0)
    } catch (error) {
      console.error(error)
      console.error(errors)
      window.destroy()
      app.exit(1)
    }
  })
  .catch((error) => {
    console.error(error)
    app.exit(1)
  })
