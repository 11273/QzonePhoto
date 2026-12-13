import request from '@main/api/utils/request'
import { getGTK } from '@main/api/utils/helpers'
import { cgi_floatview_photo_list_v2 } from './photo'
import { groupCredentials } from '@main/services/qzone/group-login'
import { albumFaceCounts, normalizeSpaceHistory, recoveryPeriods } from '@shared/space-history.mjs'

export async function readSpaceHistory({ kind, targetUin, albumId, picKey }, { uin, p_skey }) {
  const self = String(uin || '').replace(/^o/, '')
  if (!/^\d{5,12}$/.test(self) || !p_skey) throw new Error('请先登录 QQ 空间')
  if (kind === 'recovery') {
    const login = { code: -41001, message: '请使用当前账号验证好友恢复记录' }
    const auth = await groupCredentials(uin, {}, 'recovery')
    if (!auth) return login
    const gtk = getGTK(auth.pKey)
    try {
      const { data } = await request.get('https://huifu.qq.com/proxy/cgi-bin/srfentry.fcgi', {
        params: {
          bkn: getGTK(auth.skey),
          daid: 768,
          ts: Date.now(),
          g_tk: gtk,
          ps_tk: gtk,
          data: JSON.stringify({
            11053: { iAppId: 768, iKeyType: 27, sClientIp: '', sSessionKey: auth.pKey, sUin: self }
          })
        },
        maxRedirects: 0,
        telemetry: false,
        headers: { Cookie: auth.cookie, Referer: 'https://huifu.qq.com/recovery/index.html' }
      })
      if (Number(data?.ecode) === -500) return login
      if (data?.ecode === 0 && data['11053']?.ret === 0) return recoveryPeriods(data['11053'].data)
    } catch {
      return { code: -1, message: '好友恢复记录请求失败，请检查网络后重试' }
    }
    return { code: -1, message: '暂时无法查询好友恢复记录' }
  }
  if (kind === 'faces') {
    if (
      ![albumId, picKey].every((id) => typeof id === 'string' && id.length > 0 && id.length <= 256)
    )
      throw new Error('请选择有效的相册和照片')
    const body = await cgi_floatview_photo_list_v2(uin, p_skey, self, albumId, picKey, 1, 1, 19)
    return albumFaceCounts(body, albumId)
  }
  let url, params
  if (kind === 'apps') {
    url = 'https://apphub.qzone.qq.com/cgi-bin/apphub/userapp_getapplist'
    params = { uin: self }
  } else if (kind === 'dress') {
    url = 'https://h5.qzone.qq.com/proxy/domain/mall.qzone.qq.com/fcg-bin/v8/fcg_my_decoration'
    params = { uin: self, items: 0 }
  } else if (
    kind === 'friendship' &&
    /^[1-9]\d{4,11}$/.test(String(targetUin)) &&
    String(targetUin) !== self
  ) {
    url = 'https://user.qzone.qq.com/proxy/domain/r.qzone.qq.com/cgi-bin/friendship/cgi_friendship'
    params = { activeuin: self, passiveuin: String(targetUin), situation: 1, isCalendar: 1 }
  } else throw new Error('请选择有效的空间记录')
  const { data } = await request.get(url, {
    params: { ...params, g_tk: getGTK(p_skey) },
    telemetry: false,
    maxRedirects: 0,
    headers: {
      Cookie: `uin=${uin};p_uin=${uin};p_skey=${p_skey}`,
      Referer: `https://user.qzone.qq.com/${self}`
    }
  })
  return normalizeSpaceHistory(kind, data)
}
