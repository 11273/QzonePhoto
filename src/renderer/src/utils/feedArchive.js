import { mergeCommentRoots, mergeLikers } from './feedInteractions.js'
import { normalizeArchiveContent } from '../../../shared/archive-content.mjs'

// Sequentially follow the server cursor. A stalled/failed page must never look like a complete export.
export async function collectHomeArchive({
  load,
  normalize,
  signal,
  onProgress = () => {},
  delayMs = 180
}) {
  const records = new Map()
  const visited = new Set()
  let pager = { start: 0, count: 20 }
  let emptyPages = 0
  const check = () => {
    if (signal?.aborted) throw new DOMException('已取消归档', 'AbortError')
  }
  const pause = () =>
    new Promise((resolve, reject) => {
      const abort = () => {
        clearTimeout(timer)
        reject(new DOMException('已取消归档', 'AbortError'))
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', abort)
        resolve()
      }, delayMs)
      signal?.addEventListener('abort', abort, { once: true })
    })
  try {
    for (let page = 0; page < 10000; page++) {
      check()
      const key = JSON.stringify(pager)
      if (visited.has(key)) throw new Error('QQ 空间分页没有继续前进')
      visited.add(key)
      const result = await load(pager)
      check()
      if (!result || Number(result.code) !== 0 || !Array.isArray(result.feeds))
        throw new Error(result?.message || '动态读取失败，请稍后重试')
      const before = records.size
      for (const raw of result.feeds) {
        const feed = normalize(raw)
        if (feed?.tid) records.set(feed.tid, feed)
      }
      onProgress({ count: records.size, pages: page + 1 })
      if (result.hasMore === false || result.hasMore === 0 || result.hasMore === '0')
        return { feeds: [...records.values()], complete: true, warnings: [] }
      if (!result.pager || Number(result.pager.start) <= Number(pager.start))
        throw new Error('QQ 空间没有返回后续动态的位置')
      emptyPages = records.size === before ? emptyPages + 1 : 0
      if (emptyPages >= 3) throw new Error('QQ 空间连续返回了重复或空白动态')
      pager = { ...pager, ...result.pager }
      if (delayMs) await pause()
    }
    throw new Error('动态数量较多，本次已达到读取上限')
  } catch (error) {
    if (signal?.aborted || error.name === 'AbortError' || !records.size) throw error
    return {
      feeds: [...records.values()],
      complete: false,
      warnings: [String(error.message || '部分动态没有读取成功')]
    }
  }
}

export const feedArchivePayload = (feed) => ({
  tid: feed.tid,
  name: feed.name,
  uin: feed.uin,
  avatar: feed.avatar,
  appid: feed.appid,
  typeid: feed.typeid,
  archivePostId: feed.archivePostId,
  appType: feed.appType,
  deviceName: feed.deviceName,
  likeCount: feed.likeCount,
  cmtCount: feed.cmtCount,
  fwdCount: feed.fwdCount,
  viewCount: feed.viewCount,
  isBlog: feed.isBlog,
  archiveDocument: feed.archiveDocument,
  floor: feed.floor,
  secret: feed.secret,
  signature: feed.signature,
  isTop: feed.isTop,
  actionText: feed.actionText,
  interaction: feed.interaction
    ? {
        kind: feed.interaction.kind,
        text: feed.interaction.text,
        originalName: feed.interaction.original.name,
        originalTime: feed.interaction.original.time
      }
    : undefined,
  linkCard: feed.linkCard
    ? {
        title: feed.linkCard.title,
        description: feed.linkCard.description,
        source: feed.linkCard.source,
        url: feed.linkCard.url,
        thumbnail: feed.linkCard.thumbnail
      }
    : undefined,
  comments: feed.archiveComments || feed.inlineComments || [],
  likers: feed.archiveLikers || feed.likers || [],
  commentsComplete: feed.archiveCommentsComplete,
  likesComplete: feed.archiveLikesComplete,
  abstime: feed.abstime,
  feedstime: feed.feedstime,
  contentText: feed.contentText || '',
  media: (feed.media || []).map(
    ({
      type,
      is_video,
      origin,
      raw,
      url,
      urls,
      thumb,
      pre,
      cover,
      width,
      height,
      video_download_url,
      video_play_url,
      video_info
    }) => ({
      type,
      is_video,
      origin,
      raw,
      url,
      urls,
      thumb,
      pre,
      cover,
      width,
      height,
      video_download_url,
      video_play_url,
      video_info: video_info
        ? { download_url: video_info.download_url, video_url: video_info.video_url }
        : undefined
    })
  )
})

export function collectShuoshuoArchive({ load, ...options }) {
  return collectHomeArchive({
    ...options,
    load: async ({ start, count }) => {
      const result = await load({ pos: start, num: count })
      const data = result?.data || result
      const items = data?.msglist
      if (Number(result?.code ?? 0) !== 0 || !Array.isArray(items)) {
        return { code: -1, message: result?.message || '历史说说没有读取成功' }
      }
      const total = Number(data.total) || 0
      const next = start + items.length
      return {
        code: 0,
        feeds: items,
        pager: { start: next },
        hasMore: total > 0 ? next < total : items.length >= count
      }
    }
  })
}

export function mergeArchiveFeeds(home, shuoshuo) {
  const feeds = [...home]
  for (const post of shuoshuo) {
    const index = feeds.findIndex(
      (feed) =>
        feed.tid === post.tid ||
        (Number(feed.appid) === 311 &&
          String(feed.uin) === String(post.uin) &&
          ((post.tid && String(feed.topicId || '').includes(post.tid)) ||
            (feed.abstime && Number(feed.abstime) === Number(post.abstime))))
    )
    if (index === -1) feeds.push(post)
    else feeds[index] = { ...feeds[index], ...post, tid: feeds[index].tid }
  }
  return feeds
}

export async function expandArchiveLongText(feeds, { load, signal }) {
  let failed = 0
  for (const feed of feeds) {
    if (signal?.aborted) throw new DOMException('已取消归档', 'AbortError')
    if (!feed.archiveNeedsDetail) continue
    try {
      const result = await load(feed.archivePostId)
      if (signal?.aborted) throw new DOMException('已取消归档', 'AbortError')
      if (Number(result?.code) !== 0 || typeof result.content !== 'string')
        throw new Error('说说全文未读取成功')
      feed.contentText = result.content
    } catch (error) {
      if (signal?.aborted) throw error
      failed++
    }
  }
  return failed ? [`${failed} 条长说说全文暂未读取成功，已保留目前可读的文字。`] : []
}

// Keep successfully read pages even if a later page fails; never replace a partial list with “none”.
export async function collectArchiveInteractions(
  feeds,
  {
    readComments,
    readLikers,
    signal,
    contentOptions,
    shouldStop = () => false,
    onProgress = () => {}
  }
) {
  const include = normalizeArchiveContent(contentOptions)
  let incompleteComments = 0,
    incompleteLikes = 0
  const check = () => {
    if (signal?.aborted) throw new DOMException('已取消归档', 'AbortError')
  }
  for (const [index, feed] of feeds.entries()) {
    check()
    let comments = include.comments ? mergeCommentRoots([], feed.inlineComments || []) : []
    let likers = include.likes ? mergeLikers([], feed.likers || []) : []
    const needsComments =
      include.comments &&
      (Number(feed.cmtCount) > 0 ||
        comments.length > 0 ||
        Number(feed.appid) === 311 ||
        !!feed.topicId)
    const needsLikes =
      include.likes && (Number(feed.likeCount) > 0 || likers.length > 0 || !!feed.likeUnikey)
    feed.archiveCommentsComplete = !needsComments
    feed.archiveLikesComplete = !needsLikes
    if (needsComments && feed.commentsFetchable !== false && !shouldStop()) {
      try {
        const result = await readComments(feed, comments, (items) => {
          check()
          comments = mergeCommentRoots(comments, items)
        })
        check()
        comments = mergeCommentRoots(comments, result.comments || [])
        feed.archiveCommentsComplete = result.complete === true
      } catch (error) {
        check()
        if (error?.name === 'AbortError') throw error
      }
    } else if (needsComments)
      feed.archiveCommentsComplete =
        feed.commentsFetchable === false && feed.commentsComplete === true
    if (needsLikes && feed.likerFetchable !== false && !shouldStop()) {
      try {
        const result = await readLikers(feed, likers, (items) => {
          check()
          likers = mergeLikers(likers, items)
        })
        check()
        likers = mergeLikers(likers, result.likers || [])
        feed.likeCount = Math.max(Number(feed.likeCount) || 0, Number(result.total) || 0)
        feed.archiveLikesComplete = result.complete === true
      } catch (error) {
        check()
        if (error?.name === 'AbortError') throw error
      }
    } else if (needsLikes)
      feed.archiveLikesComplete = feed.likerFetchable === false && feed.likeListComplete === true
    feed.archiveComments = comments
    feed.archiveLikers = likers
    if (!feed.archiveCommentsComplete) incompleteComments++
    if (!feed.archiveLikesComplete) incompleteLikes++
    onProgress({ count: index + 1, total: feeds.length })
  }
  return {
    complete: !incompleteComments && !incompleteLikes,
    warnings: [
      incompleteComments
        ? `${incompleteComments} 条动态的评论或回复未读全，已保存可读取部分；可稍后重新归档。`
        : '',
      incompleteLikes
        ? `${incompleteLikes} 条动态的点赞名单未读全，已保存可读取部分；可稍后重新归档。`
        : ''
    ].filter(Boolean)
  }
}
