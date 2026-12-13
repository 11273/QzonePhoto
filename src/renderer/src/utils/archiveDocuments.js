import { inertFragment } from './inertFragment.js'
import { normalizeShuoshuoComments } from './feedShuoshuoComments.js'

const escape = (value) =>
  String(value || '').replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  )
const tags = new Set(
  'p div span font br strong b em i u s del h1 h2 h3 h4 h5 h6 blockquote ul ol li pre code table thead tbody tfoot tr td th hr a'.split(
    ' '
  )
)
const colors = {
  black: '000000',
  white: 'ffffff',
  red: 'ff0000',
  blue: '0000ff',
  green: '008000',
  gray: '808080',
  grey: '808080',
  yellow: 'ffff00',
  purple: '800080',
  orange: 'ffa500',
  pink: 'ffc0cb'
}
const color = (value) => {
  const text = String(value || '')
    .toLowerCase()
    .trim()
  if (/^#[0-9a-f]{6}$/.test(text)) return text.slice(1)
  if (/^#[0-9a-f]{3}$/.test(text)) return [...text.slice(1)].map((part) => part + part).join('')
  const rgb = text.match(/^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/)
  return rgb
    ? rgb
        .slice(1)
        .map((part) => Math.min(255, Number(part)).toString(16).padStart(2, '0'))
        .join('')
    : colors[text] || ''
}
const webUrl = (value) => {
  try {
    const url = new URL(String(value || '').replace(/&amp;/g, '&'), 'https://user.qzone.qq.com')
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return ''
    for (const key of [...url.searchParams.keys()])
      if (/^(?:g_tk|.*skey|qzone_token|pt4_token)$/i.test(key)) url.searchParams.delete(key)
    return url.href
  } catch {
    return ''
  }
}

// UBB is translated to inert markup first, then goes through the same small document allowlist.
export const messageArchiveMarkup = (value) =>
  String(value || '')
    .replace(
      /\[img(?:,(\d{1,5}),(\d{1,5}))?\]([\s\S]*?)\[\/img\]/gi,
      (_all, width, height, url) =>
        `<img src="${escape(url)}"${width ? ` width="${width}" height="${height}"` : ''}>`
    )
    .replace(/\[(center|left|right)\]/gi, (_all, align) => `<div align="${align.toLowerCase()}">`)
    .replace(/\[\/(?:center|left|right)\]/gi, '</div>')
    .replace(/\[(\/?)(b|i|u|s)\]/gi, '<$1$2>')
    .replace(
      /\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi,
      (_all, url, label) => `<a href="${escape(url)}">${escape(label)}</a>`
    )

export function parseArchiveDocument(html, { fragment = false } = {}) {
  const content = inertFragment(html)
  const root = fragment
    ? content
    : [
        '#blogDetailDiv',
        '[id^="blogDetailDiv_"]',
        '.blog_details',
        '[class*="blog_details_"]',
        '#blogContent',
        '#veryContent'
      ]
        .map((selector) => content.querySelector(selector))
        .find(Boolean)
  if (!root) throw new Error('没有读取到日志正文，已保留可见摘要')
  const media = []
  let unsupported = 0
  let visited = 0
  const walk = (node, depth = 0, parentTextHidden = false) => {
    if (++visited > 100000 || depth > 80) throw new Error('正文结构过大，已保留可见摘要')
    if (node.nodeType === 3)
      return parentTextHidden ? [] : [{ type: 'text', text: node.nodeValue || '' }]
    if (node.nodeType !== 1) return []
    const tag = node.tagName.toLowerCase()
    if (
      node.hasAttribute('hidden') ||
      node.style.display === 'none' ||
      ['hidden', 'collapse'].includes(node.style.visibility)
    )
      return []
    if (['script', 'style', 'link', 'meta', 'noscript', 'form', 'input', 'button'].includes(tag))
      return []
    if (['iframe', 'object', 'embed', 'audio'].includes(tag)) {
      unsupported++
      return []
    }
    if (tag === 'img' || tag === 'video') {
      const src = webUrl(
        (tag === 'img' && (node.getAttribute('orgSrc') || node.getAttribute('data-src'))) ||
          node.getAttribute('src') ||
          node.querySelector('source')?.getAttribute('src')
      )
      if (!src) {
        unsupported++
        return []
      }
      const emoji = tag === 'img' && src.match(/\/(e\d{1,8})\.(?:gif|png)(?:[?#]|$)/i)
      if (emoji) return [{ type: 'text', text: `[em]${emoji[1]}[/em]` }]
      const index = media.length
      media.push({
        type: tag === 'video' ? 'video' : 'image',
        origin: tag === 'img' ? src : '',
        raw: tag === 'video' ? src : '',
        cover: tag === 'video' ? webUrl(node.getAttribute('poster')) : '',
        width: Number(node.getAttribute('width')) || 0,
        height: Number(node.getAttribute('height')) || 0
      })
      return [{ type: 'media', index }]
    }
    const fontSize = parseFloat(node.style.fontSize)
    const textHidden = Number.isFinite(fontSize) ? fontSize === 0 : parentTextHidden
    const children = [...node.childNodes].flatMap((child) => walk(child, depth + 1, textHidden))
    if (!tags.has(tag)) return children
    const format = {
      align: node.style.textAlign || node.getAttribute('align') || '',
      color: color(node.style.color || node.getAttribute('color')),
      background: color(node.style.backgroundColor),
      size:
        Math.min(
          40,
          Math.max(
            10,
            parseFloat(node.style.fontSize) ||
              [0, 10, 12, 14, 16, 18, 24, 32][Number(node.getAttribute('size'))] ||
              0
          )
        ) || 0,
      bold: /bold|[6-9]00/.test(node.style.fontWeight),
      italic: node.style.fontStyle === 'italic',
      underline: /underline/.test(node.style.textDecoration)
    }
    if (fontSize === 0 || (!node.style.fontSize && !node.getAttribute('size'))) format.size = 0
    return [
      {
        type: 'element',
        tag: tag === 'a' || tag === 'font' ? 'span' : tag,
        children,
        format,
        ...(tag === 'a' ? { reference: webUrl(node.getAttribute('href')) } : {})
      }
    ]
  }
  const blocks = fragment ? [...root.childNodes].flatMap((node) => walk(node)) : walk(root)
  const textOf = (items) =>
    items
      .map((item) =>
        item.type === 'text'
          ? item.text
          : item.type === 'media'
            ? ''
            : textOf(item.children || []) +
              (/^(?:p|div|br|li|tr|h[1-6]|blockquote|pre)$/.test(item.tag) ? '\n' : '')
      )
      .join('')
  return { blocks, media, text: textOf(blocks).trim(), complete: unsupported === 0, unsupported }
}

// Blog comments can contain HTML, UBB pictures and a replyList instead of the say API's replies.
export function normalizeArchiveBlogComments(items, formatTime, { includeMedia = true } = {}) {
  let complete = true
  let visited = 0
  const prepare = (item, depth = 0) => {
    if (++visited > 100000 || depth > 30) {
      complete = false
      return null
    }
    if (!item || typeof item !== 'object') return null
    const body = parseArchiveDocument(
      messageArchiveMarkup(item.content || item.htmlContent || item.text || ''),
      { fragment: true }
    )
    complete &&= body.complete || !includeMedia
    const result = {
      ...item,
      content: body.text,
      postTime:
        item.postTime || item.create_time || item.created_time || item.createTime || item.time,
      media: includeMedia ? [...(Array.isArray(item.media) ? item.media : []), ...body.media] : []
    }
    const replies = [
      'replyList',
      'replies',
      'replylist',
      'reply_list',
      'list_3',
      'children',
      'subcomments',
      'sub_comment',
      'commentlist'
    ].flatMap((key) => {
      const value = result[key]
      delete result[key]
      return Array.isArray(value)
        ? value
        : value && typeof value === 'object'
          ? Object.values(value)
          : []
    })
    result.replies = replies.map((reply) => prepare(reply, depth + 1)).filter(Boolean)
    return result
  }
  return {
    comments: normalizeShuoshuoComments(
      (items || []).map((item) => prepare(item)).filter(Boolean),
      formatTime
    ),
    complete
  }
}

export const archiveProfileFields = (card = {}) =>
  [
    ['昵称', card.nickname || card.nick],
    ['空间名', card.spacename || card.spaceName],
    ['签名', card.signature || card.sign || card.desc || card.mood],
    ['所在地', card.from || [card.country, card.province, card.city].filter(Boolean).join(' ')],
    ['故乡', [card.hcountry_name, card.hprovince_name, card.hcity_name].filter(Boolean).join(' ')],
    [
      '星座',
      card.constellation ||
        [
          '',
          '水瓶座',
          '双鱼座',
          '白羊座',
          '金牛座',
          '双子座',
          '巨蟹座',
          '狮子座',
          '处女座',
          '天秤座',
          '天蝎座',
          '射手座',
          '摩羯座'
        ][Number(card.astro)]
    ],
    ['个人说明', card.personal || card.description]
  ]
    .filter(([, value]) => typeof value === 'string' && value.trim())
    .map(([label, value]) => ({ label, value: value.trim() }))
