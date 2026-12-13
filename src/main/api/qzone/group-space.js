import { groupFileSorts, groupFileLoginRequired } from '@shared/group-file.mjs'
import { groupCredentials } from '@main/services/qzone/group-login'
import request from '@main/api/utils/request'
import { getGTK } from '@main/api/utils/helpers'
import {
  isGroupAlbumId,
  normalizeNotices,
  normalizeMemberProfiles,
  normalizeGroupPage,
  readGroupFeedPage
} from '@shared/group-space'

const site = 'https://h5.qzone.qq.com'

const recycleEndpoints = {
  recyclePhotos: 'qun_list_recycle_photo',
  recycleAlbums: 'qun_list_recycle_album',
  deletions: 'qun_delmes_recycle'
}

async function readFileStats(params, headers) {
  // 目录内的 total_cnt 不能作为群文件总数。容量与文件数有各自的可见权限。
  const stat = async (endpoint, extra = {}) => {
    const { data } = await request.get('https://pan.qun.qq.com/cgi-bin/group_file/' + endpoint, {
      headers,
      maxRedirects: 0,
      timeout: 6000,
      params: { ...params, src: 'qpan', _ti: Date.now(), ...extra }
    })
    if (data?.ec === 0) return data
  }
  const [space, count] = await Promise.all([
    stat('get_group_space').catch(() => null),
    stat('get_file_count', { bus_id: 0 }).catch(() => null)
  ])
  return {
    code: 0,
    data: {
      ...(Number.isSafeInteger(count?.file_count) &&
        count.file_count >= 0 && { count: count.file_count }),
      ...(Number.isSafeInteger(space?.total_space) &&
        space.total_space > 0 &&
        Number.isSafeInteger(space.used_space) &&
        space.used_space >= 0 && { total: space.total_space, used: space.used_space })
    }
  }
}

export async function readGroupPage(payload, session) {
  if (payload.section === 'feeds' || payload.section === 'related') {
    return readGroupFeedPage(payload, (page) => queryGroup(page, session))
  }
  return queryGroup(payload, session)
}

async function queryGroup(payload, { uin, p_skey, cookies = {} }) {
  const { section, albumId, folderId = '/', cursor = '', start = 0 } = payload
  const groupId = String(payload.groupId || '')
  const self = String(uin || '').replace(/^o/, '')
  if (!/^\d{5,12}$/.test(groupId) || !/^\d+$/.test(self) || !p_skey) {
    throw new Error('请登录 QQ 空间并选择要查看的群')
  }
  if (
    !Number.isSafeInteger(start) ||
    start < 0 ||
    typeof cursor !== 'string' ||
    cursor.length > 8192
  ) {
    throw new Error('请重新加载群内容')
  }
  const headers = {
    Cookie: `uin=${uin};p_uin=${uin};p_skey=${p_skey}`,
    Referer: `${site}/groupphoto/index?groupId=${groupId}&inqq=3`
  }
  const params = { g_tk: getGTK(p_skey) }
  const common = {
    uin: self,
    qunid: groupId,
    platform: 'qzone',
    source: 'qzone',
    inCharset: 'utf-8',
    outCharset: 'utf-8',
    attach_info: cursor
  }
  let response
  if (section === 'memberProfiles') {
    const auth = await groupCredentials(uin, cookies)
    if (!auth) return { ...groupFileLoginRequired }
    const { data } = await request.post(
      'https://qun.qq.com/cgi-bin/qun_mgr/search_group_members',
      new URLSearchParams({
        gc: groupId,
        st: start,
        end: start + 20,
        sort: 0,
        bkn: getGTK(auth.skey)
      }),
      {
        maxRedirects: 0,
        telemetry: false,
        headers: {
          Cookie: auth.cookie,
          Referer: 'https://qun.qq.com/member.html',
          Origin: 'https://qun.qq.com',
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    )
    const profiles = normalizeMemberProfiles(data, start)
    if (!auth.pKey && profiles.code !== 0 && Number(data?.ec) !== 13)
      return {
        ...groupFileLoginRequired,
        message: '请先验证当前账号的群登录，再查看 Q 龄和入群时间。'
      }
    return profiles
  }
  if (section === 'notices') {
    const auth = await groupCredentials(uin, cookies)
    if (!auth)
      return {
        ...groupFileLoginRequired,
        message: '请先用当前账号验证腾讯群公告，完成后将自动重试。'
      }
    if (cursor && !/^-?\d{1,15}$/.test(cursor)) throw new Error('请重新加载群公告')
    const bkn = getGTK(auth.skey)
    const { data } = await request.post(
      'https://web.qun.qq.com/cgi-bin/announce/list_announce',
      new URLSearchParams({
        qid: groupId,
        bkn,
        ft: 23,
        s: cursor || -1 - start,
        n: 10,
        i: 1,
        ...(!start && { ni: 1 })
      }),
      {
        params: { bkn },
        maxRedirects: 0,
        telemetry: false,
        headers: {
          Cookie: auth.cookie,
          Referer: 'https://web.qun.qq.com/mannounce/index.html',
          Origin: 'https://web.qun.qq.com',
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    )
    const result = normalizeNotices(data, start, self)
    if (result.code === groupFileLoginRequired.code && !auth.pKey)
      return {
        ...result,
        message: '当前空间登录尚未通过群服务验证。验证一次后，有效期内可以直接查看。'
      }
    return result
  }
  if (section === 'files' || section === 'fileStats') {
    if (typeof folderId !== 'string' || !/^\/[\w-]{0,128}$/.test(folderId))
      throw new Error('群文件夹标识不正确')
    const sort = groupFileSorts.find((s) => s.value === (payload.sort ?? 'default'))
    if (!sort) throw new Error('群文件排序方式不正确')
    // 群文件使用 QQ 网页通用会话，不能把 QQ 空间专用凭据发往其他域。
    if (!cookies.skey) return { ...groupFileLoginRequired }
    const panHeaders = {
      Cookie: `uin=${uin};skey=${cookies.skey}`,
      Referer: `https://pan.qun.qq.com/clt_filetab/groupShareClientNew.html?gid=${groupId}&type=102&uri=share`
    }
    const panParams = { gc: groupId, bkn: getGTK(cookies.skey) }
    if (section === 'fileStats') return readFileStats(panParams, panHeaders)
    response = await request.get('https://pan.qun.qq.com/cgi-bin/group_file/get_file_list', {
      params: {
        ...panParams,
        start_index: start,
        cnt: 50,
        ...sort.params,
        folder_id: folderId,
        show_onlinedoc_folder: 0
      },
      headers: panHeaders,
      maxRedirects: 0
    })
  } else if (typeof section === 'string' && Object.hasOwn(recycleEndpoints, section)) {
    const query = new URLSearchParams({
      ...params,
      t: Math.floor(Math.random() * 1e9),
      qunId: groupId,
      uin: self,
      ...(section === 'deletions' ? { source: 'qzone' } : { start, num: 48 }),
      inCharset: 'utf-8',
      outCharset: 'utf-8',
      format: 'jsonp',
      platform: 'qzone',
      callback: 'lx_Callback',
      callbackFun: 'lx'
    })
    query.append('g_tk', params.g_tk)
    response = await request.get(
      site + '/proxy/domain/u.photo.qzone.qq.com/cgi-bin/upp/' + recycleEndpoints[section],
      {
        headers: {
          ...headers,
          Referer:
            site +
            '/proxy/domain/qzs.qq.com/qzone/photo/v7/page/groupRecycleBin.html?init=photo.v7/module/groupPhoto/recycle/index?groupId=' +
            groupId +
            '&_useqzfl=1&_useinterface=1'
        },
        maxRedirects: 0,
        params: query
      }
    )
  } else {
    let fields
    if (section === 'albums') {
      fields = { cmd: 'qunGetAlbumList', qunId: groupId, start, num: 50, getMemberRole: 0 }
    } else if (section === 'photos') {
      if (!isGroupAlbumId(albumId)) throw new Error('群相册标识不正确')
      fields = {
        cmd: 'qunGetPhotoList',
        qunId: groupId,
        albumid: albumId,
        albumId,
        start,
        num: 40,
        hostUin: self,
        getalbum: 0,
        getMemberRole: 0,
        getCommentCnt: 0
      }
    } else if (section === 'feeds' || section === 'related') {
      const related = section === 'related'
      fields = {
        cmd: 'qunGetFeeds',
        gid: groupId,
        type: related ? 2 : 1,
        refresh_type: 2,
        relation_type: related ? 1 : 0,
        getcnt: 10,
        curreuestinfo: cursor
      }
    } else throw new Error('不支持的群栏目')
    response = await request.post(
      site + '/groupphoto/inqq',
      new URLSearchParams({ ...common, ...fields }),
      {
        params,
        maxRedirects: 0,
        headers: {
          ...headers,
          Origin: site,
          'X-Requested-With': 'XMLHttpRequest',
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    )
  }
  return normalizeGroupPage(response.data, { ...payload, groupId, start, cursor })
}
