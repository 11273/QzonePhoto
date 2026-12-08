import { shouldContinuePagination } from './paginationGuard.js'

const abort = (signal) => {
  if (signal?.aborted) throw new DOMException('已取消离线保存', 'AbortError')
}

export const SPACE_ARCHIVE_SOURCES = [
  { key: 'home', label: '主页与说说', detail: '文字、照片、视频和互动', own: true },
  { key: 'blog', label: '日志', detail: '全文、排版和正文图片', own: true },
  { key: 'messageBoard', label: '留言板', detail: '楼层、留言、回复和装饰图片', own: true },
  { key: 'fav', label: '我的收藏', detail: '已收藏的内容与原链接' },
  { key: 'aboutMe', label: '与我相关', detail: '可读取的评论、点赞和提及记录' },
  { key: 'special', label: '特别关心', detail: '当前可读取的关心动态' },
  { key: 'lastYear', label: '那年今日', detail: '可读取的历年今日记录' },
  { key: 'scheduled', label: '定时说说', detail: '当前待发布内容' },
  {
    key: 'friend',
    label: '好友动态',
    detail: '只保存已加载内容，未打开时保存最近一页',
    recentOnly: true
  }
]

export const archiveSourceOptions = ({ friendMode = false } = {}) =>
  SPACE_ARCHIVE_SOURCES.filter((item) => !friendMode || item.own).map((item) => ({
    ...item,
    label: friendMode && item.key === 'home' ? '好友主页与说说' : item.label
  }))

export const defaultArchiveSources = ({ activeKey = 'home', friendMode = false } = {}) =>
  activeKey === 'home' && !friendMode
    ? ['home', 'blog', 'messageBoard']
    : [
        archiveSourceOptions({ friendMode }).some((item) => item.key === activeKey)
          ? activeKey
          : 'home'
      ]

// A stopped/failed cursor is an incomplete snapshot, never a successful end of history.
export async function collectArchiveSection({
  key,
  label,
  scope = 'history',
  loaded = [],
  load,
  normalize = (item) => item,
  initialPager = {},
  signal,
  onProgress = () => {},
  delayMs = 180,
  maxPages = 1000,
  merge = (_previous, incoming) => incoming
}) {
  abort(signal)
  if (scope === 'loaded')
    return { key, label, scope, feeds: [...loaded], complete: true, warnings: [] }
  const rows = new Map()
  const visited = new Set()
  let pager = { ...initialPager }
  let total = null
  let stagnant = 0
  try {
    for (let page = 0; page < maxPages; page++) {
      abort(signal)
      const cursor = JSON.stringify(pager)
      if (visited.has(cursor)) throw new Error('后续位置没有继续前进')
      visited.add(cursor)
      const result = await load(pager)
      abort(signal)
      if (Number(result?.code) !== 0 || !Array.isArray(result.feeds))
        throw new Error(result?.message || '内容暂未读取成功')
      const previous = JSON.stringify([...rows.values()])
      for (const [index, raw] of result.feeds.entries()) {
        const record = normalize(raw, {
          index,
          start: result.start ?? pager.start ?? pager.pos ?? 0,
          total: result.total
        })
        if (record?.tid) rows.set(record.tid, merge(rows.get(record.tid), record))
      }
      if (Number.isFinite(Number(result.total)) && result.total != null)
        total = Math.max(total || 0, Number(result.total))
      onProgress({ key, label, count: rows.size, pages: page + 1 })
      if (result.incompleteReason) throw new Error(result.incompleteReason)
      if (scope === 'recent')
        return { key, label, scope, feeds: [...rows.values()], total, complete: true, warnings: [] }
      if ([false, 0, '0'].includes(result.hasMore)) {
        if (total && rows.size < total)
          throw new Error(`已读取 ${rows.size} / ${total} 条，后续内容不可读取`)
        return { key, label, scope, feeds: [...rows.values()], total, complete: true, warnings: [] }
      }
      stagnant = previous === JSON.stringify([...rows.values()]) ? stagnant + 1 : 0
      if (stagnant >= 3) throw new Error('连续返回重复或空白内容')
      if (!result.pager || JSON.stringify(result.pager) === cursor)
        throw new Error('没有返回后续内容的位置')
      pager = result.pager
      if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
    throw new Error('本次已达到读取上限，已保留目前可读取内容')
  } catch (error) {
    abort(signal)
    if (error?.name === 'AbortError') throw error
    return {
      key,
      label,
      scope,
      feeds: [...rows.values()],
      total,
      complete: false,
      warnings: [`${label}：${error?.message || '暂未读取完整'}。已保留可读取部分。`]
    }
  }
}

export function archiveSectionPayload(section, makePayload) {
  return section.feeds.map((feed) => ({
    ...makePayload(feed),
    tid: `${section.key}__${feed.tid}`,
    archivePostId: feed.archivePostId || feed.tid,
    archiveSection: section.key
  }))
}

export function archivePageResult(key, result, pager, { pageSize = 20, minYear = 2010 } = {}) {
  if (Number(result?.code) !== 0) return result
  const field =
    { blog: 'blogs', messageBoard: 'comments', fav: 'favList', scheduled: 'msglist' }[key] ||
    'feeds'
  if (!Array.isArray(result[field])) throw new Error('返回的内容列表不完整')
  const feeds = result[field]
  let next, hasMore
  if (['blog', 'messageBoard', 'fav', 'scheduled'].includes(key)) {
    const offset = key === 'blog' || key === 'scheduled' ? 'pos' : 'start'
    const start = Number(result.start ?? pager[offset]) || 0
    next = { ...pager, [offset]: start + feeds.length }
    hasMore = shouldContinuePagination({
      serverHasMore: result.hasMore,
      cursorMoved: next[offset] > start,
      itemCount: feeds.length,
      pageSize: Number(pager.num) || pageSize,
      nextOffset: next[offset],
      total: Number(result.total) || 0
    })
  } else if (key === 'lastYear') {
    const year = Number(result.pager?.year || pager.year)
    next = {
      ...pager,
      year: result.hasMore ? year : year - 1,
      count: result.hasMore ? Number(pager.count || pageSize) + pageSize : pageSize
    }
    hasMore = next.year >= minYear
  } else {
    next = { ...pager, ...result.pager }
    hasMore = shouldContinuePagination({
      serverHasMore: result.hasMore,
      continueOnCursorProgress: ['friend', 'special'].includes(key),
      cursorMoved: JSON.stringify(next) !== JSON.stringify(pager),
      itemCount: feeds.length,
      pageSize
    })
  }
  return {
    code: 0,
    feeds,
    pager: next,
    hasMore,
    start: result.start,
    total: result.total,
    incompleteReason: key === 'lastYear' ? result.emptyDescription : ''
  }
}
