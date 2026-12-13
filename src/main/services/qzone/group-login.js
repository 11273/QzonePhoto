import { BrowserWindow, session } from 'electron'

const origin = 'https://web.qun.qq.com'
const loginUrl =
  'https://xui.ptlogin2.qq.com/cgi-bin/xlogin?appid=715030901&daid=73&hide_close_icon=1&s_url=https%3A%2F%2Fqun.qq.com%2F'
const account = (value) => String(value || '').replace(/^o?0*/, '')
let active = ''
let dialog
const groupSession = () => session.fromPartition('group-notice-login')

export function clearGroupLogin() {
  active = ''
  dialog?.destroy()
  return groupSession()
    .clearStorageData()
    .catch(() => {})
}

export async function groupCredentials(uin) {
  if (!active || active !== account(uin)) return
  const values = await groupSession().cookies.get({ url: origin })
  const cookies = Object.fromEntries(values.map(({ name, value }) => [name, value]))
  if (
    account(cookies.p_uin) !== active ||
    account(cookies.uin) !== active ||
    !cookies.skey ||
    !cookies.p_skey
  )
    return
  return {
    skey: cookies.skey,
    cookie: ['uin', 'skey', 'p_uin', 'p_skey'].map((key) => key + '=' + cookies[key]).join('; ')
  }
}

export async function verifyGroupLogin(event, { headers }) {
  const owner = account(headers?.uin)
  if (!/^[1-9]\d{4,11}$/.test(owner) || !headers?.p_skey)
    return { code: -1, message: '请先登录 QQ 空间' }
  if (dialog) {
    dialog.focus()
    return { code: -1, message: '请先完成已打开的群验证' }
  }
  const ses = groupSession()
  ses.setPermissionRequestHandler((_web, _permission, respond) => respond(false))
  ses.setPermissionCheckHandler(() => false)
  const win = new BrowserWindow({
    width: 470,
    height: 400,
    autoHideMenuBar: true,
    title: '验证群公告登录',
    parent: BrowserWindow.fromWebContents(event.sender) || undefined,
    webPreferences: {
      session: ses,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true
    }
  })
  dialog = win
  active = ''
  const contents = win.webContents
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const guard = (e, destination) => {
    let allowed = false
    try {
      const url = new URL(destination)
      allowed =
        url.protocol === 'https:' &&
        !url.port &&
        (url.hostname === 'qun.qq.com' ||
          url.hostname === 'ptlogin2.qun.qq.com' ||
          url.hostname.endsWith('.ptlogin2.qq.com'))
    } catch {
      /* 拦截无效跳转 */
    }
    if (!allowed) e.preventDefault()
  }
  contents.on('will-navigate', guard)
  contents.on('will-redirect', guard)
  return new Promise((resolve) => {
    let verified = false
    const finish = (message) => {
      if (dialog !== win) return
      if (!message) verified = true
      resolve(message ? { code: -1, message } : { code: 0 })
      win.destroy()
    }
    win.once('closed', () => {
      dialog = null
      if (!verified) active = ''
      resolve({ code: -1, message: '已取消群公告验证' })
    })
    contents.on('did-navigate', async (_event, url) => {
      if (new URL(url).origin !== 'https://qun.qq.com' || dialog !== win) return
      active = owner
      const auth = await groupCredentials(owner).catch(() => null)
      finish(auth ? '' : '请使用当前 QQ 空间账号完成群验证')
    })
    ses
      .clearStorageData()
      .then(() => {
        if (!win.isDestroyed()) return win.loadURL(loginUrl)
      })
      .catch(() => finish('无法打开群验证，请稍后重试'))
  })
}
