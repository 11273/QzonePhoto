import { extractJSONFromCallback, getGTK, parseObjectLiteral } from '@main/api/utils/helpers'
import request from '@main/api/utils/request'
import axios from 'axios'
import { parseSetCookie } from '@main/utils'
import { buildPhotoDeleteCodelist, normalizeAlbumPrivacy } from '@shared/photo-delete'
import { buildQzoneBlogListParams } from '@shared/qzone-blog-query'
import {
  isEmptyQzoneMobileInteractionPage,
  isValidQzoneAlbumListResponse,
  normalizeQzoneReadResponse
} from '@shared/qzone-read-response'

// Extract raw QQ number from cookie uin (strip "o" prefix)
const rawUin = (uin) => String(uin).replace(/^o/, '')

const cleanArray = (items) => (Array.isArray(items) ? items : []).filter(Boolean)
const isRecord = (value) => Boolean(value && typeof value === 'object' && !Array.isArray(value))
const responseCode = (...values) => {
  const candidates = values
    .flatMap((value) =>
      isRecord(value)
        ? [value.code, value.ret, value.subcode, value.errno, value.errorCode]
        : [value]
    )
    .filter((value) => value !== undefined && value !== null && value !== '')
  const failed = candidates.find((value) => Number.isFinite(Number(value)) && Number(value) !== 0)
  if (failed !== undefined) return Number(failed)
  const successful = candidates.find((value) => Number.isFinite(Number(value)))
  return successful === undefined ? 0 : Number(successful)
}
const responseMessage = (...values) =>
  values
    .flatMap((value) =>
      isRecord(value)
        ? [
            value.message,
            value.msg,
            value.retmsg,
            value.errmsg,
            value.err,
            value.reason,
            value.detail,
            value.error_description,
            value.errorMessage,
            value.protect_content,
            value.protectContent
          ]
        : []
    )
    .find((value) => typeof value === 'string' && value.trim()) || ''
const invalidContentResponse = (label) => ({
  code: -1,
  message: `QQ 空间返回的${label}数据不完整`
})

const hasMoreFlag = (value) => {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value === 'string') return ['1', 'true', 'yes'].includes(value.trim().toLowerCase())
  return false
}

const extractHomeModuleData = (html = '') => {
  const match = String(html).match(/var\s+_feedsdata\s*=\s*({[\s\S]*?})\s*;\s*(?:for\s*\(|if\s*\()/)
  return parseObjectLiteral(match?.[1])
}

const extractHomeFeedBlocks = (html = '') => {
  const source = String(html || '')
  const blocks = []
  const startPattern = /<li\b[^>]*class=(["'])[^"']*\bf-single\b[^"']*\1[^>]*>/gi
  let match
  while ((match = startPattern.exec(source))) {
    const start = match.index
    const next = source
      .slice(startPattern.lastIndex)
      .search(/<li\b[^>]*class=(["'])[^"']*\bf-single\b[^"']*\1[^>]*>/i)
    const end =
      next >= 0 ? startPattern.lastIndex + next : source.indexOf('</ul>', startPattern.lastIndex)
    if (end > start) blocks.push(source.slice(start, end))
  }
  return blocks
}

const attachHomeFeedHtml = (feeds, html = '') => {
  const blocks = extractHomeFeedBlocks(html)
  if (!blocks.length) return feeds
  const used = new Set()
  return feeds.map((feed, index) => {
    const key = String(feed?.key || '')
    const idPart = `${feed?.uin || ''}_${feed?.appid || ''}_${feed?.typeid || ''}_${feed?.abstime || ''}_${feed?.feedno || ''}`
    let blockIndex = blocks.findIndex((block, blockIdx) => {
      if (used.has(blockIdx)) return false
      return (key && block.includes(`data-key="${key}"`)) || (idPart && block.includes(idPart))
    })
    if (blockIndex < 0 && !used.has(index)) blockIndex = index
    if (blockIndex >= 0 && blocks[blockIndex]) {
      used.add(blockIndex)
      return { ...feed, html: feed.html || blocks[blockIndex] }
    }
    return feed
  })
}

const normalizeHomeFeedsPayload = (payload, html = '', fallbackPager = {}) => {
  const start = Number(fallbackPager.start || 0)
  const count = Number(fallbackPager.count || 10)
  if (!isRecord(payload)) {
    return {
      ...invalidContentResponse('主页动态'),
      hasMore: false,
      pager: { start, count },
      feeds: []
    }
  }
  const body = payload
  const code = responseCode(body)
  const data = isRecord(body.data) ? body.data : null
  if (code !== 0 || !data) {
    return {
      ...(data ? {} : invalidContentResponse('主页动态')),
      code: code !== 0 ? code : -1,
      message:
        responseMessage(body, data) || (data ? '' : invalidContentResponse('主页动态').message),
      hasMore: false,
      pager: { start, count },
      feeds: []
    }
  }
  const main = data.main || {}
  const feeds = cleanArray([
    ...cleanArray(data.host_data),
    ...cleanArray(data.firstpage_data),
    ...cleanArray(data.friend_data),
    ...cleanArray(data.about_data),
    ...cleanArray(data.data)
  ])
  const withHtml = attachHomeFeedHtml(feeds, html)
  const nextOffset = Number(main.offset)
  const hasMore = hasMoreFlag(main.hasMoreFeeds) || hasMoreFlag(main.hasMoreFeeds_0)
  return {
    code,
    message: responseMessage(body, data),
    hasMore,
    pager: {
      start:
        Number.isFinite(nextOffset) && nextOffset > start
          ? nextOffset
          : start + Math.max(withHtml.length, hasMore ? count : 0),
      count
    },
    feeds: withHtml
  }
}

const homeHtmlErrorMessage = (html = '') => {
  const text = String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
  if (/主人设置了保密|没有权限|无权|访问受限|仅主人|权限/.test(text)) {
    return '对不起，主人设置了保密，您没有权限查看'
  }
  if (/登录|请先登录|未登录/.test(text)) return '登录态已失效，请重新登录'
  return '主页响应解析失败'
}

/**
 * 获取相册列表
 * @param uin qq
 * @param p_skey 登录后有
 * @param hostUin 主人QQ
 * @param pageStart 分页起始位置
 * @param pageNum 每页数量
 * @param mode 模式 (2=normal普通模式, 3=class分类模式, 4=oneClass单个分类模式)
 * @param classId 分类ID (mode=4时需要)
 * @returns
 */
export async function fcg_list_album_v3(
  uin,
  p_skey,
  hostUin,
  pageStart,
  pageNum,
  mode = null,
  classId = null
) {
  const url = 'https://user.qzone.qq.com/proxy/domain/photo.qzone.qq.com/fcgi-bin/fcg_list_album_v3'
  const params = {
    hostUin,
    uin: rawUin(uin),
    appid: 4,
    pageStart,
    pageNum,
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    // 由于网页调整视图会同步干扰数据，这里需要强制指定模式 3，但是 3 会导致数据获取不全，所以需要指定 needUserInfo
    mode: mode || 3,
    needUserInfo: 1,
    //最新创建在前
    sortOrder: 1
  }

  // 添加classId参数 (单个分类模式时)
  if (classId !== null) {
    params.classId = classId
  }

  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`
    }
  })
  return normalizeQzoneReadResponse(response.data, {
    label: '相册列表',
    // mode=4（单分类分页）使用扁平 albumList，不再返回两种首屏列表字段。
    isValid: isValidQzoneAlbumListResponse
  })
}

/**
 * 获取相册中的照片
 * @param {object} opts - 额外选项
 * @param {string} opts.question - 相册问题（priv=5 时需要）
 * @param {string} opts.answer - MD5 后的答案
 * @param {string} opts.qq_photo_key - 已有的 qq_photo_key，回带给服务端以保持稳定 key（否则服务端会每次下发一次性临时 key，与图片签名 URL 严格绑定，导致跨分页无法复用）
 */
export async function cgi_list_photo(uin, p_skey, hostUin, pageStart, pageNum, topicId, opts = {}) {
  const url = 'https://h5.qzone.qq.com/proxy/domain/photo.qzone.qq.com/fcgi-bin/cgi_list_photo'
  const params = {
    hostUin,
    uin: rawUin(uin),
    appid: 4,
    pageStart,
    pageNum,
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    g_tk: getGTK(p_skey),
    topicId
  }
  // 支持回答问题访问（priv=5）和密码访问（priv=2）
  if (opts.question !== undefined) params.question = opts.question
  if (opts.answer !== undefined) params.answer = opts.answer

  // 模拟 Qzone 网页的请求签名：带 Referer/Origin + 已有的 qq_photo_key，
  // 让服务端返回稳定 key；否则每次会下发新的一次性签名 key。
  const cookieParts = [`uin=${uin}`, `p_skey=${p_skey}`]
  if (opts.qq_photo_key) cookieParts.push(`qq_photo_key=${opts.qq_photo_key}`)

  const response = await request.get(url, {
    params,
    headers: {
      Cookie: cookieParts.join(';'),
      Referer: 'https://user.qzone.qq.com/',
      Origin: 'https://user.qzone.qq.com'
    }
  })

  // 提取 set-cookie 中的 qq_photo_key
  let qq_photo_key = null
  const setCookieHeader = response.headers?.['set-cookie']
  if (setCookieHeader) {
    const cookies = parseSetCookie(setCookieHeader)
    qq_photo_key = cookies['qq_photo_key'] || null
  }

  return { data: response.data, qq_photo_key }
}

/**
 * 获取照片浮层视图列表
 * @param uin qq
 * @param p_skey 登录后有
 * @param hostUin 主人QQ
 * @param topicId 相册ID
 * @param picKey 照片Key
 * @param cmtNum 评论数量
 * @param isFirst 是否首次
 * @param postNum 帖子数量
 * @returns
 */
export async function cgi_floatview_photo_list_v2(
  uin,
  p_skey,
  hostUin,
  topicId,
  picKey,
  cmtNum = 10,
  isFirst = 1,
  postNum = 18
) {
  const url =
    'https://user.qzone.qq.com/proxy/domain/photo.qzone.qq.com/fcgi-bin/cgi_floatview_photo_list_v2'
  const params = {
    g_tk: getGTK(p_skey),
    topicId,
    picKey,
    cmtNum,
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    uin: rawUin(uin),
    hostUin,
    appid: 4,
    isFirst,
    postNum
  }
  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`
    }
  })
  return normalizeQzoneReadResponse(response.data, {
    label: '照片详情',
    isValid: (body) => isRecord(body?.data) && Array.isArray(body.data.photos)
  })
}

/**
 * 获取视频数据
 * @param uin qq
 * @param p_skey 登录后有
 * @param hostUin 主人QQ
 * @param getMethod 获取方法
 * @param start 开始位置
 * @param count 获取数量
 * @param need_old 是否需要旧数据
 * @param getUserInfo 是否获取用户信息
 * @returns
 */
export async function cgi_video_get_data(
  uin,
  p_skey,
  hostUin,
  getMethod = 2,
  start = 0,
  count = 20,
  need_old = 1,
  getUserInfo = 1
) {
  const url = 'https://user.qzone.qq.com/proxy/domain/taotao.qq.com/cgi-bin/video_get_data'
  const params = {
    g_tk: getGTK(p_skey),
    uin: rawUin(uin),
    hostUin,
    appid: 4,
    getMethod,
    start,
    count,
    need_old,
    getUserInfo,
    inCharset: 'utf-8',
    outCharset: 'utf-8'
  }
  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`
    }
  })
  return normalizeQzoneReadResponse(response.data, {
    label: '视频列表',
    isValid: (body) => {
      const data = body?.data
      if (!isRecord(data)) return false
      if (Array.isArray(data.Videos) || Array.isArray(data.videos)) return true
      return Number(data.total ?? data.Total ?? data.videoCount) === 0
    },
    normalize: (body) => ({
      ...body,
      data: {
        ...body.data,
        Videos: cleanArray(body.data.Videos ?? body.data.videos)
      }
    })
  })
}

/**
 * 删除照片
 * @param uin qq
 * @param p_skey 登录后有
 * @param hostUin 主人QQ
 * @param albumId 相册ID
 * @param photoData 照片数据数组，每个元素包含 {id, modifytime}
 * @param albumName 相册名称
 * @param priv 权限
 * @returns
 */
export async function cgi_delpic_multi_v2(
  uin,
  p_skey,
  hostUin,
  albumId,
  photoData,
  albumName = 'undefined',
  priv = 3
) {
  const url =
    'https://user.qzone.qq.com/proxy/domain/photo.qzone.qq.com/cgi-bin/common/cgi_delpic_multi_v2'

  const albumPriv = normalizeAlbumPrivacy(priv)
  const codelist = buildPhotoDeleteCodelist(photoData, albumPriv)

  // ismultiup 是照片数量对应的0字符串
  const ismultiup = '0'.repeat(photoData.length)

  const data = {
    qzreferrer: `https://user.qzone.qq.com/${hostUin}`,
    albumid: albumId,
    nvip: '1',
    bgid: 'undefined',
    tpid: 'undefined',
    priv: albumPriv.toString(),
    albumname: albumName,
    codelist: codelist,
    ismultiup: ismultiup,
    resetcover: '1',
    newcover: '',
    uin: rawUin(uin),
    hostUin: hostUin,
    plat: 'qzone',
    source: 'qzone',
    inCharset: 'utf-8',
    outCharset: 'utf-8'
  }

  const response = await request.post(url, data, {
    params: {
      g_tk: getGTK(p_skey)
    },
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: `uin=${uin};p_skey=${p_skey}`
    }
  })

  const parsed = extractJSONFromCallback(response.data)
  if (!parsed || typeof parsed !== 'object') throw new Error('删除照片响应格式异常')
  return Array.isArray(parsed.raw) && parsed.raw[0] ? parsed.raw[0] : parsed
}

/**
 * 获取QQ空间动态（说说）
 * @param uin qq
 * @param p_skey 登录后有
 * @param hostUin 主人QQ
 * @param begintime 开始时间戳（秒）
 * @param fuin 查看谁的动态（默认等于hostUin）
 * @returns
 */
export async function feeds2_html_picfeed_qqtab(uin, p_skey, hostUin, begintime = 0, fuin = null) {
  const url =
    'https://user.qzone.qq.com/proxy/domain/ic2.qzone.qq.com/cgi-bin/feeds/feeds2_html_picfeed_qqtab'
  const params = {
    g_tk: getGTK(p_skey),
    t: Date.now(),
    uin: rawUin(uin),
    hostUin,
    fuin: fuin || hostUin,
    appid: 4,
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    begintime
  }

  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`
    }
  })

  return normalizeQzoneReadResponse(response.data, {
    label: '照片动态',
    isValid: (body) => isRecord(body?.data) && Array.isArray(body.data.feeds)
  })
}

/**
 * 获取说说评论。
 * @param {string} uin 登录者
 * @param {string} p_skey    登录 skey
 * @param {object} feedRef   { topicId, hostUin, feedsType, start, num, sort }
 */
export async function emotion_cgi_ic_getcomments(uin, p_skey, feedRef = {}) {
  const { topicId, hostUin, feedsType = 8, start = 0, num = 20, sort = 1 } = feedRef
  if (!topicId || !hostUin) {
    return { code: -1, message: 'missing topicId/hostUin' }
  }
  const url =
    'https://user.qzone.qq.com/proxy/domain/taotao.qzone.qq.com/cgi-bin/emotion_cgi_ic_getcomments'
  const params = { g_tk: getGTK(p_skey) }
  const body = new URLSearchParams({
    topicId,
    hostUin: String(hostUin),
    uin: rawUin(uin),
    feedsType: String(feedsType),
    start: String(start),
    num: String(num),
    sort: String(sort),
    source: 'ic',
    format: 'fs',
    plat: 'qzone',
    ref: 'feeds',
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    paramstr: '1',
    isfakereq: '1',
    qzreferrer: `https://user.qzone.qq.com/${rawUin(uin)}/infocenter`
  })
  const response = await request.post(url, body.toString(), {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`,
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      Origin: 'https://user.qzone.qq.com',
      Referer: `https://user.qzone.qq.com/${rawUin(uin)}/infocenter`
    }
  })
  // axios interceptor 解 frameElement.callback 后：
  //   { ret, needVerify, err, msg, result: { feeds: <HTML>, ... } }
  const body2 = response.data
  if (!isRecord(body2)) {
    return { ...invalidContentResponse('评论'), feedsHtml: '' }
  }
  const code = responseCode(body2, body2.result)
  return {
    code,
    message: responseMessage(body2, body2.result, body2.data),
    feedsHtml: body2.result?.feeds || body2.data?.feeds || ''
  }
}

/** 读取一条动态的点赞者。unikey 只用于 QQ 空间官方点赞接口的查询参数。 */
export async function get_like_list_app(uin, p_skey, feedRef = {}) {
  const { hostUin, tid, appid, unikey, beginUin = '0', count = 60 } = feedRef
  const owner = rawUin(hostUin)
  const safeTid = String(tid || '')
  const suppliedKey = String(unikey || '').replace(/&amp;/g, '&')
  const key =
    suppliedKey ||
    (Number(appid) === 311 && /^\d+$/.test(owner) && /^[\w-]+$/.test(safeTid)
      ? `http://user.qzone.qq.com/${owner}/mood/${safeTid}`
      : '')
  if (!/^https?:\/\/user\.qzone\.qq\.com\/\d+\//i.test(key)) {
    return { code: -1, message: '缺少有效的动态标识', total: 0, likers: [] }
  }

  const queryCount = Math.min(60, Math.max(1, Number(count) || 60))
  const cursor = String(beginUin || '0')
  const response = await request.get(
    'https://user.qzone.qq.com/proxy/domain/users.qzone.qq.com/cgi-bin/likes/get_like_list_app',
    {
      params: {
        uin: rawUin(uin),
        unikey: key,
        begin_uin: cursor,
        query_count: queryCount,
        if_first_page: cursor === '0' ? 1 : 0,
        g_tk: getGTK(p_skey)
      },
      headers: {
        Cookie: `uin=${uin};p_skey=${p_skey}`,
        Referer: `https://user.qzone.qq.com/${owner}`
      }
    }
  )
  const body = response.data
  if (!isRecord(body)) {
    return {
      ...invalidContentResponse('点赞者'),
      total: 0,
      likers: [],
      nextCursor: cursor,
      hasMore: false
    }
  }
  const code = responseCode(body)
  const data = isRecord(body.data) ? body.data : {}
  const likers = cleanArray(data.like_uin_info)
    .map((item) => ({
      uin: String(item.fuin || item.uin || ''),
      name: String(item.nick || item.name || '').trim()
    }))
    .filter((item) => /^\d+$/.test(item.uin))
  return {
    code,
    message: responseMessage(body, data),
    total: Number(data.total_number ?? body.total_number ?? 0) || 0,
    likers,
    nextCursor: likers.at(-1)?.uin || cursor,
    hasMore: data.has_more ?? data.hasmore ?? data.is_more ?? null
  }
}

/** 说说评论与楼中楼回复的分页列表。 */
export async function emotion_cgi_getcmtreply_v6(uin, p_skey, feedRef = {}) {
  const { hostUin, tid, start = 0, num = 30 } = feedRef
  const owner = rawUin(hostUin)
  if (!/^\d+$/.test(owner) || !/^[\w-]+$/.test(String(tid || ''))) {
    return { code: -1, message: '缺少有效的说说标识', comments: [] }
  }
  const pageSize = Math.min(100, Math.max(1, Number(num) || 30))
  const response = await request.get(
    'https://user.qzone.qq.com/proxy/domain/taotao.qzone.qq.com/cgi-bin/emotion_cgi_getcmtreply_v6',
    {
      params: {
        need_private_comment: 1,
        uin: rawUin(uin),
        hostUin: owner,
        start: Math.max(0, Number(start) || 0),
        num: pageSize,
        order: 0,
        topicId: `${owner}_${tid}`,
        format: 'jsonp',
        inCharset: 'utf-8',
        outCharset: 'utf-8',
        ref: 'qzone',
        random: Math.random(),
        g_tk: getGTK(p_skey)
      },
      headers: {
        Cookie: `uin=${uin};p_skey=${p_skey}`,
        Referer: `https://user.qzone.qq.com/${owner}`
      }
    }
  )
  const body = response.data
  if (!isRecord(body)) {
    return { ...invalidContentResponse('评论'), comments: [], total: 0, hasMore: false }
  }
  const code = responseCode(body)
  const data = isRecord(body.data) ? body.data : {}
  const comments =
    [body.commentlist, body.comments, data.commentList, data.commentlist, data.comments].find(
      Array.isArray
    ) || []
  return {
    code,
    message: responseMessage(body, data),
    comments,
    total: Number(data.total ?? data.commentnum ?? body.total ?? 0) || 0,
    hasMore: data.hasMore ?? data.has_more ?? data.hasmore ?? null
  }
}

/**
 * 拉「好友动态」时间线（QQ 空间网页右上「动态」入口对应的接口）。
 *
 * 这个接口返回 `_Callback({...})` 包裹的 JS object literal —— 单引号、
 * unquoted key、嵌入大量 \x3C 转义的 HTML，统一由受限 JSON5 解析器处理，
 * 不执行响应中的 JavaScript。
 *
 * @param {string} uin    cookie uin (带 o 前缀)
 * @param {string} p_skey 登录 skey
 * @param {string} hostUin 浏览者自己的 QQ（feeds3 只看自己接收到的好友动态）
 * @param {object} pager   { pagenum, begintime, externparam, count }
 */
export async function feeds3_html_more(uin, p_skey, hostUin, pager = {}) {
  const {
    pagenum = 1,
    begintime = 0,
    externparam = 'undefined',
    count = 10,
    dayspac = 0,
    scope = 0
  } = pager
  const url =
    'https://user.qzone.qq.com/proxy/domain/ic2.qzone.qq.com/cgi-bin/feeds/feeds3_html_more'
  const params = {
    uin: hostUin || rawUin(uin),
    scope,
    view: 1,
    daylist: '',
    uinlist: '',
    gid: '',
    flag: 1,
    filter: 'all',
    applist: 'all',
    refresh: 0,
    aisortEndTime: 0,
    aisortOffset: 0,
    getAisort: 0,
    aisortBeginTime: 0,
    pagenum,
    externparam,
    firstGetGroup: 0,
    icServerTime: 0,
    mixnocache: 0,
    scene: 0,
    begintime: begintime || 'undefined',
    count,
    dayspac: dayspac || 'undefined',
    sidomain: 'qzonestyle.gtimg.cn',
    useutf8: 1,
    outputhtmlfeed: 1,
    rd: Math.random(),
    usertime: Date.now(),
    g_tk: getGTK(p_skey)
  }

  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`,
      Referer: `https://user.qzone.qq.com/${hostUin || rawUin(uin)}/infocenter`
    }
  })

  // axios 全局 interceptor 已经把 _Callback({...}) 解包成 object，并把
  // 内部 JS object literal 也 eval 过了。data 长这样：
  //   { code, subcode, message, data: { main: {...}, data: [...] } }
  const body = response.data
  if (!isRecord(body)) {
    return {
      ...invalidContentResponse('动态'),
      hasMore: false,
      pager: { pagenum, begintime: 0, externparam: '', dayspac: 0 },
      feeds: []
    }
  }
  const code = responseCode(body)
  const inner = isRecord(body.data) ? body.data : null
  if (code !== 0 || !inner) {
    return {
      ...(inner ? {} : invalidContentResponse('动态')),
      code: code !== 0 ? code : -1,
      message:
        responseMessage(body, inner) || (inner ? '' : invalidContentResponse('动态').message),
      hasMore: false,
      pager: { pagenum, begintime: 0, externparam: '', dayspac: 0 },
      feeds: []
    }
  }
  const main = inner.main || {}
  const list = Array.isArray(inner.data) ? inner.data : []

  return {
    code,
    message: responseMessage(body, inner),
    hasMore: hasMoreFlag(main.hasMoreFeeds),
    pager: {
      pagenum: Number.isFinite(Number(main.pagenum)) ? Number(main.pagenum) : pagenum + 1,
      begintime: Number.isFinite(Number(main.begintime)) ? Number(main.begintime) : 0,
      externparam: main.externparam ?? '',
      dayspac: Number.isFinite(Number(main.dayspac)) ? Number(main.dayspac) : 0
    },
    feeds: list
  }
}

/**
 * 拉「我的主页 / 好友主页」动态。
 *
 * 官方主页首屏不是 emotion_cgi_msglist_v6，而是先加载 feeds_html_module，
 * 响应里同时包含 _feedsdata 元数据和完整 feed HTML。后续分页走
 * feeds_html_act_all，并复用同一套 outputhtmlfeed 结构。
 */
export async function feeds_home_html(uin, p_skey, hostUin, pager = {}) {
  const { start = 0, count = 10 } = pager
  const loginUin = rawUin(uin)
  const targetUin = hostUin || loginUin

  if (!targetUin || !loginUin || !p_skey) {
    return { code: -1, message: '登录态缺失', hasMore: false, pager: { start, count }, feeds: [] }
  }

  if (Number(start) <= 0) {
    const url =
      'https://user.qzone.qq.com/proxy/domain/ic2.qzone.qq.com/cgi-bin/feeds/feeds_html_module'
    const params = {
      g_iframeUser: 1,
      i_uin: targetUin,
      i_login_uin: loginUin,
      mode: 4,
      previewV8: 1,
      style: 35,
      version: 8,
      needDelOpr: true,
      transparence: true,
      hideExtend: false,
      showcount: count,
      MORE_FEEDS_CGI: 'http://ic2.s8.qzone.qq.com/cgi-bin/feeds/feeds_html_act_all',
      refer: 2,
      paramstring: 'os-mac|100'
    }
    const response = await request.get(url, {
      params,
      headers: {
        Cookie: `uin=${uin};p_skey=${p_skey}`,
        Referer: `https://user.qzone.qq.com/${targetUin}/main`
      },
      responseType: 'text'
    })
    const html = String(response.data || '')
    const payload = extractHomeModuleData(html)
    if (!payload) {
      return {
        code: -1,
        message: homeHtmlErrorMessage(html),
        hasMore: false,
        pager: { start, count },
        feeds: []
      }
    }
    return normalizeHomeFeedsPayload(payload, html, { start, count })
  }

  const url =
    'https://user.qzone.qq.com/proxy/domain/ic2.qzone.qq.com/cgi-bin/feeds/feeds_html_act_all'
  const params = {
    uin: targetUin,
    hostuin: targetUin,
    scope: 0,
    filter: 'all',
    flag: 1,
    refresh: 0,
    firstGetGroup: 0,
    mixnocache: 0,
    scene: 0,
    begintime: 'undefined',
    icServerTime: '',
    start,
    count,
    sidomain: 'qzonestyle.gtimg.cn',
    useutf8: 1,
    outputhtmlfeed: 1,
    refer: 2,
    r: Math.random(),
    g_tk: getGTK(p_skey)
  }
  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`,
      Referer: `https://user.qzone.qq.com/${targetUin}/main`
    }
  })
  return normalizeHomeFeedsPayload(response.data || {}, '', { start, count })
}

/**
 * 删除动态
 * @param uin qq
 * @param p_skey 登录后有
 * @param payload 官网动态标识（hostUin、skey、time、appid、typeid、topicId 等）
 * @returns
 */
export async function feeds_delete_cgi(
  uin,
  p_skey,
  { hostUin, skey, time, typeid = 0, flag = 0, appid, topicId = '', scope = 0, platformId = '' }
) {
  const loginUin = rawUin(uin)
  const targetUin = rawUin(hostUin)
  if (!loginUin || targetUin !== loginUin) {
    throw new Error('只能删除当前账号自己的动态')
  }

  // 旧的照片动态页没有 appid/topicId，继续走已验证过的兼容接口；
  // 「我的主页」使用官网 feedsopr.js 当前使用的 rtcode 参数，兼容说说、日志和分享。
  const useLegacyEndpoint = appid === undefined && !topicId
  const feedAppid = Number(appid ?? 4) || 4
  const actionUrls = {
    2: 'https://user.qzone.qq.com/proxy/domain/b.qzone.qq.com/cgi-bin/blognew/del_blog',
    202: 'https://sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzsharedelete',
    311: 'https://user.qzone.qq.com/proxy/domain/taotao.qzone.qq.com/cgi-bin/emotion_cgi_delete_v6'
  }
  const url = useLegacyEndpoint
    ? 'https://user.qzone.qq.com/proxy/domain/w.qzone.qq.com/cgi-bin/feeds/feeds_delete_cgi'
    : actionUrls[feedAppid] ||
      'https://user.qzone.qq.com/proxy/domain/w.qzone.qq.com/cgi-bin/feeds/feeds_delete_cgi_rtcode'

  const params = {
    g_tk: getGTK(p_skey)
  }

  const formData = useLegacyEndpoint
    ? new URLSearchParams({
        appid: 4,
        type: typeid,
        key: skey,
        flag,
        time,
        uin: loginUin,
        hostUin: targetUin,
        plat: 'qzone',
        source: 'qzone',
        inCharset: 'UTF-8',
        outCharset: 'UTF-8'
      })
    : new URLSearchParams({
        uin: loginUin,
        topicId,
        feedsType: typeid,
        feedsFlag: Number(scope) === 1 || Number(scope) === 100 ? 1 : flag,
        feedsKey: skey,
        feedsAppid: feedAppid,
        feedsTime: time,
        fupdate: 1,
        ref: 'feeds',
        ...(feedAppid === 202 && platformId ? { ugcPlatform: platformId } : {})
      })
  const response = await request.post(url, formData.toString(), {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`,
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      Referer: `https://user.qzone.qq.com/${targetUin}/main`
    }
  })

  return response.data
}

/**
 * 置顶或取消置顶自己的动态。
 *
 * 官网 v8/ic/topfeed.js 使用 cgi_settopfeed，只提交动态 dataid/key、set/cancel
 * 和 need_change。未开通相应空间权限时服务端会返回非 0 code，由界面原样提示。
 */
export async function cgi_settopfeed(uin, p_skey, hostUin, key, action = 'set', needChange = 1) {
  const loginUin = rawUin(uin)
  const targetUin = rawUin(hostUin)
  if (!loginUin || targetUin !== loginUin) {
    throw new Error('只能置顶当前账号自己的动态')
  }
  if (!key || !['set', 'cancel'].includes(action)) {
    throw new Error('缺少有效的动态置顶参数')
  }

  const response = await request.post(
    'https://user.qzone.qq.com/proxy/domain/ic2.qzone.qq.com/cgi-bin/feeds/cgi_settopfeed',
    new URLSearchParams({
      key,
      act: action,
      need_change: Number(needChange) ? 1 : 0
    }).toString(),
    {
      params: { g_tk: getGTK(p_skey) },
      headers: {
        Cookie: `uin=${uin};p_skey=${p_skey}`,
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Referer: `https://user.qzone.qq.com/${targetUin}/main`
      }
    }
  )

  return response.data
}

/**
 * 获取好友照片动态流
 * @param uin cookie uin
 * @param p_skey 登录后有
 * @param start 偏移量（0开始）
 * @param count 每次获取数量
 * @param begintime 时间戳（秒），用于翻页
 * @returns { hasmore, begintime, photos: [...] }
 */
export async function feeds2_html_picfeed(uin, p_skey, start = 0, count = 20, begintime = 0) {
  const url =
    'https://user.qzone.qq.com/proxy/domain/ic2.qzone.qq.com/cgi-bin/feeds/feeds2_html_picfeed'
  const params = {
    g_tk: getGTK(p_skey),
    t: Date.now(),
    start,
    cache: 0,
    refer: 'qzone',
    plat: 'qzone',
    json_esc: 1,
    count,
    begintime,
    view: 1,
    filter: 4,
    applist: 4,
    sidomain: 'qzonestyle.gtimg.cn',
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    uin: rawUin(uin)
  }
  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`
    }
  })
  return normalizeQzoneReadResponse(response.data, {
    label: '好友照片',
    isValid: (body) => isRecord(body?.data) && Array.isArray(body.data.photos)
  })
}

/**
 * 获取相册问题和答案（仅相册主人可获取答案）
 * @param uin cookie uin
 * @param p_skey 登录后有
 * @param hostUin 主人QQ
 * @param albumId 相册ID
 * @returns { question, answer, priv, name, ... }
 */
/**
 * 获取相册访客信息（与 QQ 空间相册详情页"访客"同源接口）
 * @returns data: { modvisitcount: [{ totalcount, todaycount }], items: [...visitors], calvisitcount: number[31] }
 */
export async function cgi_get_visitor_simple(uin, p_skey, hostUin, albumId) {
  const url =
    'https://user.qzone.qq.com/proxy/domain/g.qzone.qq.com/cgi-bin/friendshow/cgi_get_visitor_simple'
  const params = {
    uin: hostUin,
    mask: 2,
    mod: 2,
    contentid: albumId,
    fupdate: 1,
    g_tk: getGTK(p_skey)
  }
  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`
    }
  })
  return normalizeQzoneReadResponse(response.data, {
    label: '相册访客',
    isValid: (body) =>
      isRecord(body?.data) &&
      (Array.isArray(body.data.modvisitcount) ||
        Array.isArray(body.data.items) ||
        Array.isArray(body.data.calvisitcount))
  })
}

export async function cgi_get_albuminfo_v2(uin, p_skey, hostUin, albumId) {
  const url =
    'https://user.qzone.qq.com/proxy/domain/photo.qzone.qq.com/cgi-bin/common/cgi_get_albuminfo_v2'
  const params = {
    g_tk: getGTK(p_skey),
    albumId,
    hostUin,
    uin: hostUin,
    appid: 4,
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    source: 'qzone',
    plat: 'qzone'
  }
  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`
    }
  })
  return normalizeQzoneReadResponse(response.data, {
    label: '相册信息',
    isValid: (body) => isRecord(body?.data)
  })
}

/**
 * 顶部 5 类动态未读计数（动态 tab 角标用）
 * 返回：{ myFeeds / friendFeeds / specialCareFeeds / aboutHostFeeds / replyHostFeeds }_new_cnt
 */
export async function cgi_get_feeds_count(uin, p_skey, hostUin) {
  const url =
    'https://user.qzone.qq.com/proxy/domain/ic2.qzone.qq.com/cgi-bin/feeds/cgi_get_feeds_count.cgi'
  const params = {
    uin: hostUin || rawUin(uin),
    rd: Math.random(),
    g_tk: getGTK(p_skey)
  }
  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`,
      Referer: `https://user.qzone.qq.com/${hostUin || rawUin(uin)}`
    }
  })
  // axios interceptor 已解 callback({...})
  const body = response.data
  if (!isRecord(body)) {
    return { ...invalidContentResponse('动态计数'), counts: {} }
  }
  const code = responseCode(body)
  const counts = isRecord(body.data) ? body.data : null
  return {
    ...(counts ? {} : invalidContentResponse('动态计数')),
    code: code !== 0 ? code : counts ? 0 : -1,
    message:
      responseMessage(body, counts) || (counts ? '' : invalidContentResponse('动态计数').message),
    counts: counts || {}
  }
}

/**
 * 「与我相关」时间线（feeds2_html_pav_all）
 *   - scope=1 固定，分页用 offset / count
 *   - 返回结构与 feeds3_html_more 类似，但 main.hasMoreFeeds + main.offset
 */
export async function feeds2_html_pav_all(uin, p_skey, hostUin, pager = {}) {
  const { offset = 0, count = 10, beginTime = 0, endTime = 0, hasGetKey = 0 } = pager
  const url =
    'https://user.qzone.qq.com/proxy/domain/ic2.qzone.qq.com/cgi-bin/feeds/feeds2_html_pav_all'
  const params = {
    uin: hostUin || rawUin(uin),
    begin_time: beginTime,
    end_time: endTime,
    getappnotification: 1,
    getnotifi: 1,
    has_get_key: hasGetKey,
    offset,
    set: 0,
    count,
    useutf8: 1,
    outputhtmlfeed: 1,
    grz: Math.random(),
    scope: 1,
    g_tk: getGTK(p_skey)
  }
  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`,
      Referer: `https://user.qzone.qq.com/${hostUin || rawUin(uin)}`
    }
  })
  const body = response.data
  if (!isRecord(body)) {
    return {
      ...invalidContentResponse('与我相关动态'),
      hasMore: false,
      pager: { offset, hostMore: '' },
      feeds: []
    }
  }
  const code = responseCode(body)
  const inner = isRecord(body.data) ? body.data : null
  if (code !== 0 || !inner) {
    return {
      ...(inner ? {} : invalidContentResponse('与我相关动态')),
      code: code !== 0 ? code : -1,
      message:
        responseMessage(body, inner) ||
        (inner ? '' : invalidContentResponse('与我相关动态').message),
      hasMore: false,
      pager: { offset, hostMore: '' },
      feeds: []
    }
  }
  const main = inner.main || {}
  const list = Array.isArray(inner.data) ? inner.data : []
  return {
    code,
    message: responseMessage(body, inner),
    hasMore: hasMoreFlag(main.hasMoreFeeds),
    pager: {
      offset:
        Number.isFinite(Number(main.offset)) && Number(main.offset) > Number(offset)
          ? Number(main.offset)
          : Number(offset) + Number(count),
      beginTime: Number(main.begin_time) || 0,
      endTime: Number(main.end_time) || 0,
      hasGetKey: Number(main.has_get_key) || 0,
      hostMore: main.host_more || ''
    },
    feeds: list
  }
}

export async function get_mobile_interactions(
  { uin, p_skey, cookies = {} },
  { cursor = '', stream = 1 } = {}
) {
  if (
    !/^o?\d{5,13}$/.test(String(uin || '')) ||
    typeof p_skey !== 'string' ||
    !/^[^;\s]+$/.test(p_skey) ||
    typeof cursor !== 'string' ||
    cursor.length > 4096 ||
    ![1, 2].includes(stream)
  ) {
    return invalidContentResponse('移动端互动')
  }
  const account = rawUin(uin).replace(/^0+/, '')
  const sharedCookies =
    !cookies.uin || rawUin(cookies.uin).replace(/^0+/, '') === account ? cookies : {}
  const cookie = Object.entries({
    uin,
    p_skey,
    p_uin: sharedCookies.p_uin,
    skey: sharedCookies.skey,
    pt4_token: sharedCookies.pt4_token,
    ptcz: sharedCookies.ptcz
  })
    .filter(([, value]) => typeof value === 'string' && /^[^;\s]+$/.test(value))
    .map(([name, value]) => `${name}=${value}`)
    .join('; ')
  const { data: body } = await request
    .get('https://mobile.qzone.qq.com/get_feeds', {
      maxRedirects: 0,
      maxContentLength: 8 * 1024 * 1024,
      params: {
        g_tk: getGTK(p_skey),
        res_type: stream,
        refresh_type: cursor ? 2 : 1,
        ...(cursor ? { res_attach: cursor } : {}),
        format: 'json'
      },
      headers: {
        Cookie: cookie,
        Origin: 'https://user.qzone.qq.com',
        Referer: 'https://user.qzone.qq.com/'
      }
    })
    .catch((error) => {
      throw Object.assign(new Error('移动端互动请求失败'), {
        code: error?.status || error?.code || 500
      })
    })
  const code = responseCode(body)
  const data = body?.data
  if (code !== 0) return { code, message: '暂时无法读取移动端互动' }
  if (!Array.isArray(data?.vFeeds) && !isEmptyQzoneMobileInteractionPage(body))
    return invalidContentResponse('移动端互动')
  return {
    code: 0,
    feeds: cleanArray(data.vFeeds).filter(isRecord),
    hasMore: hasMoreFlag(data.hasmore),
    pager: { cursor: typeof data.attachinfo === 'string' ? data.attachinfo : '' }
  }
}

/**
 * 「我的收藏」列表（fav.qzone.qq.com/cgi-bin/get_fav_list）
 *   - 分类筛选 type：0=全部 / 1=日志 / 2=照片 / 3=说说 / 4=分享 / 5=文字 / 6=网页
 *   - 这个筛选编号与 fav_list 条目自身的 type 不同，不要用条目的 type 反推筛选参数。
 *   - 返回结构：{ total_num, fav_list: [{ id, type, create_time, title, abstract, desp,
 *                                       img_list[], origin_img_list[], shuoshuo_info{owner_uin,owner_nam,...},
 *                                       user_agent, ... }] }
 */
export async function get_fav_list(uin, p_skey, opts = {}) {
  const { type = 0, start = 0, num = 10 } = opts
  // 注意：必须走 user.qzone.qq.com 域的 proxy，不走 h5.qzone.qq.com。
  // h5 域服务器对 cookie 校验严格（需要 ptcz / pt4_token 等），
  // 而主进程 axios 只能给 uin / p_skey；同 CGI 走 user 域 proxy 同样 200，cookie 校验更宽松。
  const url = 'https://user.qzone.qq.com/proxy/domain/fav.qzone.qq.com/cgi-bin/get_fav_list'
  const params = {
    uin: rawUin(uin),
    type,
    start,
    num,
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    need_nick: 1,
    need_cnt: start === 0 ? 1 : 0,
    need_new_user: start === 0 ? 1 : 0,
    fupdate: 1,
    callback: '_Callback',
    random: Math.random(),
    g_tk: getGTK(p_skey)
  }
  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin}; p_uin=${uin}; skey=${p_skey}; p_skey=${p_skey}`,
      Referer: `https://user.qzone.qq.com/${rawUin(uin)}/myhome/favorite`,
      Host: 'user.qzone.qq.com'
    }
  })
  const body = response.data
  if (!isRecord(body)) {
    return { ...invalidContentResponse('收藏'), total: 0, typeCounts: {}, favList: [] }
  }
  const code = responseCode(body)
  const data = isRecord(body.data) ? body.data : body
  const hasFavoriteShape = ['fav_list', 'total_num', 'type_num', 'typeNum'].some((key) =>
    Object.prototype.hasOwnProperty.call(data, key)
  )
  if (code !== 0 || !hasFavoriteShape) {
    return {
      ...(hasFavoriteShape ? {} : invalidContentResponse('收藏')),
      code: code !== 0 ? code : -1,
      message:
        responseMessage(body, data) ||
        (hasFavoriteShape ? '' : invalidContentResponse('收藏').message),
      total: 0,
      typeCounts: {},
      favList: []
    }
  }
  return {
    code,
    message: responseMessage(body, data),
    total: Number(data.total_num) || 0,
    typeCounts: data.type_num ?? data.typeNum ?? {},
    favList: Array.isArray(data.fav_list) ? data.fav_list : []
  }
}

/**
 * 「那年今日」时间线（feeds2_html_today_lastyear）
 *   - year 是要回顾的年份；count 一次取多少条
 *   - 数据为空时 main.host_more / friend_more 会给出友好提示文案
 */
export async function feeds2_html_today_lastyear(uin, p_skey, opts = {}) {
  const { year, count = 8, mode = 1 } = opts
  const url =
    'https://user.qzone.qq.com/proxy/domain/ic2.qzone.qq.com/cgi-bin/feeds/feeds2_html_today_lastyear'
  const params = {
    login_uin: rawUin(uin),
    mode,
    refer: 'qzone',
    useutf8: 1,
    count,
    year: year ?? new Date().getFullYear() - 1,
    g_tk: getGTK(p_skey)
  }
  const response = await request.get(url, {
    params,
    headers: {
      Cookie: `uin=${uin};p_skey=${p_skey}`,
      Referer: `https://user.qzone.qq.com/${rawUin(uin)}`
    }
  })
  const body = response.data
  if (!isRecord(body)) {
    return { ...invalidContentResponse('那年今日'), hasMore: false, emptyHint: '', feeds: [] }
  }
  const code = responseCode(body)
  const inner = isRecord(body.data) ? body.data : null
  if (code !== 0 || !inner) {
    return {
      ...(inner ? {} : invalidContentResponse('那年今日')),
      code: code !== 0 ? code : -1,
      message:
        responseMessage(body, inner) || (inner ? '' : invalidContentResponse('那年今日').message),
      hasMore: false,
      emptyHint: '',
      feeds: []
    }
  }
  const main = inner.main || {}
  const list = [
    ...(Array.isArray(inner.data) ? inner.data : []),
    ...(Array.isArray(inner.host_data) ? inner.host_data : []),
    ...(Array.isArray(inner.friend_data) ? inner.friend_data : []),
    ...(Array.isArray(inner.about_data) ? inner.about_data : []),
    ...(Array.isArray(inner.firstpage_data) ? inner.firstpage_data : [])
  ].filter((item) => item && typeof item === 'object' && item.html)
  return {
    code,
    message: responseMessage(body, inner),
    hasMore: hasMoreFlag(main.hasMoreFeeds_0) || hasMoreFlag(main.hasMoreFeeds_1),
    emptyHint: main.friend_more || main.host_more || '',
    feeds: list
  }
}

/**
 * 「留言板」列表（m.qzone.qq.com/cgi-bin/new/get_msgb）
 *   - 官方 PC 页每页 10 条，分页用 start / num
 *   - 楼层号由 total - start - index 反推
 *   - 只读接口，不包含发表 / 回复 / 删除能力
 */
export async function get_msgb(uin, p_skey, hostUin, opts = {}) {
  const start = Math.max(0, Number(opts.start) || 0)
  const num = Math.min(50, Math.max(1, Number(opts.num) || 10))
  const targetUin = rawUin(hostUin || uin)
  const url = 'https://user.qzone.qq.com/proxy/domain/m.qzone.qq.com/cgi-bin/new/get_msgb'
  const params = {
    uin: rawUin(uin),
    hostUin: targetUin,
    num,
    start,
    hostword: 0,
    essence: 1,
    r: Math.random(),
    iNotice: 0,
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    format: 'jsonp',
    ref: 'qzone',
    g_tk: getGTK(p_skey)
  }

  const response = await request.get(url, {
    params,
    telemetry: false,
    headers: {
      Cookie: `uin=${uin};p_uin=${uin};p_skey=${p_skey}`,
      Referer: `https://user.qzone.qq.com/${targetUin}`
    }
  })
  const body = response.data
  if (!isRecord(body)) {
    return {
      ...invalidContentResponse('留言板'),
      total: 0,
      auditNum: 0,
      auditON: false,
      authorInfo: {},
      start,
      num,
      hasMore: false,
      comments: []
    }
  }
  const code = responseCode(body)
  const data = isRecord(body.data) ? body.data : null
  if (code !== 0 || !data) {
    return {
      ...(data ? {} : invalidContentResponse('留言板')),
      code: code !== 0 ? code : -1,
      message:
        responseMessage(body, data) || (data ? '' : invalidContentResponse('留言板').message),
      total: 0,
      auditNum: 0,
      auditON: false,
      authorInfo: {},
      start,
      num,
      hasMore: false,
      comments: []
    }
  }
  const comments = Array.isArray(data.commentList) ? data.commentList : []
  return {
    code,
    message: responseMessage(body, data),
    total: Number(data.total) || 0,
    auditNum: Number(data.auditNum) || 0,
    auditON: !!data.auditON,
    authorInfo: data.authorInfo || {},
    start,
    num,
    hasMore: start + comments.length < (Number(data.total) || 0),
    comments
  }
}

/**
 * 「日志」摘要列表（b.qzone.qq.com/cgi-bin/blognew/get_abs）。
 * 官方列表只保证标题、摘要、发布时间等字段；离线归档另读正文入口。
 */
export async function get_blog_list(uin, p_skey, hostUin, opts = {}) {
  const pos = Math.max(0, Number(opts.pos) || 0)
  const num = Math.min(50, Math.max(1, Number(opts.num) || 15))
  const targetUin = rawUin(hostUin || uin)
  const url = 'https://user.qzone.qq.com/proxy/domain/b.qzone.qq.com/cgi-bin/blognew/get_abs'
  const params = buildQzoneBlogListParams({
    viewerUin: rawUin(uin),
    hostUin: targetUin,
    pos,
    num,
    gTk: getGTK(p_skey)
  })
  const response = await request.get(url, {
    params,
    telemetry: false,
    headers: {
      Cookie: `uin=${uin};p_uin=${uin};p_skey=${p_skey}`,
      Referer: `https://user.qzone.qq.com/${targetUin}/myhome/blog`
    }
  })
  const body = extractJSONFromCallback(response.data)
  if (!isRecord(body)) {
    return {
      ...invalidContentResponse('日志'),
      total: 0,
      pos,
      num,
      hasMore: false,
      blogs: [],
      categories: [],
      months: []
    }
  }
  const code = responseCode(body)
  const data = isRecord(body.data) ? body.data : null
  if (code !== 0 || !data) {
    return {
      ...(data ? {} : invalidContentResponse('日志')),
      code: code !== 0 ? code : -1,
      message: responseMessage(body, data) || (data ? '' : invalidContentResponse('日志').message),
      total: 0,
      pos,
      num,
      hasMore: false,
      blogs: [],
      categories: [],
      months: []
    }
  }
  const list = Array.isArray(data.list) ? data.list : []
  const total = Number(data.blog_num ?? data.total ?? data.totalNum) || 0
  return {
    code,
    message: responseMessage(body, data),
    total,
    pos,
    num,
    hasMore: total > 0 ? pos + list.length < total : list.length >= num,
    blogs: list,
    categories: Array.isArray(data.cateInfo)
      ? data.cateInfo
      : Array.isArray(data.cateInfo?.categoryList)
        ? data.cateInfo.categoryList
        : [],
    months: Array.isArray(data.month_num) ? data.month_num : []
  }
}

const blogReadIdentity = (hostUin, blogId) => {
  const owner = rawUin(hostUin || '')
  const id = String(blogId || '')
  if (!/^\d{5,20}$/.test(owner) || !/^[A-Za-z0-9_-]{1,80}$/.test(id))
    throw new Error('日志标识无效')
  return { owner, id }
}

// Official blog_output_data is an HTML document. Read bytes only; never execute its scripts.
export async function get_blog_detail(uin, p_skey, { hostUin, blogId } = {}) {
  const { owner, id } = blogReadIdentity(hostUin, blogId)
  try {
    const response = await axios.get(
      'https://user.qzone.qq.com/proxy/domain/b.qzone.qq.com/cgi-bin/blognew/blog_output_data',
      {
        params: {
          uin: owner,
          blogid: id,
          styledm: 'qzonestyle.gtimg.cn',
          imgdm: 'qzs.qq.com',
          bdm: 'b.qzone.qq.com',
          mode: 2,
          numperpage: 50,
          page: 1,
          ref: 'qzone',
          inCharset: 'utf-8',
          outCharset: 'utf-8',
          g_tk: getGTK(p_skey)
        },
        headers: {
          Cookie: `uin=${uin};p_uin=${uin};p_skey=${p_skey}`,
          Referer: `https://user.qzone.qq.com/${owner}/blog/${id}`
        },
        responseType: 'arraybuffer',
        timeout: 15000,
        maxContentLength: 8 * 1024 * 1024,
        maxRedirects: 0
      }
    )
    const bytes = Buffer.from(response.data)
    const charset =
      String(response.headers['content-type'] || '') + bytes.subarray(0, 2048).toString('latin1')
    // blog_output_data can keep a GBK header/meta tag even when outCharset=utf-8
    // returns UTF-8 bytes. Validate those bytes before falling back to legacy GBK.
    let html
    try {
      html = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      if (!/charset\s*=\s*["']?(?:gb2312|gbk|gb18030)/i.test(charset))
        throw new Error('日志正文编码不完整')
      html = new TextDecoder('gb18030', { fatal: true }).decode(bytes)
    }
    const body = extractJSONFromCallback(html)
    if (isRecord(body)) {
      const code = responseCode(body, body.data)
      if (code !== 0) return { code, message: responseMessage(body, body.data), html: '' }
      const content = body.data?.html ?? body.data?.blogText ?? body.html ?? body.blogText
      if (typeof content === 'string') return { code: 0, html: content, fragment: true }
      return { code: -1, message: '日志正文当前不可读取，已保留可见摘要', html: '' }
    }
    if (
      !/(?:id\s*=\s*["'](?:blogDetailDiv|blogContent|veryContent)|class\s*=\s*["'][^"']*blog_details)/i.test(
        html
      )
    )
      return { code: -1, message: '日志正文当前不可读取，已保留可见摘要', html: '' }
    return { code: 0, html, fragment: false }
  } catch (error) {
    const status = Number(error?.response?.status) || 0
    throw new Error(
      status ? `日志正文暂不可读取（HTTP ${status}）` : '日志正文读取失败，请稍后重试'
    )
  }
}

export async function get_blog_comments(
  uin,
  p_skey,
  { hostUin, blogId, start = 0, num = 50 } = {}
) {
  const { owner, id } = blogReadIdentity(hostUin, blogId)
  const response = await request.get(
    'https://user.qzone.qq.com/proxy/domain/b.qzone.qq.com/cgi-bin/blognew/get_comment_list',
    {
      params: {
        uin: rawUin(uin),
        topicId: `${owner}_${id}`,
        start: Math.max(0, Number(start) || 0),
        num: Math.min(100, Math.max(1, Number(num) || 50)),
        iNotice: 0,
        inCharset: 'utf-8',
        outCharset: 'utf-8',
        format: 'jsonp',
        ref: 'qzone',
        g_tk: getGTK(p_skey)
      },
      telemetry: false,
      headers: {
        Cookie: `uin=${uin};p_uin=${uin};p_skey=${p_skey}`,
        Referer: `https://user.qzone.qq.com/${owner}/blog/${id}`
      }
    }
  )
  const body = extractJSONFromCallback(response.data)
  if (!isRecord(body)) return { code: -1, message: '日志评论暂不可读取', comments: [] }
  const data = isRecord(body.data) ? body.data : body
  const comments = data.comments || data.commentList || data.commentlist || data.list
  return {
    code: responseCode(body, data) || (Array.isArray(comments) ? 0 : -1),
    message: responseMessage(body, data) || (Array.isArray(comments) ? '' : '日志评论暂不可读取'),
    comments: Array.isArray(comments) ? comments : [],
    total: Number(data.total ?? data.totalNum ?? data.commentnum) || 0,
    hasMore: data.hasMore ?? data.has_more ?? null,
    valid: Array.isArray(comments)
  }
}

async function shareRequest(uin, p_skey, comments, params) {
  const owner = rawUin(uin)
  if (!/^\d{5,12}$/.test(owner) || !p_skey) throw new Error('请重新登录 QQ 空间')
  const url = comments
    ? 'https://sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzshareget_comment'
    : params.isfriend === 1
      ? 'https://user.qzone.qq.com/p/h5/pc/api/sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzsharegetlistbytype'
      : 'https://user.qzone.qq.com/p/h5/pc/api/sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzsharegetmylistbytype'
  try {
    const response = await axios.get(url, {
      params: { ...params, uin: owner },
      headers: {
        Cookie: `uin=${uin};p_uin=${uin};p_skey=${p_skey}`,
        Referer: `https://user.qzone.qq.com/${owner}/share`
      },
      timeout: 15000,
      responseType: 'text',
      maxRedirects: 0,
      maxContentLength: 2 * 1024 * 1024
    })
    return response.data
  } catch {
    throw new Error(
      comments ? '分享评论读取失败，请稍后重试' : '分享读取失败，请检查登录状态后重试'
    )
  }
}

export async function get_share_list(uin, p_skey, { page = 1, friends = false, type = 0 } = {}) {
  if (![0, 1, 2, 3, 4, 5, 10, 13, 17, 18].includes(type) || typeof friends !== 'boolean')
    throw new Error('分享分类无效')
  if (!Number.isSafeInteger(page) || page < 1) throw new Error('分享页码无效')
  const html = await shareRequest(uin, p_skey, false, {
    page,
    num: 10,
    spaceuin: 0,
    isfriend: friends ? 1 : 0,
    ttype: type
  })
  return { code: 0, html, owner: rawUin(uin), friends }
}

export async function get_share_comments(
  uin,
  p_skey,
  { shareId, author, start = 0, num = 5 } = {}
) {
  if (!/^\d{1,20}$/.test(shareId) || !Number.isSafeInteger(start) || start < 0)
    throw new Error('分享信息有误')
  const owner = author == null ? rawUin(uin) : String(author)
  if (!/^\d{5,12}$/.test(owner)) throw new Error('分享人无效')
  const result = await shareRequest(uin, p_skey, true, {
    fupdate: 2,
    hostUin: owner,
    start,
    num: Math.min(50, Math.max(1, Number(num) || 5)),
    order: 1,
    topicId: owner + '_' + shareId,
    format: 'jsonp',
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    ref: '',
    random: Math.random(),
    g_tk: getGTK(p_skey)
  })
  const body = extractJSONFromCallback(result)
  const data = body?.data
  if (!isRecord(data) || responseCode(body, data)) throw new Error('分享评论暂不可读取')
  // 网页对零评论记录仅返回 { total: 0 }，缺少总数和列表时不能当作空结果。
  const comments = data.comments ?? (data.total === 0 ? [] : null)
  if (!Array.isArray(comments)) throw new Error('分享评论列表不完整')
  const total = Number(data.total) || 0
  return {
    code: 0,
    comments,
    total,
    hasMore: data.total == null ? null : start + comments.length < total
  }
}
