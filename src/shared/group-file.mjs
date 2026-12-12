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
