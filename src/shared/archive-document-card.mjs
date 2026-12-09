import { escapeArchiveHtml as safe } from './feed-archive-text.mjs'
import { renderArchiveBlocks } from './archive-document.mjs'
import { renderArchiveSocial } from './feed-archive-social.mjs'

export function renderArchiveDocumentCard({ record, index, rich, avatar, photoLink, videoPlayer }) {
  const imageCount = record.media.filter((item) => !item.video).length
  const attributes = `id="feed-${index}" data-section="${safe(record.section || '')}" data-say="false" data-photos="${imageCount > 0}" data-video="${record.media.some((item) => item.video)}"`
  const media = (position) => {
    const item = record.media[position]
    if (!item) return ''
    if (item.video) return videoPlayer(item, record)
    return item.file
      ? `<figure class="document-media">${photoLink(item, record, position)}</figure>`
      : '<p class="media-unavailable">图片暂未保存</p>'
  }
  const body = record.document?.blocks?.length
    ? renderArchiveBlocks(record.document.blocks, { rich, media })
    : rich(record.richContent || record.content)
  const social = renderArchiveSocial({ record, rich, avatar, photoLink })
  if (record.kind === 'blog') {
    const title = record.document?.title || record.linkCard?.title || '未命名日志'
    return `<details class="feed-card blog-entry" ${attributes}><summary><span class="blog-list-title">${rich(title)}</span><span class="blog-list-category">${rich(record.document?.category || '')}</span><time class="blog-list-date">${safe(record.time)}</time></summary><h2 class="blog-document-title">${rich(title)}</h2><p class="blog-document-meta">${rich(record.author)} · ${safe(record.time)}${record.viewCount ? ` · 阅读 ${record.viewCount}` : ''}${record.cmtCount ? ` · 评论 ${record.cmtCount}` : ''}</p>${record.document?.complete ? '' : '<p class="document-unavailable">正文未读取完整，已保留可读取的正文或摘要。</p>'}<div class="archive-document${record.document?.blocks?.length ? '' : ' document-plain-text'}">${body}</div>${social}</details>`
  }
  if (record.kind === 'messageBoard')
    return `<article class="feed-card archive-board-card" ${attributes}><header class="feed-header">${avatar(record.avatar, record.author)}<div class="feed-author"><strong>${rich(record.author)}</strong></div>${record.floor ? `<span class="board-floor">第 ${record.floor} 楼</span>` : ''}</header><div class="archive-document">${record.document?.unavailableReason ? `<p class="document-unavailable">${safe(record.document.unavailableReason)}</p>` : body}</div><footer class="feed-meta"><time>${safe(record.time)}</time>${record.privateMessage ? '<span class="board-private">仅彼此可见</span>' : ''}</footer>${record.signature ? `<p class="board-signature">${rich(record.signature)}</p>` : ''}${social}</article>`
  return null
}
