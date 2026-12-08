export const escapeArchiveHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  )

export const archiveEmojiCodes = (value) =>
  [...String(value ?? '').matchAll(/\[em\](e\d{1,8})\[\/em\]/gi)].map((match) =>
    match[1].toLowerCase()
  )

export const archivePlainText = (value) =>
  String(value ?? '').replace(/@\{uin:([\w-]+)((?:,[^}]*)?)\}/g, (_, uin, attrs) => {
    const nick = attrs.match(/(?:^|,)nick:([\s\S]*?)(?=,who:|$)/)?.[1]?.trim()
    return `@${nick || uin}`
  })

// Only these two QQ text tokens become markup. Returned HTML never contains remote URLs or raw HTML.
export function renderArchiveText(value, emojiFiles = {}) {
  const emoji = (code) => {
    const file = emojiFiles[code.toLowerCase()]
    return /^images\/image-\d{6}\.(?:gif|png|webp|jpg|avif)$/.test(file || '')
      ? `<img class="qq-emoji" src="${file}" alt="[表情]" title="QQ 表情 ${code}" loading="lazy" decoding="async">`
      : `<span class="emoji-unavailable" role="img" aria-label="表情暂未保存" title="QQ 表情 ${code} 暂未保存">［表情］</span>`
  }
  const inlineEmoji = (text) => {
    let cursor = 0
    let html = ''
    for (const match of String(text).matchAll(/\[em\](e\d{1,8})\[\/em\]/gi)) {
      html += escapeArchiveHtml(text.slice(cursor, match.index)) + emoji(match[1])
      cursor = match.index + match[0].length
    }
    return html + escapeArchiveHtml(text.slice(cursor))
  }
  const source = String(value ?? '')
  let cursor = 0
  let html = ''
  for (const match of source.matchAll(/@\{uin:([\w-]+)((?:,[^}]*)?)\}/g)) {
    const nick = match[2].match(/(?:^|,)nick:([\s\S]*?)(?=,who:|$)/)?.[1]?.trim() || match[1]
    html += inlineEmoji(source.slice(cursor, match.index))
    html += `<span class="qq-mention">@${inlineEmoji(nick)}</span>`
    cursor = match.index + match[0].length
  }
  return html + inlineEmoji(source.slice(cursor))
}
