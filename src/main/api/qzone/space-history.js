import request from '@main/api/utils/request'
import { getGTK } from '@main/api/utils/helpers'
import { cgi_floatview_photo_list_v2 } from './photo'
import { albumFaceCounts, normalizeSpaceHistory } from '@shared/space-history.mjs'

export async function readSpaceHistory({ kind, targetUin, albumId, picKey }, { uin, p_skey }) {
  const self = String(uin || '').replace(/^o/, '')
  if (!/^\d{5,12}$/.test(self) || !p_skey) throw new Error('请先登录 QQ 空间')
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
