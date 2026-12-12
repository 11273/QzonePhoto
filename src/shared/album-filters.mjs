export function photoTimestamp(photo, shot = false) {
  const values = shot
    ? [photo.rawshoottime, photo.shoottime, photo.shootTime]
    : [photo.uploadtime, photo.uploadTime, photo.modifytime]
  for (const value of values) {
    if (!value || !['number', 'string'].includes(typeof value)) continue
    const num = Number(value)
    const time = Number.isFinite(num)
      ? num < 1e12
        ? num * 1000
        : num
      : Date.parse(value.replace(/^(\d{4}):(\d{2}):(\d{2}) /, '$1-$2-$3T'))
    if (time > 0 && time < 8640000000000000) return time
  }
  return 0
}

export function photoDay(time) {
  if (!time) return ''
  const d = new Date(time)
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')
  ].join('-')
}

export function uploadBatch(post) {
  const photos = post.photos || []
  const id = photos[0]?.batchId
  return id && id !== '0' && photos.every((p) => p.batchId === id) ? id : ''
}

export function matchesPhoto(photo, { owner, batch, date, shot }) {
  if (owner && photo.owner !== owner) return false
  if (batch && photo.batchId !== batch) return false
  if (!date) return true
  const day = photoDay(photoTimestamp(photo, shot))
  return date === 'unknown' ? !day : day.startsWith(date)
}
