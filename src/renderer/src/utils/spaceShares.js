// QQ 空间的分享列表由服务端生成 HTML。只在未挂载的 template 中取字段，
// 不插入网页节点、不执行网页脚本，也不跟随分享目标抓取正文。
const text = (el) => el?.textContent?.trim().replace(/\s+/g, ' ') || ''

function webUrl(value, image = false) {
  try {
    const url = new URL((value || '').replace(/^\/\//, 'https://'))
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return ''
    if (image) {
      if (
        url.port ||
        !/(\.(qq\.com|gtimg\.cn|qpic\.cn|qlogo\.cn)$|^qq\.ugcimg\.cn$)/i.test(url.hostname)
      )
        return ''
      url.protocol = 'https:'
    }
    return url.href
  } catch {
    return ''
  }
}

function shareTime(value) {
  const m = /^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日\s*(\d{1,2}):(\d{2})/.exec(value)
  if (!m) return 0
  const year = Number(m[1]) || new Date().getFullYear()
  const date = new Date(year, m[2] - 1, Number(m[3]), Number(m[4]), Number(m[5]))
  return date.getTime() / 1000
}

function shareMemo(element) {
  // 网页将分享时写的话传给 renderProcessUrl，仅解码其中的字符串字面量。
  const script = element?.querySelector('script')?.textContent || ''
  const match = /^\s*SHARE\.ui\.renderProcessUrl\(\s*'((?:\\.|[^'\\])*)'\s*\);?\s*$/s.exec(script)
  if (!match) return script ? '' : text(element)
  const decoded = match[1].replace(/\\(u[\da-f]{4}|x[\da-f]{2}|[\\'"nrt/])/gi, (_, key) => {
    if (key.length > 1) return String.fromCharCode(parseInt(key.slice(1), 16))
    return { n: '\n', r: '\r', t: '\t' }[key] ?? key
  })
  const template = document.createElement('template')
  template.innerHTML = decoded.replace(/<br\s*\/?>/gi, '\n')
  template.content.querySelectorAll('script,style').forEach((node) => node.remove())
  return template.content.textContent.trim()
}

export const shareTypes = {
  0: '全部类型',
  1: '日志',
  2: '相册',
  3: '照片',
  4: '网页',
  5: '视频',
  10: '商品',
  13: '新闻',
  17: '微博',
  18: '音乐'
}

export function parseSharePage(response, page, account, avatarUrl, friends = false, type = 0) {
  if (Number(response?.code) !== 0) return response
  const owner = String(account).replace(/^o/, '')
  if (!!response.friends !== friends || (response.owner && response.owner !== owner))
    throw new Error('账号已改变，请重新读取分享')
  const template = document.createElement('template')
  template.innerHTML = response.html || ''
  const root = template.content
  const rows = [...root.querySelectorAll('.__item_main__')]
  const pagination = [...root.querySelectorAll('script')]
    .map((el) =>
      el.textContent.match(/\bvar\s+totalPage\s*=\s*(\d+)\s*;\s*var\s+currentPage\s*=\s*(\d+)/)
    )
    .find(Boolean)
  if (!rows.length) {
    if (
      page !== 1 ||
      !/分享为空|还没有[^。]{0,12}分享|暂无分享|没有找到相关分享/.test(
        text(root.querySelector('.mod_contlist'))
      )
    )
      throw new Error('未能识别分享页面，请检查 QQ 空间登录状态')
    return { code: 0, feeds: [], hasMore: false }
  }
  if (pagination && Number(pagination[2]) !== page) throw new Error('分享页码未更新，请重试')
  const feeds = rows.map((row) => {
    const tid = row.dataset.itemid
    const author = row.dataset.uin
    if (!/^\d{1,20}$/.test(tid) || !/^\d{5,12}$/.test(author) || (!friends && author !== owner))
      throw new Error('分享来源与当前账号不符，已停止读取')
    const category = Number(row.dataset.ttype) || type
    const title = row.querySelector('._share_title')
    const time = text(row.querySelector('.mod_scraps .mgrl'))
    const contentText = shareMemo(row.querySelector('h4 span'))
    const description = text(row.querySelector('.mod_brief p:not(.comming)'))
    const url = webUrl(title?.getAttribute('href'))
    const source = text(row.querySelector('.mod_brief .comming')).replace(/^来自[：:]\s*/, '')
    const thumbnail = webUrl(row.querySelector('.img_wrap img')?.getAttribute('src'), true)
    return {
      tid: friends ? author + '-' + tid : tid,
      shareId: tid,
      uin: author,
      topicId: author + '_' + tid,
      isShare: true,
      name: text(row.querySelector('h4 a')) || (friends ? '好友' : '我'),
      avatar: avatarUrl(author),
      userHome: 'https://user.qzone.qq.com/' + author,
      abstime: shareTime(time),
      feedstime: time,
      appType: category && shareTypes[category] ? shareTypes[category] + '分享' : '分享',
      contentText: contentText === text(title) ? '' : contentText,
      linkCard: { title: text(title) || url || '分享内容', description, url, source, thumbnail },
      media: [],
      images: [],
      inlineComments: [],
      likers: [],
      likeCount: 0,
      cmtCount: 0,
      viewCount: 0,
      fwdCount: 0
    }
  })
  const hasMore = pagination
    ? Number(pagination[1]) > page
    : [...root.querySelectorAll('.mod_pagenav a')].some((a) => text(a) === '下一页')
  return { code: 0, feeds, hasMore, pager: { page: page + 1 } }
}
