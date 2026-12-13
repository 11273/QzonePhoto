// 只生成文本。页面用插值，离线 HTML 在输出时再按上下文转义。
const entities = new Map(
  Object.entries({
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    ensp: ' ',
    emsp: ' ',
    hellip: '…',
    middot: '·',
    mdash: '—',
    ndash: '–',
    copy: '©',
    reg: '®',
    ldquo: '“',
    rdquo: '”',
    lsquo: '‘',
    rsquo: '’'
  })
)

export function qzoneText(value) {
  let text = String(value ?? '')
  for (let layer = 0; layer < 3 && text.includes('&'); layer++) {
    const decoded = text.replace(/&(#x[0-9a-f]{1,8}|#\d{1,10}|[a-z]{2,8});/gi, (raw, token) => {
      const key = token.toLowerCase()
      if (key[0] !== '#') return entities.get(key) ?? raw
      const n = key[1] === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1))
      if (n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff) || n === 0) return raw
      return String.fromCodePoint(n)
    })
    if (decoded === text) break
    text = decoded
  }
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/(?![\n\t])\p{Cc}/gu, '')
}

export const qzoneLabel = (value) =>
  qzoneText(value)
    .replace(/\[em\]e\d{1,8}\[\/em\]/gi, '[表情]')
    .replace(/\s+/g, ' ')
    .trim()
