import { Menu, clipboard, dialog } from 'electron'
import { reportHealthEvent } from '@main/services/app-telemetry'

// Chromium supplies the image that was actually hit, including blob URLs and local preview tokens.
export function installImageContextMenu(win) {
  const contents = win.webContents
  const session = contents.session
  const pending = new Set()

  function forget(request) {
    clearTimeout(request.timer)
    pending.delete(request)
  }

  function reportFailure() {
    if (!win.isDestroyed()) {
      void dialog.showMessageBox(win, {
        type: 'warning',
        message: '图片未能保存',
        detail: '请重新打开图片后再试一次。'
      })
    }
  }

  function saveImage(url) {
    if (contents.isDestroyed()) return
    // Chromium may abandon a request before creating a DownloadItem. A retry is independent.
    const request = { url, timer: setTimeout(() => pending.delete(request), 120_000) }
    pending.add(request)
    try {
      contents.downloadURL(url, { headers: { Accept: 'image/*' } })
    } catch {
      forget(request)
      reportFailure()
    }
  }

  function onDownload(event, item, source) {
    if (source !== contents || !pending.size) return
    const url = item.getURLChain()[0]
    const request = [...pending].find((entry) => entry.url === url)
    if (!request) return
    forget(request)
    // An expired album URL can return a login page instead of the image.
    if (/^(?:text\/|application\/(?:json|xml))/.test(item.getMimeType())) {
      event.preventDefault()
      reportFailure()
      return
    }
    item.setSaveDialogOptions({ title: '图片另存为' })
    item.once('done', (_event, state) => {
      if (state === 'interrupted') reportFailure()
    })
  }

  session.on('will-download', onDownload)
  contents.once('destroyed', () => {
    session.off('will-download', onDownload)
    for (const request of pending) forget(request)
  })

  contents.on('context-menu', (_event, params) => {
    if (
      params.frame !== contents.mainFrame ||
      params.mediaType !== 'image' ||
      !params.hasImageContents
    )
      return
    const { srcURL, x, y } = params
    const item = (label, action, perform) => ({
      label,
      click() {
        perform()
        void reportHealthEvent({ event: 'client_feature_action', properties: { action } }).catch(
          () => {}
        )
      }
    })
    const items = [
      item('复制图片', 'image_copy', () => contents.copyImageAt(x, y)),
      item('图片另存为…', 'image_save_as', () => saveImage(srcURL))
    ]
    if (/^https?:\/\//i.test(srcURL)) {
      items.push(
        { type: 'separator' },
        item('复制图片链接', 'image_copy_link', () => clipboard.writeText(srcURL))
      )
    }
    Menu.buildFromTemplate(items).popup({ window: win })
  })
}
