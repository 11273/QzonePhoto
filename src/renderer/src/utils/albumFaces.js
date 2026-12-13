export async function collectAlbumFaces({ photos, albumId, read, active, progress }) {
  const pending = new Map()
  for (const p of photos) {
    if (Number(p.is_video) !== 1 && p.lloc && (p.url || p.raw || p.pre)) pending.set(p.lloc, p)
  }
  const total = pending.size
  const result = []
  let checked = 0
  const notify = () => progress({ checked, total, items: result.slice() })
  notify()
  // 详情按相册顺序返回相邻照片。只统计打开时已加载的照片，筛选后的列表可能不连续。
  while (pending.size && active()) {
    const key = pending.keys().next().value
    const response = await read({ kind: 'faces', albumId, picKey: key })
    if (!active()) return
    if (response?.code !== 0 || !Array.isArray(response.items)) throw new Error('照片详情暂不可用')
    for (const item of response.items) {
      const p = pending.get(item.key)
      if (!p) continue
      pending.delete(item.key)
      checked++
      if (item.count > 0)
        result.push({
          id: item.key,
          name: p.name,
          count: item.count,
          time: p.uploadtime || p.modifytime,
          url: p.url || p.raw || p.pre,
          pre: p.pre || p.url || p.raw
        })
    }
    pending.delete(key)
    notify()
    if (pending.size) await new Promise((resolve) => setTimeout(resolve, 280))
  }
}
