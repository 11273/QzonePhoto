export const groupFileLoginRequired = {
  code: -41001,
  message: '请用当前账号扫码验证，完成后将自动重试。'
}

// 腾讯群文件列表支持按整个目录排序，页码和排序方式共同标识一页。
export const groupFileSorts = [
  { value: 'default', label: '默认排序', params: { filter_code: 0 } },
  { value: 'recent', label: '最近更新', params: { sort_by: 1, sort_order: 2 } },
  { value: 'name', label: '文件名称', params: { sort_by: 4, sort_order: 1 } },
  { value: 'size', label: '大小优先', params: { sort_by: 5, sort_order: 2 } },
  { value: 'popular', label: '下载最多', params: { sort_by: 6, sort_order: 2 } }
]

export function groupFileType(file) {
  if (file.folder) return '文件夹'
  if (/\.(png|jpe?g|gif|webp|heic|bmp|avif|tiff?)$/i.test(file.name)) return '图片'
  if (/\.(docx?|xlsx?|pptx?|pdf|txt|md|csv|rtf|wps|odt|json|log)$/i.test(file.name)) return '文档'
  if (/\.(mp[34]|m4[av]|mov|avi|mkv|flac|wav|ogg|webm|wma|wmv|flv|aac)$/i.test(file.name))
    return '影音'
  if (/\.(zip|rar|7z|tar|gz|bz2|xz)$/i.test(file.name)) return '压缩包'
  return '其他'
}

export async function walkGroupFiles({ read, active, onPage }) {
  const pending = [{ id: '/', path: '全部文件' }]
  const visited = new Set(['/'])
  for (const folder of pending) {
    let start = 0
    const seen = new Set()
    while (active()) {
      const page = await read(folder.id, start)
      if (!active()) return
      if (!Array.isArray(page?.items)) throw new Error('目录未读完，请重试')
      const files = []
      let fresh = 0
      for (const item of page.items) {
        if (!item.id || seen.has(item.id)) continue
        seen.add(item.id)
        fresh++
        if (!item.folder) files.push({ ...item, path: folder.path })
        else if (!visited.has(item.id)) {
          visited.add(item.id)
          pending.push({ id: item.id, path: folder.path + ' / ' + item.name })
        }
      }
      onPage(files)
      if (!page.hasMore) break
      if (!fresh || !Number.isSafeInteger(page.next) || page.next <= start)
        throw new Error('目录未读完，请重新搜索')
      start = page.next
    }
    if (!active()) return
  }
}
