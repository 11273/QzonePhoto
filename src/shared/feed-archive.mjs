import { qzoneText } from './qzone-text.mjs'
import { archiveEmojiCodes, archivePlainText } from './feed-archive-text.mjs'
import { normalizeArchiveContent } from './archive-content.mjs'
import { renderFeedArchivePage } from './feed-archive-page.mjs'
import { resolveVideoDownloadSource } from './video-download-source.mjs'
import { normalizeArchiveBlocks, archiveDocumentStyles } from './archive-document.mjs'
import { feedArchiveStyle } from './feed-archive-page.mjs'
import { interactionTypes } from './interaction-history.mjs'
export { escapeArchiveHtml } from './feed-archive-text.mjs'
export { feedArchiveStyle, feedArchiveScript } from './feed-archive-page.mjs'

const text = (value) => qzoneText(value).replace(/\r\n?/g, '\n').trim()
const withoutMediaBlocks = (blocks) =>
  blocks.flatMap((block) => {
    if (block.type === 'media') return []
    if (!block.children) return [block]
    const children = withoutMediaBlocks(block.children)
    return block.children.length && !children.length ? [] : [{ ...block, children }]
  })
export const archiveImageUrl = (value) => {
  try {
    const url = new URL(String(value || '').replace(/^\/\//, 'https://'))
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port)
      return ''
    if (
      url.hostname !== 'qq.ugcimg.cn' &&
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
const commentItems = (items = []) =>
  items.flatMap((item) => [item, ...commentItems(item.responses || [])])
const linkUrl = (value) => {
  try {
    const url = new URL(String(value || ''))
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return ''
    for (const key of [...url.searchParams.keys()])
      if (/^(?:g_tk|p_skey|skey|qzone_token|qq_photo_key|pt4_token)$/i.test(key))
        url.searchParams.delete(key)
    return url.href
  } catch {
    return ''
  }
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
  const contentOptions = normalizeArchiveContent(input.contentOptions)
  if (
    !Array.isArray(input.feeds) ||
    (!input.feeds.length && !(Array.isArray(input.sections) && input.sections.length))
  )
    throw new Error('没有可归档的动态')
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
  const normalizeMedia = (items) =>
    (contentOptions.media && Array.isArray(items) ? items : [])
      .filter((picture) => picture && typeof picture === 'object')
      .map((picture) => {
        const video =
          picture.type === 'video' || picture.is_video === true || picture.is_video === 1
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
        const caption = text(picture.caption)
        if (caption) addEmoji(caption)
        return {
          video,
          assetId,
          ...(caption ? { caption } : {}),
          ...(video ? { videoAssetId: addAsset(videoSources(picture), 'video') } : {}),
          width: dimension(picture.width),
          height: dimension(picture.height),
          ...(!assetId && !video ? { unavailable: true } : {})
        }
      })
  const normalizePerson = (person) => {
    const name = text(
      person.archiveName || person.author || person.name || person.nick || person.uin || '空间用户'
    )
    addEmoji(name)
    return {
      uin: text(person.uin).replace(/^o/, ''),
      name,
      avatarAssetId: addAsset([person.avatar, avatarUrl(person.uin)], 'avatar')
    }
  }
  let deepComments = false
  const normalizeComments = (items, depth = 0) => {
    if (depth > 30) {
      deepComments = true
      return []
    }
    return (Array.isArray(items) ? items : [])
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        const person = normalizePerson(item)
        const targetNick = text(item.archiveTargetNick || item.targetNick)
        for (const value of [item.text, targetNick, item.deviceName]) addEmoji(value)
        return {
          id: text(item.id),
          ...person,
          text: text(item.text),
          publishedAt: archiveTime(item.publishedAt),
          timeText: text(item.time),
          deviceName: text(item.deviceName),
          targetUin: text(item.targetUin),
          targetNick,
          expectedReplyCount: counter(item.expectedReplyCount) || 0,
          media: normalizeMedia(item.media),
          responses: normalizeComments(item.responses, depth + 1)
        }
      })
  }
  for (const [index, item] of input.feeds.entries()) {
    const id = text(item.tid || `feed-${index + 1}`)
    if (knownFeeds.has(id)) continue
    knownFeeds.add(id)
    const media = normalizeMedia(item.media)
    const comments = contentOptions.comments
      ? normalizeComments(item.comments || item.inlineComments)
      : []
    const likers = (contentOptions.likes && Array.isArray(item.likers) ? item.likers : [])
      .filter((person) => person && typeof person === 'object')
      .map(normalizePerson)
    const allComments = commentItems(comments)
    const commentsComplete =
      !contentOptions.comments ||
      (item.commentsComplete !== false &&
        allComments.length >= (counter(item.cmtCount) || 0) &&
        allComments.every((comment) => comment.responses.length >= comment.expectedReplyCount))
    const likesComplete =
      !contentOptions.likes ||
      (item.likesComplete !== false && likers.length >= (counter(item.likeCount) || 0))
    const author = text(item.name || item.author || item.uin || input.ownerName || '我的动态')
    const richContent = text(item.contentText)
    const deviceName = text(item.deviceName)
    addEmoji(author)
    addEmoji(richContent)
    addEmoji(deviceName)
    addEmoji(item.actionText)
    const interaction =
      item.archiveSection === 'aboutMe' && item.interaction
        ? {
            kind: Object.hasOwn(interactionTypes, item.interaction.kind)
              ? item.interaction.kind
              : '',
            text: text(item.interaction.text),
            originalName: text(item.interaction.originalName),
            originalAt: archiveTime(item.interaction.originalTime)
          }
        : null
    if (interaction) {
      addEmoji(interaction.text)
      addEmoji(interaction.originalName)
    }
    if (item.linkCard)
      for (const value of [item.linkCard.title, item.linkCard.description, item.linkCard.source])
        addEmoji(value)
    feeds.push({
      id,
      section: /^[A-Za-z][\w-]{0,39}$/.test(item.archiveSection || '') ? item.archiveSection : '',
      uin: text(item.uin).replace(/^o/, ''),
      postId: text(item.archivePostId || item.tid),
      ...(input.groupId && item.groupAlbumRef ? { groupAlbumRef: text(item.groupAlbumRef) } : {}),
      ...(input.groupId &&
      item.archiveSection === 'groupFeeds' &&
      Number.isSafeInteger(item.groupPhotoPosition) &&
      item.groupPhotoPosition >= 0
        ? { groupPhotoPosition: item.groupPhotoPosition }
        : {}),
      ...(input.groupId && Array.isArray(item.uploaders)
        ? {
            uploaders: item.uploaders
              .filter((person) => /^\d{5,12}$/.test(person?.uin))
              .map((person) => ({ uin: text(person.uin), name: text(person.name) }))
          }
        : {}),
      appid: counter(item.appid),
      typeid: counter(item.typeid),
      author,
      avatarAssetId: addAsset([item.avatar, avatarUrl(item.uin)], 'avatar'),
      type: text(item.appType),
      kind:
        item.isBlog || item.archiveDocument?.kind === 'blog'
          ? 'blog'
          : item.appType === '留言'
            ? 'messageBoard'
            : Number(item.appid) === 311 || item.appType === '说说'
              ? 'say'
              : 'other',
      document: item.archiveDocument
        ? {
            title: text(item.archiveDocument.title),
            category: text(item.archiveDocument.category),
            complete: item.archiveDocument.complete === true,
            unavailableReason: text(item.archiveDocument.unavailableReason),
            blocks: contentOptions.media
              ? normalizeArchiveBlocks(item.archiveDocument.blocks, addEmoji)
              : withoutMediaBlocks(normalizeArchiveBlocks(item.archiveDocument.blocks, addEmoji))
          }
        : null,
      floor: counter(item.floor),
      privateMessage: item.secret === true,
      signature: text(item.signature),
      publishedAt: archiveTime(item.abstime),
      timeText: text(item.feedstime || item.formattedTime),
      content: archivePlainText(richContent),
      richContent,
      deviceName,
      likeCount: counter(item.likeCount),
      cmtCount: counter(item.cmtCount),
      fwdCount: counter(item.fwdCount),
      viewCount: counter(item.viewCount),
      isTop: Boolean(item.isTop),
      actionText: text(item.actionText),
      ...(interaction ? { interaction } : {}),
      linkCard: item.linkCard
        ? {
            title: text(item.linkCard.title),
            description: text(item.linkCard.description),
            source: text(item.linkCard.source),
            url: linkUrl(item.linkCard.url),
            thumbnailAssetId: contentOptions.media
              ? addAsset([item.linkCard.thumbnail], 'photo')
              : ''
          }
        : null,
      comments,
      likers,
      commentsIncluded: contentOptions.comments,
      likesIncluded: contentOptions.likes,
      mediaIncluded: contentOptions.media,
      commentsComplete,
      likesComplete,
      media
    })
  }
  feeds.sort((left, right) => right.publishedAt - left.publishedAt)
  const ownerName = text(input.ownerName || feeds[0]?.author || '我的空间')
  const groupId = /^\d{5,12}$/.test(input.groupId) ? String(input.groupId) : ''
  const ownerUin = groupId
    ? ''
    : String(input.ownerUin || input.feeds[0]?.uin || '').replace(/^o/, '')
  const owner = {
    name: ownerName,
    ...(groupId ? { groupId } : {}),
    uin: /^\d{5,20}$/.test(ownerUin) ? ownerUin : '',
    description: text(input.ownerDescription),
    fields: (Array.isArray(input.ownerFields) ? input.ownerFields : [])
      .slice(0, 30)
      .map((item) => ({ label: text(item.label), value: text(item.value) }))
      .filter((item) => item.label && item.value),
    avatarAssetId: groupId
      ? addAsset([input.ownerAvatar], 'avatar')
      : addAsset([input.ownerAvatar, avatarUrl(ownerUin)], 'avatar') ||
        feeds[0]?.avatarAssetId ||
        ''
  }
  addEmoji(ownerName)
  addEmoji(owner.description)
  owner.fields.forEach((item) => addEmoji(item.value))
  feeds.forEach((feed) => {
    addEmoji(feed.signature)
    addEmoji(feed.document?.title)
    addEmoji(feed.document?.category)
  })
  const sections = (Array.isArray(input.sections) ? input.sections : [])
    .slice(0, 32)
    .filter((item) => /^[A-Za-z][\w-]{0,39}$/.test(item.key || ''))
    .map((item) => ({
      key: item.key,
      label: text(item.label),
      scope: ['loaded', 'recent', 'limited', 'history'].includes(item.scope)
        ? item.scope
        : 'history',
      maxItems: Math.min(10000, counter(item.maxItems)),
      complete: item.complete !== false,
      total: counter(item.total),
      warnings: (Array.isArray(item.warnings) ? item.warnings : []).map(text).filter(Boolean)
    }))
  const incompleteDocuments = feeds.filter(
    (feed) => feed.document && !feed.document.complete
  ).length
  return {
    version: 5,
    contentOptions,
    title: text(input.title || '我的主页动态'),
    ownerName,
    owner,
    sections,
    emojis,
    createdAt: now.toISOString(),
    complete:
      input.complete !== false &&
      !incompleteDocuments &&
      sections.every((section) => section.complete),
    interactionsComplete:
      (!(contentOptions.comments || contentOptions.likes) ||
        input.interactionsComplete !== false) &&
      !deepComments &&
      feeds.every((feed) => feed.commentsComplete && feed.likesComplete),
    warnings: [
      ...(Array.isArray(input.warnings) ? input.warnings : []),
      ...(deepComments ? ['部分评论层级超过可展示范围，已保留其余可读评论。'] : []),
      ...(incompleteDocuments
        ? [`${incompleteDocuments} 条正文未读取或保存完整，已保留可读取部分。`]
        : [])
    ]
      .map(text)
      .filter(Boolean),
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
  const allMedia = snapshot.feeds.flatMap((feed) => [
    ...feed.media,
    ...commentItems(feed.comments).flatMap((comment) => comment.media || [])
  ])
  const unavailablePhotos = allMedia.filter((media) => !media.assetId && !media.video).length
  const photoIds = new Set(
    allMedia
      .filter((media) => !media.video)
      .map((media) => media.assetId)
      .filter(Boolean)
  )
  const videoIds = new Set(
    allMedia
      .filter((media) => media.video)
      .map((media) => media.videoAssetId)
      .filter(Boolean)
  )
  const unavailableVideos = allMedia.filter((media) => media.video && !media.videoAssetId).length
  const emojiIds = [...new Set(Object.values(snapshot.emojis || {}))]
  const downloadedPhotos = [...photoIds].filter(localAsset).length
  const unsavedAssets = snapshot.assets.length - downloadedAssets
  const missing = unsavedAssets + unavailablePhotos + unavailableVideos
  const missingMessage = [
    ...(unsavedAssets ? [`${unsavedAssets} 项媒体或表情未保存，可在下载管理中重试补齐。`] : []),
    ...(unavailablePhotos
      ? [`${unavailablePhotos} 张图片未取得可下载地址，需刷新对应内容后重新归档。`]
      : []),
    ...(unavailableVideos
      ? [`${unavailableVideos} 个视频没有可用播放地址，需刷新对应内容后重新归档。`]
      : []),
    ...(missing ? ['文字和时间已保留。'] : [])
  ].join('')
  const warnings = [...snapshot.warnings]
  if (!snapshot.complete)
    warnings.push(
      snapshot.sections?.length
        ? '这次没有读完全部内容，已保留成功读取的部分。可稍后重新归档以补齐。'
        : '这次没有读完全部动态，已保留成功读取的内容。可稍后重新归档以补齐。'
    )
  if (!finished && unsavedAssets) warnings.push('媒体文件尚未保存完成，可在下载管理中继续或重试。')
  if ((finished && missing) || unavailablePhotos || unavailableVideos) warnings.push(missingMessage)
  const emojiFiles = Object.fromEntries(
    Object.entries(snapshot.emojis || {}).map(([code, id]) => [code, localAsset(id)])
  )
  const mapMedia = (media) => ({
    video: media.video,
    ...(media.caption ? { caption: media.caption } : {}),
    file: localAsset(media.assetId),
    ...(media.video ? { videoFile: localAsset(media.videoAssetId) } : {}),
    width: dimension(assets.get(media.assetId)?.width || media.width),
    height: dimension(assets.get(media.assetId)?.height || media.height),
    fallback: Boolean(assets.get(media.assetId)?.fallback)
  })
  const localPerson = (person) => {
    const result = { ...person, avatar: localAsset(person.avatarAssetId) }
    delete result.avatarAssetId
    return result
  }
  const localComments = (comments = []) =>
    comments.map((comment) => ({
      ...localPerson(comment),
      time: comment.publishedAt ? formatDate(comment.publishedAt) : comment.timeText || '',
      media: (comment.media || []).map(mapMedia),
      responses: localComments(comment.responses)
    }))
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
        : feed.section === 'groupMembers'
          ? '群成员'
          : '时间未知',
      time: feed.publishedAt ? formatDate(feed.publishedAt) : feed.timeText || '时间未知',
      ...(feed.interaction
        ? {
            interaction: {
              ...feed.interaction,
              originalTime: feed.interaction.originalAt
                ? formatDate(feed.interaction.originalAt)
                : ''
            }
          }
        : {}),
      media: feed.media.map(mapMedia),
      comments: localComments(feed.comments),
      likers: (feed.likers || []).map(localPerson),
      commentsComplete:
        feed.commentsIncluded === false ||
        (feed.commentsComplete !== false &&
          commentItems(feed.comments).length >= (Number(feed.cmtCount) || 0)),
      likesComplete:
        feed.likesIncluded === false ||
        (feed.likesComplete !== false &&
          (feed.likers || []).length >= (Number(feed.likeCount) || 0)),
      linkCard: feed.linkCard
        ? {
            title: feed.linkCard.title,
            description: feed.linkCard.description,
            source: feed.linkCard.source,
            url: feed.linkCard.url,
            thumbnail: localAsset(feed.linkCard.thumbnailAssetId)
          }
        : null
    }
    delete record.avatarAssetId
    return record
  })
  const interactionsComplete =
    snapshot.interactionsComplete !== false &&
    records.every((record) => record.commentsComplete && record.likesComplete)
  if (!interactionsComplete && !warnings.some((warning) => /评论|点赞名单/.test(warning)))
    warnings.push('部分评论、回复或点赞名单未读全，已保存可读取部分；可稍后重新归档。')
  const owner = {
    name: snapshot.owner?.name || snapshot.ownerName || records[0]?.author || '',
    uin: snapshot.owner?.uin || '',
    ...(snapshot.owner?.groupId ? { groupId: snapshot.owner.groupId } : {}),
    description: snapshot.owner?.description || '',
    fields: snapshot.owner?.fields || [],
    avatar: snapshot.owner?.groupId
      ? localAsset(snapshot.owner.avatarAssetId)
      : localAsset(snapshot.owner?.avatarAssetId) || records[0]?.avatar || ''
  }
  const uniqueWarnings = [...new Set(warnings)]
  const data = {
    title: snapshot.title,
    contentOptions: normalizeArchiveContent(snapshot.contentOptions),
    createdAt: snapshot.createdAt,
    complete: snapshot.complete && interactionsComplete && finished && !missing,
    interactionsComplete,
    warnings: uniqueWarnings,
    owner,
    sections: snapshot.sections || [],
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
    downloadedVideos: [...videoIds].filter(localAsset).length,
    comments: records.reduce((count, record) => count + commentItems(record.comments).length, 0),
    likers: records.reduce((count, record) => count + record.likers.length, 0)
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
    styles: feedArchiveStyle + archiveDocumentStyles(records),
    downloaded: downloadedPhotos,
    interactionsComplete,
    missing,
    missingMessage,
    counts
  }
}
