import assert from 'node:assert/strict'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { app, BrowserWindow } from 'electron'

const directory = process.env.QZONE_PRODUCTION_STARTUP_DIR
app.setPath('userData', join(directory, 'profile'))
app.disableHardwareAcceleration()
app
  .whenReady()
  .then(runChecks)
  .catch((error) => {
    console.error(error)
    app.exit(1)
  })

async function runChecks() {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: join(directory, 'out', 'preload', 'index.js'),
      contextIsolation: true,
      sandbox: true
    }
  })
  const contents = window.webContents
  contents.session.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    (_, done) => {
      done({ cancel: true })
    }
  )
  const exceptions = []
  contents.debugger.attach('1.3')
  contents.debugger.on('message', (_, method, { exceptionDetails }) => {
    if (method === 'Runtime.exceptionThrown') {
      exceptions.push(exceptionDetails.exception?.description || exceptionDetails.text)
    }
  })
  await Promise.all([
    window.loadFile(join(directory, 'out', 'renderer', 'index.html')),
    contents.debugger.sendCommand('Runtime.enable')
  ])

  const checkLogin = `Boolean(location.hash === '#/login' && window.QzoneAPI &&
    document.querySelector('.login-box') && !Object.hasOwn(window, 'QzoneTheme'))`
  const deadline = Date.now() + 10000
  let loginReady = false
  while (Date.now() < deadline && !exceptions.length) {
    loginReady = await contents.executeJavaScript(checkLogin)
    if (loginReady) break
    await delay(100)
  }
  assert.ok(loginReady, exceptions.join('\n') || 'The production login screen did not render')
  console.log('Production login ready')
  app.exit(0)
}
