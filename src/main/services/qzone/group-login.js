import { BrowserWindow, session } from 'electron'

const services = {
  notices: {
    origin: 'https://web.qun.qq.com',
    redirect: 'https://qun.qq.com/',
    title: '验证 QQ 群登录',
    params: { appid: '715030901', daid: '73', hide_close_icon: '1' }
  },
  recovery: {
    origin: 'https://huifu.qq.com',
    redirect: 'https://huifu.qq.com/recovery/index.html?frag=1',
    title: '验证好友恢复记录登录',
    params: {
      appid: '715021417',
      daid: '768',
      style: '20',
      proxy_url: 'https://huifu.qq.com/proxy.html'
    }
  }
}
const account = (value) => String(value || '').replace(/^o?0*/, '')

let dialog
const groupSession = () => session.fromPartition('persist:qq-services')

export function clearGroupLogin() {
  dialog?.destroy()
  return groupSession()
    .clearStorageData()
    .catch(() => {})
}

async function credentials(ses, origin, owner) {
  const values = await ses.cookies.get({ url: origin })
  const cookies = Object.fromEntries(values.map(({ name, value }) => [name, value]))
  if (account(cookies.uin) !== owner || !cookies.skey) return
  const serviceDomain = new URL(origin).hostname.replace(/^web\./, '')
  const scoped = values.find(
    (c) => c.name === 'p_skey' && c.domain?.replace(/^\./, '') === serviceDomain
  )
  const verified = scoped && account(cookies.p_uin) === owner
  return {
    skey: cookies.skey,
    pKey: verified ? scoped.value : '',
    cookie:
      'uin=' +
      cookies.uin +
      '; skey=' +
      cookies.skey +
      (verified ? '; p_uin=' + cookies.p_uin + '; p_skey=' + scoped.value : '')
  }
}

export async function groupCredentials(uin, cookies = {}, purpose = 'notices') {
  const owner = account(uin)
  if (!/^[1-9]\d{4,11}$/.test(owner)) return
  const { origin } = services[purpose]
  for (const ses of [groupSession(), session.fromPartition('persist:qzone')]) {
    const auth = await credentials(ses, origin, owner)
    if (auth?.pKey) return auth
  }
  if (purpose === 'recovery') return
  if (
    cookies.skey &&
    (!cookies.uin || account(cookies.uin) === owner) &&
    /^[^;\s]+$/.test(cookies.skey)
  )
    return { skey: cookies.skey, cookie: 'uin=' + uin + '; skey=' + cookies.skey }
}

export async function verifyGroupLogin(event, { headers, payload }) {
  const purpose = payload?.purpose === 'recovery' ? 'recovery' : 'notices'
  const service = services[purpose]
  const redirect = new URL(service.redirect)
  const loginUrl =
    'https://xui.ptlogin2.qq.com/cgi-bin/xlogin?' +
    new URLSearchParams({ ...service.params, s_url: service.redirect })
  const owner = account(headers?.uin)
  if (!/^[1-9]\d{4,11}$/.test(owner) || !headers?.p_skey)
    return { code: -1, message: '请先登录 QQ 空间' }
  if (dialog) {
    dialog.focus()
    return { code: -1, message: '请先完成已打开的验证' }
  }
  const ses = groupSession()
  ses.setPermissionRequestHandler((_web, _permission, respond) => respond(false))
  ses.setPermissionCheckHandler(() => false)
  const win = new BrowserWindow({
    width: 470,
    height: 400,
    autoHideMenuBar: true,
    title: service.title,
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
  const contents = win.webContents
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const guard = (e, destination) => {
    let allowed = false
    try {
      const url = new URL(destination)
      allowed =
        url.protocol === 'https:' &&
        !url.port &&
        (url.hostname === redirect.hostname ||
          url.hostname === 'ptlogin2.' + redirect.hostname ||
          url.hostname.endsWith('.ptlogin2.qq.com'))
    } catch {
      /* 拦截无效跳转 */
    }
    if (!allowed) e.preventDefault()
  }
  contents.on('will-navigate', guard)
  contents.on('will-redirect', guard)
  return new Promise((resolve) => {
    const finish = (message) => {
      if (dialog !== win) return
      resolve(message ? { code: -1, message } : { code: 0 })
      win.destroy()
    }
    win.once('closed', () => {
      dialog = null
      resolve({ code: -1, message: '已取消验证' })
    })
    contents.on('did-navigate', async (_event, url) => {
      if (new URL(url).origin !== redirect.origin || dialog !== win) return
      const auth = await credentials(ses, service.origin, owner).catch(() => null)
      if (auth?.pKey) await ses.cookies.flushStore().catch(() => {})
      finish(auth?.pKey ? '' : '请使用当前 QQ 空间账号完成验证')
    })
    win.loadURL(loginUrl).catch(() => finish('无法打开验证，请稍后重试'))
  })
}
