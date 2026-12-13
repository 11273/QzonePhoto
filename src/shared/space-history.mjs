import { readQzoneResponseCode } from './qzone-read-response.js'

const seconds = (value) => {
  const n = Number(value)
  return Number.isSafeInteger(n) && n >= 946684800 && n <= Date.now() / 1000 + 86400 ? n : 0
}

const coverTypes = [27, 1, 49, 14, 13, 19, 6, 18]
function dressRecord(record, index) {
  const parts = String(record?.itemlist || '')
    .split('|')
    .flatMap((part) => {
      const [type, id] = part.split('_').map(Number)
      if (!Number.isSafeInteger(id) || id <= 1 || !Number.isSafeInteger(type) || type < 1) return []
      return [{ id, type }]
    })
  const ids = [
    ...new Set(
      coverTypes.flatMap((type) =>
        parts.filter((part) => part.type === type).map((part) => part.id)
      )
    )
  ]
  const time = seconds(record?.time)
  const pictures = ids.map(
    (id) => 'https://i.gtimg.cn/qzone/space_item/pre/' + (id % 16) + '/' + id + '_1.gif'
  )
  return { id: 'dress-' + time + '-' + index, time, count: parts.length, pictures }
}

export function normalizeSpaceHistory(kind, body) {
  const code = readQzoneResponseCode(body)
  if (code) return { code, message: 'QQ 空间暂未提供这项记录' }
  if (kind === 'apps' && Array.isArray(body.applist)) {
    const seen = new Set()
    const items = body.applist
      .flatMap((app) => {
        const id = String(app?.appid || '')
        const name = typeof app?.app_alias === 'string' ? app.app_alias.trim() : ''
        if (!name || !/^\d+$/.test(id) || seen.has(id)) return []
        seen.add(id)
        return [{ id, name, time: seconds(app.install_time), last: seconds(app.lastplay_time) }]
      })
      .sort((a, b) => (b.last || b.time) - (a.last || a.time))
    return { code: 0, items }
  }
  if (kind === 'dress' && Array.isArray(body.data?.history)) {
    const items = body.data.history
      .filter(Boolean)
      .map(dressRecord)
      .filter((r) => r.time || r.count)
      .sort((a, b) => b.time - a.time)
    return { code: 0, items }
  }
  if (
    kind === 'friendship' &&
    body.data &&
    typeof body.data === 'object' &&
    'addFriendTime' in body.data
  ) {
    const time = seconds(body.data.addFriendTime)
    const now = seconds(body.data.systemTime)
    const today = now || Date.now() / 1000
    if (!time || today < time) return { code: 0, items: [] }
    const day = (t) => Math.floor((t + 8 * 3600) / 86400)
    return { code: 0, items: [{ time, days: day(today) - day(time) + 1 }] }
  }
  return { code: -1, message: '空间记录不完整，请稍后重试' }
}

export function albumFaceCounts(body, albumId) {
  const code = readQzoneResponseCode(body)
  if (code || !Array.isArray(body?.data?.photos))
    return { code: code || -1, message: '暂时无法读取照片详情' }
  const items = []
  for (const photo of body.data.photos) {
    if (!photo?.picKey || String(photo.albumId || photo.topicId) !== albumId) continue
    const faces = Array.isArray(photo.faceList)
      ? photo.faceList.filter((f) => f && typeof f === 'object')
      : []
    const boxes = faces.flatMap((f) => {
      const [x, y, w, h] = [f.x, f.y, f.w, f.h].map(Number)
      if (
        ![x, y, w, h].every(Number.isFinite) ||
        x < 0 ||
        y < 0 ||
        w <= 0 ||
        h <= 0 ||
        x + w > 10000 ||
        y + h > 10000
      )
        return []
      return [{ left: x / 100, top: y / 100, width: w / 100, height: h / 100 }]
    })
    items.push({ key: String(photo.picKey), count: faces.length, ...(boxes.length && { boxes }) })
  }
  return { code: 0, items }
}

export function recoveryPeriods(data) {
  const invalid = { code: -1, message: '未能读取好友记录，请稍后重试' }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return invalid
  const list = data.delFriendList
  if (list == null && ('isVip' in data || 'isSvip' in data)) return { code: 0, items: [] }
  if (!list || typeof list !== 'object') return invalid
  const items = []
  for (const days of [3, 7, 14, 28, 91, 182, 364]) {
    if (days === 364 && !Number(data.isSvip)) continue
    if (days === 182 && !(Number(data.isVip) || Number(data.isSvip))) continue
    if (!list[days]) continue
    const rows = list[days].vecUin
    if (!Array.isArray(rows)) return invalid
    const uins = [...new Set(rows.map((n) => String(n)).filter((n) => /^[1-9]\d{4,11}$/.test(n)))]
    if (rows.length && !uins.length) return invalid
    items.push({ days, uins })
  }
  return { code: 0, items }
}
