import { qzoneText } from './qzone-text.mjs'
import { groupFileLoginRequired } from './group-file.mjs'
import { readQzoneResponseCode, readQzoneResponseMessage } from './qzone-read-response.js'

const number = (value) => Math.max(0, Number(value) || 0)
const label = (value) => (['number', 'string'].includes(typeof value) ? String(value).trim() : '')
const mediaUrl = (value) => {
  try {
    const url = new URL(value)
    if (
      /^https?:$/.test(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.port &&
      /\.(qq\.com|qpic\.cn|gtimg\.cn)$/.test(url.hostname)
    ) {
      url.protocol = 'https:'
      return url.href
    }
  } catch {
    return ''
  }
  return ''
}

const qqId = (value) => {
  const id = label(value).replace(/^o/, '')
  return /^[1-9]\d{4,11}$/.test(id) ? id : ''
}

export const isGroupAlbumId = (value) =>
  typeof value === 'string' && /^[\w.*!-]{1,128}$/.test(value)

export function normalizeMemberProfiles(body, start = 0) {
  if ([1, 2].includes(Number(body?.ec))) return { ...groupFileLoginRequired }
  if (body?.ec == null || Number(body.ec) !== 0 || !Array.isArray(body.mems))
    return { code: -1, message: '暂无可用的群成员资料' }
  const items = body.mems.flatMap((m) => {
    const uin = qqId(m?.uin)
    if (!uin) return []
    const years = Number(m.qage)
    const joined = Number(m.join_time)
    return [
      {
        uin,
        ...(m.qage != null &&
          m.qage !== '' &&
          Number.isInteger(years) &&
          years >= 0 &&
          years < 100 && { qqAge: years }),
        ...(Number.isSafeInteger(joined) &&
          joined > 946684800 &&
          joined <= Date.now() / 1000 && { joined })
      }
    ]
  })
  const next = start + body.mems.length
  return {
    code: 0,
    data: {
      items,
      next,
      hasMore: body.mems.length > 0 && next < Number(body.search_count || body.count)
    }
  }
}

const noticeText = (value) => qzoneText(label(value)).trim()
export function normalizeNotices(body, start = 0, self = '') {
  if ([1, 2].includes(Number(body?.ec)))
    return { ...groupFileLoginRequired, message: '群公告验证已过期，请重新验证。' }
  if (Number(body?.ec) === 13) return { code: 13, message: '当前账号没有查看此群公告的权限' }
  if (
    body?.ec == null ||
    Number(body.ec) !== 0 ||
    [body.feeds, body.inst].some((x) => x != null && !Array.isArray(x)) ||
    (![body.feeds, body.inst].some(Array.isArray) &&
      !(
        Number(body.sta) === 1 ||
        (body.total != null && Number(body.total) === 0) ||
        body.feeds === null
      ))
  ) {
    return { code: -1, message: '暂时无法读取群公告，请稍后重试' }
  }
  const feeds = Array.isArray(body.feeds) ? body.feeds : []
  const extras = !start && Array.isArray(body.inst) ? body.inst : []
  const notices = new Map()
  for (const row of [...extras, ...feeds]) {
    const id = label(row?.fid)
    if (!id || notices.has(id)) continue
    const uin = qqId(row.u)
    const msg = row.msg || {}
    const photos = (Array.isArray(msg.pics) ? msg.pics : []).flatMap((pic) => {
      const key = label(pic?.id)
      if (!/^[\w-]{1,256}$/.test(key)) return []
      const url = 'https://gdynamic.qpic.cn/gdynamic/' + key + '/628'
      return [{ id: key, url, pre: url, uploadtime: number(row.pubt) }]
    })
    const title = noticeText(msg.title)
    const text = noticeText(msg.text || msg.text_face)
    if (!title && !text && !photos.length) continue
    const confirm = Number(row.settings?.confirm_required) > 0
    const admin = Number(body.role) > 1
    const readCount =
      row.read_num != null &&
      row.read_num !== '' &&
      Number.isSafeInteger(Number(row.read_num)) &&
      Number(row.read_num) >= 0
        ? Number(row.read_num)
        : null
    notices.set(id, {
      id,
      uin,
      author: noticeText(body.ui?.[uin]?.n),
      time: number(row.pubt),
      title,
      text: text === title ? '' : text,
      photos,
      pinned: Number(row.pinned) === 1,
      toNew: Number(row.type) === 20 || Number(row.tonew) === 1,
      confirm,
      readLabel: admin
        ? confirm && Number(row.is_all_confirm) > 0
          ? '全部已确认'
          : readCount == null
            ? ''
            : readCount + (confirm ? ' 人已确认' : ' 人已读')
        : confirm && (row.is_read != null || (uin && uin === self))
          ? Number(row.is_read) > 0 || (uin && uin === self)
            ? '已确认'
            : '待确认'
          : row.is_read != null
            ? Number(row.is_read) > 0
              ? '已读'
              : '未读'
            : ''
    })
  }
  if (!notices.size && (extras.length || feeds.length))
    return { code: -1, message: '暂未识别公告内容，请稍后重试' }
  const next = start + feeds.length
  const cursor = Number(body.next_index)
  const hasMore = feeds.length > 0 && !(Number(body.sta) && cursor >= 0)
  return {
    code: 0,
    data: {
      items: [...notices.values()].sort(
        (a, b) => Number(b.pinned) - Number(a.pinned) || b.time - a.time
      ),
      next,
      hasMore,
      cursor: Number.isSafeInteger(cursor) && cursor ? String(cursor) : ''
    }
  }
}

function photoItem(p) {
  const sizes = p.photourl || {}
  const raw = mediaUrl(sizes[0]?.url) || mediaUrl(sizes[14]?.url) || mediaUrl(p.rawurl)
  const preview = mediaUrl(sizes[11]?.url) || mediaUrl(sizes[2]?.url) || mediaUrl(sizes[3]?.url)
  const url = mediaUrl(sizes[1]?.url) || mediaUrl(p.burl) || mediaUrl(p.url) || raw || preview
  const pre = preview || url
  const id = label(p.realLloc || p.lloc || p.id || p.sloc)
  const time = number(p.uUploadTime || p.uploadtime)
  const video = Number(p.videoflag) > 0
  const videoUrl = mediaUrl(p.videodata?.videourl || p.videourl)
  return {
    id,
    lloc: id,
    picKey: id,
    sloc: p.sloc,
    url,
    pre,
    raw,
    name: label(p.picname || p.name),
    batchId: label(p.batchid),
    desc: label(p.desc),
    uploadtime: time,
    modifytime: time,
    width: number(p.origin_width || sizes[1]?.width),
    height: number(p.origin_height || sizes[1]?.height),
    size: number(p.origin_size),
    is_video: video,
    video_download_url: videoUrl,
    owner: qqId(p.uploadUin) || qqId(p.pic_host_nick?.uin),
    ownername: label(p.pic_host_nick?.nick || p.pic_host_nick),
    commentNum: number(p.commentcount),
    praiseNum: number(p.likecount)
  }
}

const person = (user) => ({ uin: qqId(user?.uin), name: label(user?.nickname) })
const list = (items) => (Array.isArray(items) ? items.filter(Boolean) : [])

function commentItem(item) {
  return {
    ...person(item.user),
    id: label(item.commentid || item.replyid),
    text: label(item.content),
    publishedAt: number(item.date)
  }
}

function feedItem(entry, related) {
  const cells = entry.singlefeed || {}
  const user = cells[1]?.user
  // 与我相关的外层是点赞或评论，原相册和照片在转引的动态中。
  const original = related && cells[14]?.original_data
  const album = original?.[5] || cells[5]
  const time = number(entry.time || cells[0]?.time)
  const interaction = original ? (cells[3] ? 'comment' : 'like') : ''
  const albumId = label(album?.albumid || original?.[2]?.cellid)
  const text = original ? label(cells[4]?.summary) : label(album?.desc || cells[9]?.remark)
  const likers = list(cells[11]?.likemans).map((like) => person(like.user))
  const comments = list(cells[10]?.commments ?? cells[10]?.comments)
  const eventKey = cells[2]?.subid || original?.[2]?.subid || albumId
  return {
    id:
      label(entry.feedskey || cells[0]?.feedskey) ||
      (eventKey ? [eventKey, time, user?.uin, interaction].join('-') : ''),
    time,
    interaction,
    author: label(user?.nickname),
    uin: qqId(user?.uin),
    albumName: label(album?.albumname),
    albumId,
    count: number(album?.uploadnum),
    total: number(album?.albumnum),
    text,
    photos: Array.isArray(album?.picdata)
      ? album.picdata
          .filter(Boolean)
          .map(photoItem)
          .filter((p) => p.pre)
      : [],
    likes: Math.max(number(cells[11]?.num), likers.length),
    comments: Math.max(number(cells[10]?.num ?? cells[30]?.data_num), comments.length),
    likers,
    inlineComments: comments.map((comment) => ({
      ...commentItem(comment),
      expectedReplyCount: number(comment.replynum),
      responses: list(comment.replys).map(commentItem)
    }))
  }
}

const failure = (message, code = -1) => ({ code, message })

export function normalizeGroupPage(body, { section, groupId, albumId, start = 0, cursor = '' }) {
  const files = section === 'files'
  const code = files ? Number(body?.ec ?? -1) : readQzoneResponseCode(body)
  if (!Number.isFinite(code)) return failure('腾讯没有返回有效的群内容，请刷新重试')
  if (files && code) {
    const reason = label(body?.em) || readQzoneResponseMessage(body)
    if (/login|log[ _-]?in|登录|登陆|session.*expired/i.test(reason))
      return { ...groupFileLoginRequired }
    if (/权限|无权|非群成员|denied|permission/i.test(reason))
      return failure('当前账号无权查看这个群的文件', code)
    return failure('群文件暂时无法读取，请稍后重试', code)
  }
  if (code)
    return failure(readQzoneResponseMessage(body, body?.data) || 'QQ 空间暂时无法读取这个群', code)
  const data = files ? body : body?.data
  let rows, total, transform, albumInfo
  if (files) {
    rows = data.file_list ?? (data.next_index === 0 || data.total_cnt === 0 ? [] : null)
    total = data.total_cnt
    transform = (f) => ({
      id: label(f.id),
      name: label(f.name),
      folder: Number(f.type) === 2,
      expires: number(f.dead_time),
      downloads: f.download_times == null ? null : number(f.download_times),
      size: number(f.size),
      owner: label(f.owner_name),
      ownerUin: qqId(f.owner_uin),
      time: number(f.modify_time || f.create_time)
    })
  } else if (['recyclePhotos', 'recycleAlbums', 'deletions'].includes(section)) {
    const status = readQzoneResponseCode(data)
    if (status)
      return failure(
        readQzoneResponseMessage(data, body) || '无法读取群回收站，请检查群权限',
        status
      )
    total = data.total
    if (section === 'deletions') {
      // 删除记录是独立的单次查询，不能用标题把操作者与回收站的上传人关联。
      rows = data.delmes ?? (number(data.total) === 0 ? [] : null)
      total = rows?.length
      transform = (entry, index) => ({
        id: 'deletion-' + index,
        kind: { 1: '相册', 2: '影像' }[Number(entry.type)] || '内容',
        title: label(entry.title),
        uin: qqId(entry.nick_uin),
        name: label(entry.nick_name),
        time: number(entry.deltime)
      })
    } else if (section === 'recycleAlbums') {
      rows = data.album
      transform = (a) => ({
        id: label(a.id),
        name: label(a.title) || '未命名相册',
        cover: mediaUrl(a.coverurl),
        total: number(a.photocnt),
        desc: label(a.desc),
        creator: qqId(a.createuin)
      })
    } else {
      rows = data.photos
      transform = (p) => {
        const photo = photoItem(p)
        return {
          ...photo,
          pre: mediaUrl(p.url) || photo.pre,
          width: number(p.bwidth),
          height: number(p.bheight),
          owner: qqId(p.owner),
          ownername: label(p.ownername),
          commentNum: number(p.commentcnt)
        }
      }
    }
    if (rows == null && (Number(data.total) === 0 || (data.total == null && data.ret === 0)))
      rows = []
  } else if (section === 'albums') {
    rows = data?.all_album_list_data
    transform = (entry) => {
      const a = entry.singlefeed?.[5] || {}
      return {
        id: label(a.albumid),
        name: label(a.albumname) || '未命名相册',
        total: number(a.albumnum),
        cover: photoItem(a.picdata?.[0] || {}).pre,
        modifytime: number(a.lastupdatetime),
        desc: label(a.desc)
      }
    }
  } else if (section === 'photos') {
    const info = data?.albuminfo
    if (
      (info?.qunid && String(info.qunid) !== groupId) ||
      (albumId && info?.albumid && String(info.albumid) !== albumId)
    )
      return failure('群相册信息不匹配，请刷新')
    total = data?.albuminfo?.total
    rows = data?.photolist ?? (total === 0 ? [] : null)
    transform = photoItem
  } else {
    const status = readQzoneResponseCode(data)
    if (status) return failure(readQzoneResponseMessage(data, body) || '暂时无法读取群动态', status)
    rows = data?.all_feeds_data
    transform = (entry) => feedItem(entry, section === 'related')
  }
  if (!Array.isArray(rows) || rows.some((row) => !row || typeof row !== 'object'))
    return failure('腾讯没有返回完整的群内容，请刷新重试')
  const items = rows.map(transform)
  if (items.some((item) => !item.id)) return failure('群内容缺少标识，请刷新重试')
  if (section === 'photos' && !start && data.albuminfo) {
    // 列表中的封面上传人不一定是创建人，只有照片页的 albuminfo 能确定归属。
    const info = data.albuminfo
    const creator = qqId(info.createUin)
    albumInfo = {
      creator,
      creatorName: creator
        ? items.find((item) => item.owner === creator && item.ownername)?.ownername || ''
        : '',
      createdAt: number(info.createtime),
      lastuploadtime: number(info.lastuploadtime),
      ...(label(info.name) && { name: label(info.name) }),
      ...(label(info.desc) && { desc: label(info.desc) })
    }
  }
  const next = files ? number(data.next_index) : start + rows.length
  const token = label(data.attach_info)
  let hasMore =
    section === 'deletions'
      ? false
      : files
        ? next > start && (total == null || next < total)
        : data.hasmore != null
          ? Number(data.hasmore) === 1
          : next < total
  const emptyFeed = !rows.length && (section === 'feeds' || section === 'related')
  if (emptyFeed && ((token === cursor && token) || (!token && data.auto_load === 0)))
    hasMore = false
  if (hasMore && ((!rows.length && !(emptyFeed && token)) || (token && token === cursor)))
    return failure('分页没有继续，请刷新后重试')
  // 群文件的 total_cnt 可能包含子目录，后续页还会省略此字段。
  // 当前目录以 next_index 翻到末页为准，不能把全群数量或页游标当作本目录总数。
  if (files && next && next <= start) return failure('群文件分页没有继续，请刷新后重试')
  const count = files ? (hasMore ? null : start + items.length) : number(total ?? next)
  return {
    code: 0,
    data: { items, total: count, next, cursor: token, hasMore, ...(albumInfo && { albumInfo }) }
  }
}

// 空页仍可能指向更早的动态。只多读一页，避免连续空页一直触发加载。
export async function readGroupFeedPage(payload, read) {
  const page = await read(payload)
  if (page.code || page.data.items.length || !page.data.hasMore) return page
  const next = await read({ ...payload, cursor: page.data.cursor })
  if (next.code || next.data.items.length) return next
  return { ...next, data: { ...next.data, hasMore: false } }
}

// 每次浏览或整册下载独立维护分页进度。
export function createGroupPhotoReader({ groupId, albumId }, request) {
  let cursor = ''
  let next = 0
  const seen = new Set()
  return async (start) => {
    if (start !== 0 && start !== next) throw new Error('群相册分页已变化，请刷新相册')
    const { code, data, message } = await request({
      groupId,
      albumId,
      section: 'photos',
      start,
      cursor: start ? cursor : ''
    })
    if (code || !Array.isArray(data?.items)) throw new Error(message || '群相册读取失败')
    if (!start) seen.clear()
    const photos = data.items.filter((photo) => {
      if (!photo.id || seen.has(photo.id)) return false
      seen.add(photo.id)
      return true
    })
    if (!photos.length && data.hasMore) throw new Error('群相册未返回新照片，请重新加载')
    cursor = data.cursor
    next = data.next
    return {
      code: 0,
      data: {
        photoList: photos,
        albumInfo: data.albumInfo,
        totalInAlbum: data.total,
        nextPageStart: next,
        hasMore: data.hasMore,
        requestedCount: data.items.length
      }
    }
  }
}
