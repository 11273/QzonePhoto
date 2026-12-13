import { qzoneText } from './qzone-text.mjs'

export const interactionTypes = {
  like: '点赞',
  comment: '评论',
  reply: '回复',
  mention: '提及'
}

const verbs = { like: '赞了', comment: '评论了', reply: '回复了', mention: '提到了' }
const postTypes = { 311: '说说', 4: '相册', 2: '日志', 202: '分享', 537: '视频' }
const list = (value) => (Array.isArray(value) ? value.filter(Boolean) : [])
const text = (value) => (typeof value === 'string' ? qzoneText(value).trim() : '')
const account = (value) => {
  const uin = String(value ?? '').replace(/^o?0*/, '')
  return /^\d{5,13}$/.test(uin) ? uin : ''
}
const userFrom = (value) => {
  const user = value?.user || value
  return { uin: account(user?.uin), name: text(user?.nickname || user?.nick || user?.name) }
}
const identifier = (value) => (/^[\w-]{1,128}$/.test(String(value ?? '')) ? String(value) : '')
const timestamp = (value) => {
  const time = Number(value)
  return Number.isFinite(time) && time > 0 ? Math.trunc(time > 1e11 ? time / 1000 : time) : 0
}

export function interactionKindFromText(value) {
  const label = text(value)
  if (/回复/.test(label)) return 'reply'
  if (/提到|提及|@了|@你|@我/.test(label)) return 'mention'
  if (/评论|留言/.test(label)) return 'comment'
  if (/赞了|点赞|点了赞/.test(label)) return 'like'
  return ''
}

// Accept specific post links, never a home page or an arbitrary URL in a notification.
export function interactionPostReference({ url, owner, id, appid } = {}) {
  let link
  try {
    const raw = text(url).replace(/^\/\//, 'https://')
    const target = new URL(raw)
    if (
      ['http:', 'https:'].includes(target.protocol) &&
      target.hostname === 'user.qzone.qq.com' &&
      !target.username &&
      !target.password &&
      !target.port
    ) {
      const path = (target.pathname + target.hash.replace(/^#/, '')).match(
        /^\/(\d{5,13})\/(mood|blog)\/([\w-]{1,128})(?:\/|$)/
      )
      if (path) link = { owner: path[1], id: path[3], route: path[2] }
    }
  } catch {
    // The structured post reference below is also used for items without links.
  }
  const uin = link?.owner || account(owner)
  const postId = link?.id || identifier(id)
  const route = link?.route || { 311: 'mood', 2: 'blog', 35: 'blog' }[Number(appid)]
  return {
    owner: uin,
    id: postId,
    key: uin && postId ? [uin, route || Number(appid) || '', postId].join(':') : '',
    url: uin && postId && route ? `https://user.qzone.qq.com/${uin}/${route}/${postId}` : ''
  }
}

function mediaUrl(value) {
  try {
    const url = new URL(text(value).replace(/^\/\//, 'https://'))
    if (
      ['http:', 'https:'].includes(url.protocol) &&
      /(?:^|\.)(?:qpic\.cn|gtimg\.cn|gtimg\.com|qq\.com|qlogo\.cn)$/.test(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.port
    ) {
      url.protocol = 'https:'
      return url.href
    }
  } catch {
    // The API also uses absent or non-URL fields for unavailable media.
  }
  return ''
}

function mobileMedia(post) {
  const pictures = list(post?.cell_pic?.picdata?.pic ?? post?.pic?.picdata?.pic)
    .map((picture) => {
      const sizes = list(picture.photourl)
        .map((size) => ({
          url: mediaUrl(size?.url),
          width: Number(size?.width) || 0,
          height: Number(size?.height) || 0
        }))
        .filter((size) => size.url)
        .sort((a, b) => b.width * b.height - a.width * a.height)
      if (!sizes.length) return null
      const { url, width, height } = sizes[0]
      return { type: 'image', url, origin: url, thumb: sizes.at(-1).url, width, height }
    })
    .filter(Boolean)
  const video = post.cell_video || post.video
  const playback = list(video?.videourls)
    .map((entry) => mediaUrl(entry?.url ?? entry))
    .find(Boolean)
  const cover = list(video?.coverurl)
    .map((entry) => mediaUrl(entry?.url ?? entry))
    .find(Boolean)
  if (playback)
    pictures.push({
      type: 'video',
      is_video: true,
      url: playback,
      origin: playback,
      pre: playback,
      thumb: cover || ''
    })
  return pictures
}

function mobileOriginal(post, actionUrl) {
  const user = userFrom(post?.cell_userinfo || post?.userinfo)
  const appid = Number(post?.cell_comm?.appid || post?.comm?.appid) || 0
  const ref = interactionPostReference({
    url: actionUrl,
    owner: user.uin,
    id: post?.cell_id?.cellid || post?.id?.cellid,
    appid
  })
  return {
    ...ref,
    name: user.name,
    time: timestamp(post?.cell_comm?.time || post?.comm?.time),
    content: text(post?.cell_summary?.summary || post?.summary?.summary),
    media: mobileMedia(post),
    appid
  }
}

function mobileRecord({ source, original, actor, kind, time, content, eventId, key, appid }) {
  if (!kind || !actor.uin) return null
  const target = postTypes[original.appid || appid] || '动态'
  const actionVerb = verbs[kind]
  return {
    tid: JSON.stringify([source, kind, actor.uin, key || original.key, eventId, time, content]),
    ...actor,
    abstime: time,
    actionText: kind === 'mention' ? `在这条${target}中提到了你` : `${actionVerb}这条${target}`,
    actionVerb,
    actionTarget: target,
    appType: interactionTypes[kind],
    contentText: original.content,
    media: original.media,
    interaction: { kind, source, original, text: content, eventId }
  }
}

export function normalizeMobileInteractions(raw, stream = 1) {
  if (!raw || typeof raw !== 'object') return []
  const source = stream === 1 ? 'mobile' : 'mobilePosts'
  // Ordinary posts can include explicitly identified participants and comment threads.
  if (!raw.original) {
    if (stream !== 2) return []
    const original = mobileOriginal(raw, raw.comm?.actionurl)
    if (!original.key) return []
    const commentRow = (row, kind) =>
      mobileRecord({
        source,
        original,
        kind,
        actor: userFrom(row?.user || row?.userinfo),
        time: timestamp(row?.date || row?.time),
        content: text(row?.content),
        eventId: identifier(row?.commentid || row?.replyid)
      })
    const reactions = list(raw.like?.likemans).map((row) =>
      mobileRecord({
        source,
        original,
        kind: 'like',
        actor: userFrom(row),
        time: timestamp(row?.time),
        content: '',
        eventId: ''
      })
    )
    const comments = list(raw.comment?.comments).flatMap((row) => [
      commentRow(row, 'comment'),
      ...list(row?.replys).map((reply) => commentRow(reply, 'reply'))
    ])
    return [...reactions, ...comments].filter(Boolean)
  }
  const heading = text(raw.title?.title || raw.title)
  const kind = interactionKindFromText(heading)
  const comment = raw.comment?.main_comment
  const original = mobileOriginal(raw.original, raw.title?.titleurl || raw.comm?.actionurl)
  const record = mobileRecord({
    source,
    original,
    kind,
    actor: userFrom(raw.userinfo),
    time: timestamp(raw.comm?.time || comment?.date),
    content: kind === 'like' ? '' : text(comment?.content || raw.summary?.summary),
    eventId: identifier(comment?.commentid || comment?.replyid),
    key: typeof raw.comm?.feedskey === 'string' ? raw.comm.feedskey : '',
    appid: Number(raw.comm?.appid)
  })
  return record ? [record] : []
}

const plainEventText = (record) => text(record.interaction?.text).replace(/\s+/g, ' ')
const comparableKey = (record) => {
  const { kind, original } = record.interaction || {}
  return kind && original?.key && account(record.uin)
    ? JSON.stringify([kind, original.key, account(record.uin)])
    : ''
}

function sameInteraction(left, right) {
  const a = left.interaction,
    b = right.interaction
  if (a.eventId && b.eventId) return a.eventId === b.eventId
  const like = a.kind === 'like'
  if (!like && (!plainEventText(left) || plainEventText(left) !== plainEventText(right)))
    return false
  if (!left.abstime || !right.abstime) return like
  if (left.abstime === right.abstime) return true
  return a.source !== b.source && Math.abs(left.abstime - right.abstime) <= 120
}

function combine(previous, incoming) {
  const a = previous.interaction,
    b = incoming.interaction
  const knownFields = Object.fromEntries(
    Object.entries(b.original || {}).filter(
      ([, value]) => value && (!Array.isArray(value) || value.length)
    )
  )
  const original = { ...a.original, ...knownFields }
  if ((a.original?.media?.length || 0) > (original.media?.length || 0))
    original.media = a.original.media
  if ((a.original?.content?.length || 0) > (original.content?.length || 0))
    original.content = a.original.content
  return {
    ...previous,
    name: previous.name || incoming.name,
    avatar: previous.avatar || incoming.avatar,
    abstime: previous.abstime || incoming.abstime,
    contentText: original.content || previous.contentText || incoming.contentText,
    media: original.media || [],
    interaction: { ...a, original, eventId: a.eventId || b.eventId, text: a.text || b.text }
  }
}

export function mergeInteractionFeeds(previous, next) {
  const records = [...previous]
  const byId = new Map()
  const byTarget = new Map()
  const index = (record, position) => {
    byId.set(record.tid, position)
    const target = comparableKey(record)
    if (target) {
      if (!byTarget.has(target)) byTarget.set(target, new Set())
      byTarget.get(target).add(position)
    }
  }
  records.forEach(index)
  for (const record of next) {
    const target = comparableKey(record)
    const position =
      byId.get(record.tid) ??
      [...(byTarget.get(target) || [])].find((i) => sameInteraction(records[i], record))
    if (position === undefined) {
      index(record, records.length)
      records.push(record)
    } else if (records[position].interaction && record.interaction) {
      records[position] = combine(records[position], record)
      index(record, position)
      index(records[position], position)
    }
  }
  return records.sort((a, b) => Number(b.abstime || 0) - Number(a.abstime || 0))
}
