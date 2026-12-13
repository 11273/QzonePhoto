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
    if (!time || !now || now < time) return { code: 0, items: [] }
    return { code: 0, items: [{ time, days: Math.ceil(now / 86400) - Math.floor(time / 86400) }] }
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
    const count = Array.isArray(photo.faceList)
      ? photo.faceList.filter((f) => f && typeof f === 'object').length
      : 0
    items.push({ key: String(photo.picKey), count })
  }
  return { code: 0, items }
}
