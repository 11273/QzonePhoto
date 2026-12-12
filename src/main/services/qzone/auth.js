import { ptqrshow, xlogin, ptqrlogin } from '@main/api'
import { getface, jump, pt_get_st, pt_get_uins, xlogin as localXlogin } from '@main/api/qzone/local'
import request from '@main/api/utils/request'
import { extractJson, parseSetCookie } from '@main/utils'

const DEFAULT_LOCAL_FACE = 'https://ui.ptlogin2.qq.com/style/0/images/1.gif'

export class QzoneAuthService {
  constructor() {
    this.token = null
    this.localFaceCache = new Map()
    this.localAccountsPromise = null
  }

  isValidLocalFace(face) {
    return typeof face === 'string' && face && face !== DEFAULT_LOCAL_FACE
  }

  async getLocalUnis() {
    // 登录页的挂载、窗口聚焦和定时刷新可能同时触发扫描。复用同一请求，避免重复探测本机 QQ 服务。
    if (this.localAccountsPromise) return this.localAccountsPromise

    this.localAccountsPromise = this._getLocalUnis()
    try {
      return await this.localAccountsPromise
    } finally {
      this.localAccountsPromise = null
    }
  }

  async _getLocalUnis() {
    try {
      const xloginRes = await localXlogin()
      const pt_local_token = xloginRes?.pt_local_token

      if (!pt_local_token) {
        console.warn('[登录] 本机登录暂不可用')
        return
      }

      const { data: ptGetUinsRes, cookie } = await pt_get_uins(pt_local_token, xloginRes.olu)

      if (!ptGetUinsRes || typeof ptGetUinsRes !== 'string') {
        console.warn('[登录] 账号列表不可用')
        return
      }

      const jsonData = extractJson(ptGetUinsRes)

      // 并发获取所有头像
      const results = await Promise.all(
        jsonData.map(async (user) => {
          const face = await getface(user.uin, cookie.olu).catch()
          const cachedFace = this.localFaceCache.get(user.uin)
          const stableFace = this.isValidLocalFace(face) ? face : cachedFace || DEFAULT_LOCAL_FACE
          if (this.isValidLocalFace(face)) {
            this.localFaceCache.set(user.uin, face)
          }
          return {
            ...user,
            pt_local_token,
            face: stableFace,
            faceStatus: this.isValidLocalFace(face) ? 'fresh' : cachedFace ? 'cached' : 'fallback'
          }
        })
      )
      return results
    } catch (err) {
      console.warn('[登录] 读取本机账号失败', err?.code)
    }
  }

  async localLogin(preload) {
    const { pt_local_token, uin } = preload.userInfo
    const ptGetStRes = await pt_get_st(uin, pt_local_token)
    const { data, cookie } = ptGetStRes

    const jsonData = extractJson(data)
    const { clientkey } = cookie

    const jumpRes = await jump(uin, jsonData.keyindex, clientkey)
    return jumpRes
  }

  async getQrcodeImg() {
    const pt_login_sig = await xlogin()
    const qrcodeData = await ptqrshow()
    const qrsig = qrcodeData.headers['set-cookie']
      ?.find((cookie) => cookie.startsWith('qrsig'))
      ?.split(';')[0]
      .split('=')[1]

    const img = Buffer.from(qrcodeData.data).toString('base64')

    return {
      pt_login_sig,
      qrsig,
      img: 'data:image/png;base64,' + img
    }
  }

  async listenScanResult({ qrsig, pt_login_sig }) {
    return await ptqrlogin(qrsig, pt_login_sig)
  }

  async getLoginInfo({ url }) {
    try {
      const response = await request.get(url, { withCredentials: true, maxRedirects: 0 })
      const setCookieHeader = response.headers['set-cookie']
      if (!setCookieHeader) throw new Error('No Set-Cookie header found')

      const cookies = parseSetCookie(setCookieHeader)
      const p_skey = cookies['p_skey']
      const uin = cookies['uin']

      if (!p_skey || !uin) throw new Error('Required cookies not found')

      return { p_skey, uin, cookies }
    } catch (error) {
      console.warn('[登录] 获取登录信息失败', error?.code)
      throw error
    }
  }
}
