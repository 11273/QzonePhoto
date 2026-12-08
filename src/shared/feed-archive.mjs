import { archiveEmojiCodes, archivePlainText } from './feed-archive-text.mjs'
import { renderFeedArchivePage } from './feed-archive-page.mjs'
import { resolveVideoDownloadSource } from './video-download-source.mjs'
export { escapeArchiveHtml } from './feed-archive-text.mjs'
export { feedArchiveStyle, feedArchiveScript } from './feed-archive-page.mjs'

const text = (value) =>
  String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .trim()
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

export const archiveVideoUrl = (value) => {
  if (archiveImageUrl(value)) return archiveImageUrl(value)
  try {
    const url = new URL(String(value || '').replace(/^\/\//, 'https://'))
    return ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.port &&
      (url.hostname === 'gtimg.com' || url.hostname.endsWith('.gtimg.com'))
      ? url.href
      : ''
  } catch {
    return ''
  }
}

const videoSources = (media) => [
  ...new Set(
    [
      resolveVideoDownloadSource(media),
      ...[
        media.video_play_url,
        media.raw,
        media.origin,
        media.url,
        ...(Array.isArray(media.urls) ? media.urls : [])
      ].map((value) => resolveVideoDownloadSource({ ...media, video_download_url: value }))
    ]
      .map(archiveVideoUrl)
      .filter(Boolean)
  )
]

const dimension = (value) => {
  const number = Math.round(Number(value))
  return Number.isFinite(number) && number > 0 && number <= 100000 ? number : 0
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

const avatarUrl = (value) => {
  const uin = String(value || '').replace(/^o/, '')
  return /^\d{5,20}$/.test(uin) ? `https://qlogo4.store.qq.com/qzone/${uin}/${uin}/100` : ''
}
const counter = (value) => {
  const number = Number(value)
  return Number.isSafeInteger(number) && number >= 0 ? number : null
}

// Preserve image IDs and already saved files when an older paused archive is resumed.
export function upgradeFeedArchiveSnapshot(snapshot) {
  if (snapshot.version >= 2) return snapshot
  const assets = snapshot.assets.map((asset) => ({ ...asset }))
  const known = new Map(assets.flatMap((asset) => asset.urls.map((url) => [url, asset.id])))
  const emojis = {}
  for (const value of [
    snapshot.ownerName,
    ...snapshot.feeds.flatMap((feed) => [feed.author, feed.content])
  ]) {
    for (const code of archiveEmojiCodes(value)) {
      if (emojis[code]) continue
      const url = `https://qzonestyle.gtimg.cn/qzone/em/${code}.gif`
      let id = known.get(url)
      if (!id) {
        id = `image-${String(assets.length + 1).padStart(6, '0')}`
        assets.push({ id, urls: [url], kind: 'emoji' })
        known.set(url, id)
      }
      emojis[code] = id
    }
  }
  return { ...snapshot, version: 2, assets, emojis }
}

export const normalizeFeedArchive = (input = {}, now = new Date()) => {
  if (!Array.isArray(input.feeds) || !input.feeds.length) throw new Error('没有可归档的动态')
  if (input.feeds.length > 100000) throw new Error('动态数量过多，请分批归档')
  const assets = []
  const knownAssets = new Map()
  const feeds = []
  const knownFeeds = new Set()
  const emojis = {}
  const addAsset = (sources, kind) => {
    const urls = [
      ...new Set(sources.map(kind === 'video' ? archiveVideoUrl : archiveImageUrl).filter(Boolean))
    ]
    if (!urls.length) return ''
    const key = `${kind === 'video' ? 'video' : 'image'}:${urls[0]}`
    let asset = knownAssets.get(key)
    if (!asset) {
      asset = {
        id: `${kind === 'video' ? 'video' : 'image'}-${String(assets.length + 1).padStart(6, '0')}`,
        urls,
        kind
      }
      assets.push(asset)
      knownAssets.set(key, asset)
    } else asset.urls = [...new Set([...asset.urls, ...urls])]
    return asset.id
  }
  const addEmoji = (value) => {
    for (const code of archiveEmojiCodes(value)) {
      if (!emojis[code])
        emojis[code] = addAsset([`https://qzonestyle.gtimg.cn/qzone/em/${code}.gif`], 'emoji')
    }
  }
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
      const assetId = addAsset(sources, 'photo')
      return {
        video,
        assetId,
        ...(video ? { videoAssetId: addAsset(videoSources(picture), 'video') } : {}),
        width: dimension(picture.width),
        height: dimension(picture.height),
        ...(!assetId && !video ? { unavailable: true } : {})
      }
    })
    const author = text(item.name || item.author || item.uin || input.ownerName || '我的动态')
    const richContent = text(item.contentText)
    const deviceName = text(item.deviceName)
    addEmoji(author)
    addEmoji(richContent)
    addEmoji(deviceName)
    feeds.push({
      id,
      author,
      avatarAssetId: addAsset([item.avatar, avatarUrl(item.uin)], 'avatar'),
      type: text(item.appType),
      kind: Number(item.appid) === 311 || item.appType === '说说' ? 'say' : 'other',
      publishedAt: archiveTime(item.abstime),
      timeText: text(item.feedstime || item.formattedTime),
      content: archivePlainText(richContent),
      richContent,
      deviceName,
      likeCount: counter(item.likeCount),
      cmtCount: counter(item.cmtCount),
      fwdCount: counter(item.fwdCount),
      viewCount: counter(item.viewCount),
      media
    })
  }
  feeds.sort((left, right) => right.publishedAt - left.publishedAt)
  const ownerName = text(input.ownerName || feeds[0]?.author || '我的空间')
  const ownerUin = String(input.ownerUin || input.feeds[0]?.uin || '').replace(/^o/, '')
  const owner = {
    name: ownerName,
    uin: /^\d{5,20}$/.test(ownerUin) ? ownerUin : '',
    description: text(input.ownerDescription),
    avatarAssetId:
      addAsset([input.ownerAvatar, avatarUrl(ownerUin)], 'avatar') || feeds[0]?.avatarAssetId || ''
  }
  addEmoji(ownerName)
  addEmoji(owner.description)
  return {
    version: 3,
    title: text(input.title || '我的主页动态'),
    ownerName,
    owner,
    emojis,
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
      file.startsWith(`${String(id).startsWith('video-') ? 'videos' : 'images'}/${id}.`) &&
      (/^images\/image-\d{6}\.(?:jpg|png|gif|webp|bmp|avif|heic|heif)$/.test(file) ||
        /^videos\/video-\d{6}\.(?:mp4|mov|webm|avi)$/.test(file))
      ? file
      : ''
  }
  const downloadedAssets = snapshot.assets.filter((asset) => localAsset(asset.id)).length
  const unavailablePhotos = snapshot.feeds.reduce(
    (count, feed) => count + feed.media.filter((media) => !media.assetId && !media.video).length,
    0
  )
  const photoIds = new Set(
    snapshot.feeds.flatMap((feed) =>
      feed.media
        .filter((media) => !media.video)
        .map((media) => media.assetId)
        .filter(Boolean)
    )
  )
  const videoIds = new Set(
    snapshot.feeds.flatMap((feed) =>
      feed.media
        .filter((media) => media.video)
        .map((media) => media.videoAssetId)
        .filter(Boolean)
    )
  )
  const unavailableVideos = snapshot.feeds.reduce(
    (count, feed) =>
      count + feed.media.filter((media) => media.video && !media.videoAssetId).length,
    0
  )
  const emojiIds = [...new Set(Object.values(snapshot.emojis || {}))]
  const downloadedPhotos = [...photoIds].filter(localAsset).length
  const missing = snapshot.assets.length - downloadedAssets + unavailablePhotos + unavailableVideos
  const warnings = [...snapshot.warnings]
  if (!snapshot.complete)
    warnings.push('这次没有读完全部动态，已保留成功读取的内容。可稍后重新归档以补齐。')
  if (!finished) warnings.push('媒体文件尚未保存完成，可在下载管理中继续或重试。')
  else if (missing)
    warnings.push(
      `${missing} 项图片、视频、头像或表情暂未保存，文字和时间已保留。可在下载管理中重试补齐。`
    )
  if (unavailableVideos)
    warnings.push(`${unavailableVideos} 个视频没有可用播放地址，请刷新客户端动态后重新归档。`)
  const emojiFiles = Object.fromEntries(
    Object.entries(snapshot.emojis || {}).map(([code, id]) => [code, localAsset(id)])
  )
  const records = snapshot.feeds.map((feed) => {
    const record = {
      ...feed,
      kind: feed.kind || (feed.type === '说说' ? 'say' : 'other'),
      avatar: localAsset(feed.avatarAssetId),
      year: feed.publishedAt
        ? new Date(feed.publishedAt).toLocaleDateString('zh-CN', {
            timeZone: 'Asia/Shanghai',
            year: 'numeric'
          })
        : '时间未知',
      time: feed.publishedAt ? formatDate(feed.publishedAt) : feed.timeText || '时间未知',
      media: feed.media.map((media) => ({
        video: media.video,
        file: localAsset(media.assetId),
        ...(media.video ? { videoFile: localAsset(media.videoAssetId) } : {}),
        width: dimension(assets.get(media.assetId)?.width || media.width),
        height: dimension(assets.get(media.assetId)?.height || media.height),
        fallback: Boolean(assets.get(media.assetId)?.fallback)
      }))
    }
    delete record.avatarAssetId
    return record
  })
  const owner = {
    name: snapshot.owner?.name || snapshot.ownerName || records[0]?.author || '',
    uin: snapshot.owner?.uin || '',
    description: snapshot.owner?.description || '',
    avatar: localAsset(snapshot.owner?.avatarAssetId) || records[0]?.avatar || ''
  }
  const uniqueWarnings = [...new Set(warnings)]
  const data = {
    title: snapshot.title,
    createdAt: snapshot.createdAt,
    complete: snapshot.complete && finished && !missing,
    warnings: uniqueWarnings,
    owner,
    emojis: emojiFiles,
    records: records.map((record) => {
      const output = { ...record }
      delete output.year
      return output
    })
  }
  const counts = {
    photos: photoIds.size + unavailablePhotos,
    downloadedPhotos,
    emojis: emojiIds.length,
    downloadedEmojis: emojiIds.filter(localAsset).length,
    videos: videoIds.size + unavailableVideos,
    downloadedVideos: [...videoIds].filter(localAsset).length
  }
  return {
    html: renderFeedArchivePage({
      snapshot,
      records,
      owner,
      emojiFiles,
      warnings: uniqueWarnings,
      counts,
      formatDate
    }),
    json: JSON.stringify(data, null, 2),
    downloaded: downloadedPhotos,
    missing,
    counts
  }
}
