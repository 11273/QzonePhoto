import { escapeArchiveHtml as safe } from './feed-archive-text.mjs'
const tags = new Set(
  'p div span br strong b em i u s del h1 h2 h3 h4 h5 h6 blockquote ul ol li pre code table thead tbody tfoot tr td th hr'.split(
    ' '
  )
)
const hex = (value) =>
  /^[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toLowerCase() : ''
const referenceUrl = (value) => {
  try {
    const url = new URL(String(value || ''))
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return ''
    for (const key of [...url.searchParams.keys()])
      if (/^(?:g_tk|.*skey|qzone_token|pt4_token)$/i.test(key)) url.searchParams.delete(key)
    return url.href
  } catch {
    return ''
  }
}
export function normalizeArchiveBlocks(items, addEmoji, depth = 0) {
  if (depth > 80 || !Array.isArray(items)) return []
  return items.slice(0, 100000).flatMap((item) => {
    if (item?.type === 'text') {
      const text = String(item.text || '')
      addEmoji(text)
      return [{ type: 'text', text }]
    }
    if (item?.type === 'media')
      return [{ type: 'media', index: Math.max(0, Math.floor(Number(item.index) || 0)) }]
    if (item?.type !== 'element' || !tags.has(item.tag)) return []
    const source = item.format || {}
    return [
      {
        type: 'element',
        tag: item.tag,
        reference: referenceUrl(item.reference),
        children: normalizeArchiveBlocks(item.children, addEmoji, depth + 1),
        format: {
          align: ['left', 'center', 'right', 'justify'].includes(source.align) ? source.align : '',
          color: hex(source.color),
          background: hex(source.background),
          size:
            Number.isInteger(source.size) && source.size >= 10 && source.size <= 40
              ? source.size
              : 0,
          bold: source.bold === true,
          italic: source.italic === true,
          underline: source.underline === true
        }
      }
    ]
  })
}
export function renderArchiveBlocks(items, { rich, media }) {
  return (items || [])
    .map((item) => {
      if (item.type === 'text') return rich(item.text)
      if (item.type === 'media') return media(item.index)
      if (!tags.has(item.tag)) return ''
      const format = item.format || {}
      const classes = [
        format.align && `doc-align-${format.align}`,
        hex(format.color) && `doc-color-${hex(format.color)}`,
        hex(format.background) && `doc-bg-${hex(format.background)}`,
        format.size && `doc-size-${format.size}`,
        format.bold && 'doc-bold',
        format.italic && 'doc-italic',
        format.underline && 'doc-underline'
      ]
        .filter(Boolean)
        .join(' ')
      const reference = referenceUrl(item.reference)
      return `<${item.tag}${classes ? ` class="${safe(classes)}"` : ''}${reference ? ` title="原链接：${safe(reference)}"` : ''}>${['br', 'hr'].includes(item.tag) ? '' : renderArchiveBlocks(item.children, { rich, media }) + `</${item.tag}>`}`
    })
    .join('')
}
export function archiveDocumentStyles(records) {
  const colors = new Set(),
    backgrounds = new Set()
  const visit = (blocks = []) =>
    blocks.forEach((item) => {
      if (hex(item.format?.color)) colors.add(hex(item.format.color))
      if (hex(item.format?.background)) backgrounds.add(hex(item.format.background))
      visit(item.children)
    })
  records.forEach((record) => visit(record.document?.blocks))
  return (
    [...colors].map((value) => `.doc-color-${value}{color:#${value}}`).join('') +
    [...backgrounds].map((value) => `.doc-bg-${value}{background-color:#${value}}`).join('') +
    Array.from({ length: 31 }, (_, i) => `.doc-size-${i + 10}{font-size:${i + 10}px}`).join('')
  )
}
export const archiveDocumentStyle = `
.archive-document{line-height:1.95;overflow-wrap:anywhere;white-space:pre-wrap}.archive-document p{margin:0 0 1em}.archive-document div{margin:0}.blog-entry .archive-document{white-space:normal}.blog-entry .document-plain-text{white-space:pre-wrap}.archive-document table{display:block;max-width:100%;overflow-x:auto;border-collapse:collapse}.archive-document td,.archive-document th{border:1px solid #ddd;padding:6px;overflow-wrap:anywhere}.archive-document pre{white-space:pre-wrap}.archive-document .document-media{max-width:100%;margin:12px 0}.archive-document .feed-photo{display:inline-block;aspect-ratio:auto;width:fit-content;max-width:100%;background:none}.archive-document .feed-photo img{width:auto;height:auto}.archive-document .document-media img{display:inline-block;max-width:100%;height:auto;max-height:1000px}.doc-align-center{text-align:center}.doc-align-right{text-align:right}.doc-align-left{text-align:left}.doc-align-justify{text-align:justify}.doc-bold{font-weight:700}.doc-italic{font-style:italic}.doc-underline{text-decoration:underline}.blog-entry>summary{display:flex;gap:12px;align-items:center;justify-content:space-between;list-style:none;cursor:pointer;color:#397caa}.blog-entry>summary::-webkit-details-marker{display:none}.blog-entry .blog-list-title{font-size:15px;font-weight:500;flex:1;min-width:0;overflow-wrap:anywhere}.blog-entry .blog-list-date{color:#999;font-size:11px;flex-shrink:0}.blog-entry .blog-list-category{font-size:11px;color:#9c9c9c}.blog-entry[open]>summary{padding-bottom:16px;border-bottom:1px solid #eee;margin-bottom:20px}.blog-entry .blog-document-title{text-align:center;font-size:23px;font-weight:500;color:#3e4f5c;margin:22px 0 12px}.blog-entry .blog-document-meta{text-align:center;color:#999;font-size:11px;margin:0 0 28px}.archive-board-card .board-floor{margin-left:auto;font-size:12px;color:#999}.board-private{color:#a08b62;font-size:11px}.archive-board-card .archive-document{margin-left:56px}.document-unavailable{font-size:12px;color:#9a7848;background:#fff9ed;padding:12px;border:1px solid #efe2c5}.section-empty{background:white;border:1px solid #dedede;padding:45px 20px;text-align:center;color:#909ba5}.section-tabs{overflow-x:auto}.section-tabs .space-nav-inner{padding-left:0;justify-content:center;width:max-content;min-width:min(1040px,100%);max-width:none}.section-tabs button{padding:0 18px;white-space:nowrap}.archive-section-status{font-size:11px;color:#8a969f;padding:8px 2px}.archive-section-status p{margin:3px 0}.profile-field strong{font-weight:400;color:#777}.archive-media-filters{display:flex;gap:12px;flex-wrap:wrap;padding:9px 1px;font-size:11px;color:#8a969f}.archive-media-filters button{border:0;background:none;color:inherit;font-size:inherit;padding:2px 0}.archive-media-filters button.is-active{color:#267aac}.profile-field{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;margin:8px 0;color:#888}.profile-field .qq-emoji{width:18px!important;height:18px!important;vertical-align:-4px}
@media(max-width:680px){.blog-entry>summary{flex-wrap:wrap}.blog-entry .blog-list-title{flex-basis:100%}.archive-board-card .archive-document{margin-left:0}.section-tabs .space-nav-inner{justify-content:flex-start}.section-tabs button{width:auto;min-width:76px}.blog-entry .blog-document-title{font-size:20px}}
`
