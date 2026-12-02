const text = (value) =>
  String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
export const escapeArchiveHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  )

export const archiveImageUrl = (value) => {
  try {
    const url = new URL(String(value || '').replace(/^\/\//, 'https://'))
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port)
      return ''
    if (
      !['qq.com', 'qpic.cn', 'gtimg.cn', 'qlogo.cn'].some(
        (host) => url.hostname === host || url.hostname.endsWith(`.${host}`)
      )
    )
      return ''
    return url.href
  } catch {
    return ''
  }
}

const archiveTime = (value) => {
  const number = Number(value)
  const milliseconds = number > 1e12 ? number : number * 1000
  return Number.isFinite(milliseconds) &&
    milliseconds > 0 &&
    !Number.isNaN(new Date(milliseconds).getTime())
    ? milliseconds
    : 0
}

export const normalizeFeedArchive = (input = {}, now = new Date()) => {
  if (!Array.isArray(input.feeds) || !input.feeds.length) throw new Error('没有可归档的动态')
  if (input.feeds.length > 100000) throw new Error('动态数量过多，请分批归档')
  const assets = []
  const knownAssets = new Map()
  const feeds = []
  const knownFeeds = new Set()
  for (const [index, item] of input.feeds.entries()) {
    const id = text(item.tid || `feed-${index + 1}`)
    if (knownFeeds.has(id)) continue
    knownFeeds.add(id)
    const media = (Array.isArray(item.media) ? item.media : []).map((picture) => {
      const video = picture.type === 'video' || picture.is_video === true || picture.is_video === 1
      const sources = video
        ? [picture.thumb, picture.pre, picture.cover]
        : [
            picture.origin,
            picture.raw,
            picture.url,
            ...(Array.isArray(picture.urls) ? picture.urls : []),
            picture.thumb,
            picture.pre
          ]
      const urls = [...new Set(sources.map(archiveImageUrl).filter(Boolean))]
      const key = urls[0]
      if (!key) return { video, assetId: '', unavailable: true }
      let asset = knownAssets.get(key)
      if (!asset) {
        asset = { id: `image-${String(assets.length + 1).padStart(6, '0')}`, urls }
        assets.push(asset)
        knownAssets.set(key, asset)
      }
      return { video, assetId: asset.id }
    })
    feeds.push({
      id,
      author: text(item.name || item.author || item.uin || input.ownerName || '我的动态'),
      type: text(item.appType),
      publishedAt: archiveTime(item.abstime),
      timeText: text(item.feedstime || item.formattedTime),
      content: text(item.contentText).replace(
        /@\{uin:([^,}]+),nick:([^,}]+)(?:,[^}]*)?\}/g,
        (_, uin, nick) => `@${text(nick) || text(uin)}`
      ),
      media
    })
  }
  feeds.sort((left, right) => right.publishedAt - left.publishedAt)
  return {
    version: 1,
    title: text(input.title || '我的主页动态'),
    ownerName: text(input.ownerName),
    createdAt: now.toISOString(),
    complete: input.complete !== false,
    warnings: (Array.isArray(input.warnings) ? input.warnings : []).map(text).filter(Boolean),
    feeds,
    assets
  }
}

const formatDate = (value) =>
  new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(new Date(value))

export const buildFeedArchiveFiles = (snapshot, saved = {}, { finished = true } = {}) => {
  const assets = new Map(snapshot.assets.map((asset) => [asset.id, saved[asset.id] || {}]))
  const localAsset = (id) => {
    const file = assets.get(id)?.file
    return typeof file === 'string' &&
      /^images\/image-\d{6}\.(?:jpg|png|gif|webp|bmp|avif|heic|heif)$/.test(file)
      ? file
      : ''
  }
  const total = snapshot.assets.length
  const downloaded = snapshot.assets.filter((asset) => localAsset(asset.id)).length
  const missing = snapshot.feeds.reduce(
    (count, feed) => count + feed.media.filter((media) => !media.assetId && !media.video).length,
    0
  )
  const warnings = [...snapshot.warnings]
  if (!snapshot.complete)
    warnings.push('这次没有读完全部动态，已保留成功读取的内容。可稍后重新归档以补齐。')
  if (!finished) warnings.push('图片保存尚未完成，可在下载管理中继续或重试。')
  else if (downloaded < total || missing)
    warnings.push(
      `${total - downloaded + missing} 张图片暂未保存，文字和时间已保留。可在下载管理中重试失败图片。`
    )
  if (snapshot.feeds.some((feed) => feed.media.some((media) => media.video)))
    warnings.push('视频动态保存了可用封面；视频文件请使用客户端原有的下载功能保存。')
  const safe = escapeArchiveHtml
  const groups = new Map()
  const records = snapshot.feeds.map((feed) => {
    const year = feed.publishedAt
      ? new Date(feed.publishedAt).toLocaleDateString('zh-CN', {
          timeZone: 'Asia/Shanghai',
          year: 'numeric'
        })
      : '时间未知'
    if (!groups.has(year)) groups.set(year, { id: `year-${groups.size + 1}`, count: 0 })
    groups.get(year).count++
    return {
      ...feed,
      year,
      time: feed.publishedAt ? formatDate(feed.publishedAt) : feed.timeText || '时间未知',
      media: feed.media.map((media) => ({
        video: media.video,
        file: localAsset(media.assetId),
        fallback: Boolean(assets.get(media.assetId)?.fallback)
      }))
    }
  })
  const data = {
    title: snapshot.title,
    createdAt: snapshot.createdAt,
    complete: snapshot.complete && finished && downloaded === total && !missing,
    warnings: [...new Set(warnings)],
    records: records.map((record) => {
      const output = { ...record }
      delete output.year
      return output
    })
  }
  let lastYear = ''
  const articles = records
    .map((feed, index) => {
      const heading =
        feed.year !== lastYear
          ? `<h2 id="${groups.get(feed.year).id}" class="year-heading">${safe(feed.year)}</h2>`
          : ''
      lastYear = feed.year
      const photos = feed.media
        .map((media, position) =>
          media.file
            ? `<figure><a href="${media.file}" target="_blank" rel="noopener"><img src="${media.file}" alt="${safe(feed.author)}的${media.video ? '视频封面' : `第 ${position + 1} 张图片`}" loading="lazy" decoding="async"></a>${media.video || media.fallback ? `<figcaption>${media.video ? '视频封面' : '已保存可用预览图'}</figcaption>` : ''}</figure>`
            : `<p class="missing">${media.video ? '视频封面暂不可用，文字记录已保留。' : '图片暂未保存，文字记录已保留。'}</p>`
        )
        .join('')
      return `${heading}<article id="feed-${index + 1}"><header class="record-header"><strong>${safe(feed.author)}</strong><time${feed.publishedAt ? ` datetime="${new Date(feed.publishedAt).toISOString()}"` : ''}>${safe(feed.time)}</time>${feed.type ? `<span>${safe(feed.type)}</span>` : ''}</header><div class="content">${safe(feed.content || '（无文字内容）')}</div>${photos ? `<div class="photos">${photos}</div>` : ''}</article>`
    })
    .join('\n')
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${safe(snapshot.title)} · 离线归档</title>
<style>
:root{color-scheme:light;--ink:#18243a;--muted:#65758a;--blue:#305e82;--line:#dbe4ed;--paper:#fbfcfe;--wash:#eef3f8}*{box-sizing:border-box}html{scroll-padding-top:24px}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.8 "PingFang SC","Microsoft YaHei",system-ui,sans-serif;overflow-wrap:anywhere}a{color:var(--blue)}a:focus-visible{outline:3px solid var(--blue);outline-offset:4px}.page{max-width:1120px;margin:auto;padding:48px 32px 64px}.page-head{border-bottom:2px solid var(--ink);padding-bottom:28px}.page-head h1{font:600 clamp(28px,5vw,42px)/1.3 "Songti SC","SimSun",serif;margin:0 0 16px}.summary{color:var(--muted);margin:8px 0}.notice{padding:14px 18px;background:var(--wash);border-left:3px solid var(--blue);margin:18px 0 0}.notice p{margin:4px 0}.layout{display:grid;grid-template-columns:144px minmax(0,1fr);gap:44px;align-items:start}nav{position:sticky;top:28px;padding-top:32px}nav strong{display:block;font-size:14px;color:var(--muted);margin-bottom:12px}nav a{display:flex;justify-content:space-between;gap:8px;text-decoration:none;padding:6px 0}nav a:hover{text-decoration:underline}nav small{color:var(--muted)}main{min-width:0}.year-heading{font-size:23px;font-weight:600;margin:32px 0 0;padding-bottom:12px;border-bottom:1px solid var(--line)}article{padding:28px 0;border-bottom:1px solid var(--line)}.record-header{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 16px;font-size:14px;color:var(--muted);margin-bottom:14px}.record-header strong{font-size:16px;color:var(--ink)}.content{white-space:pre-wrap;max-width:72ch}.photos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:20px}.photos:has(figure:only-child){grid-template-columns:minmax(0,1fr)}figure{margin:0;min-width:0;background:var(--wash);border-radius:6px;overflow:hidden}figure a{display:block}img{display:block;width:100%;height:auto;max-height:640px;object-fit:contain}figcaption{padding:4px 10px;font-size:12px;color:var(--muted)}.missing{background:var(--wash);padding:16px;color:var(--muted);font-size:14px}footer{margin-top:40px;color:var(--muted);font-size:13px}footer a{margin-right:20px}@media(max-width:640px){.page{padding:28px 20px}.layout{display:block}nav{position:static;display:flex;flex-wrap:wrap;gap:8px 20px;padding-top:20px}nav strong{width:100%;margin:0}nav a{gap:8px}.photos{grid-template-columns:minmax(0,1fr)}article{padding:22px 0}}@media print{nav{display:none}.layout{display:block}.page{padding:0}article{break-inside:avoid}a{color:inherit;text-decoration:none}img{max-height:400px}}
</style></head><body><div class="page"><header class="page-head"><h1>${safe(snapshot.title)}</h1><p class="summary">${snapshot.feeds.length} 条动态，已保存 ${downloaded} / ${total + missing} 张图片</p><p class="summary">归档于 ${safe(formatDate(snapshot.createdAt))}。文字、时间与已保存图片可离线查看。</p>${warnings.length ? `<aside class="notice" aria-label="归档说明">${[...new Set(warnings)].map((warning) => `<p>${safe(warning)}</p>`).join('')}</aside>` : ''}</header><div class="layout"><nav aria-label="按年份查看"><strong>回到那一年</strong>${[...groups].map(([year, group]) => `<a href="#${group.id}">${safe(year)} <small>${group.count}</small></a>`).join('')}</nav><main>${articles}</main></div><footer><a href="#">回到顶部</a><a href="动态记录.json" download>查看原始记录</a><p>由企鹅相册生成。移动或分享时请保留整个文件夹，其中可能包含私密动态。</p></footer></div></body></html>`
  return {
    html,
    json: JSON.stringify(data, null, 2),
    downloaded,
    missing: total - downloaded + missing
  }
}
