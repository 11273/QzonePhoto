export async function collectAlbumFaces({ photos, albumId, read, active, progress, source }) {
  const seen = new Set()
  const result = []
  let checked = 0
  let total = 0
  let page = source?.first() ?? { photos }
  let start = 0
  const notify = () => progress({ checked, total, items: result.slice(), more: !!page.hasMore })
  const pause = () => new Promise((resolve) => setTimeout(resolve, 280))
  while (active()) {
    const pending = new Map()
    for (const p of page.photos) {
      if (Number(p.is_video) === 1 || !p.lloc || !(p.url || p.raw || p.pre) || seen.has(p.lloc))
        continue
      seen.add(p.lloc)
      pending.set(p.lloc, p)
    }
    total += pending.size
    notify()
    while (pending.size && active()) {
      const key = pending.keys().next().value
      const response = await read({ kind: 'faces', albumId, picKey: key })
      if (!active()) return
      if (response?.code !== 0 || !Array.isArray(response.items))
        throw new Error('照片详情暂不可用')
      for (const item of response.items) {
        const p = pending.get(item.key)
        if (!p) continue
        pending.delete(item.key)
        checked++
        if (item.count > 0)
          result.push({
            id: item.key,
            name: p.name,
            photo: p,
            count: item.count,
            boxes: item.boxes || [],
            time: p.uploadtime || p.modifytime,
            url: p.url || p.raw || p.pre,
            pre: p.pre || p.url || p.raw
          })
      }
      pending.delete(key)
      notify()
      if (pending.size || page.hasMore) await pause()
    }
    if (!active() || !page.hasMore) return
    if (!Number.isSafeInteger(page.nextPageStart) || page.nextPageStart <= start)
      throw new Error('照片分页中断')
    start = page.nextPageStart
    const next = await source.read(albumId, start)
    if (!active()) return
    if (
      !next?.success ||
      !Array.isArray(next.photos) ||
      (next.hasMore && !next.photos.length && !next.skippedCount)
    )
      throw new Error('照片列表读取中断')
    page = next
  }
}
