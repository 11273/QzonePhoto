import { normalizePaginationFlag, shouldContinuePagination } from './paginationGuard.js'

const abort = (signal) => {
  if (signal?.aborted) throw new DOMException('已取消离线保存', 'AbortError')
}

export const archiveWarningText = (value) =>
  String(value || '').replace(/network busy/gi, 'QQ 空间暂时繁忙')

const transientPageFailure = (error) =>
  /network busy|timeout|timed out|ETIMEDOUT|ECONNRESET|暂时繁忙|网络连接异常|网络超时/i.test(
    `${error?.code || ''} ${error?.message || ''}`
  ) || [429, 502, 503, 504].includes(Number(error?.code))

export const SPACE_ARCHIVE_SOURCES = [
  { key: 'home', label: '主页与说说', detail: '文字、照片、视频和互动', own: true },
  { key: 'blog', label: '日志', detail: '全文、排版和正文图片', own: true },
  { key: 'messageBoard', label: '留言板', detail: '楼层、留言、回复和装饰图片', own: true },
  { key: 'fav', label: '我的收藏', detail: '已收藏的内容与原链接' },
  { key: 'share', label: '我的分享', detail: '分享文字、来源链接、封面和评论' },
  {
    key: 'friendShares',
    label: '好友分享',
    detail: '好友分享的说明、原链接和可见封面',
    bounded: true
  },
  {
    key: 'aboutMe',
    label: '与我相关',
    detail: '去重后的点赞、评论、回复、提及和可见的原动态',
    bounded: true
  },
  { key: 'special', label: '特别关心', detail: '当前可读取的关心动态', bounded: true },
  { key: 'lastYear', label: '那年今日', detail: '可读取的历年今日记录' },
  { key: 'scheduled', label: '定时说说', detail: '当前待发布内容' },
  {
    key: 'friend',
    label: '好友动态',
    detail: '按条数保存最近可读取的动态',
    bounded: true
  }
]

export const MAX_ARCHIVE_ITEMS = 10000
export const isArchiveReadLimit = (value) =>
  (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim()))) &&
  Number.isSafeInteger(Number(value)) &&
  Number(value) >= 1 &&
  Number(value) <= MAX_ARCHIVE_ITEMS

export const archiveReadLimit = (key, value) =>
  SPACE_ARCHIVE_SOURCES.find((source) => source.key === key)?.bounded
    ? isArchiveReadLimit(value)
      ? Number(value)
      : 100
    : 0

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
  retryDelayMs = 800,
  maxPages = 1000,
  maxItems = 0,
  mergePage,
  merge = (_previous, incoming) => incoming
}) {
  abort(signal)
  if (scope === 'loaded')
    return { key, label, scope, feeds: [...loaded], complete: true, warnings: [] }
  maxItems = Number.isSafeInteger(maxItems) && maxItems > 0 ? maxItems : 0
  if (maxItems && scope === 'history') scope = 'limited'
  let rows = new Map()
  const visited = new Set()
  let pager = { ...initialPager }
  let total = null
  let stagnant = 0
  const warnings = []
  try {
    for (let page = 0; page < maxPages; page++) {
      abort(signal)
      const cursor = JSON.stringify(pager)
      if (visited.has(cursor)) throw new Error('后续位置没有继续前进')
      visited.add(cursor)
      let result
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          result = await load(pager)
          abort(signal)
          if (Number(result?.code) !== 0 || !Array.isArray(result.feeds))
            throw Object.assign(new Error(result?.message || '内容暂未读取成功'), {
              code: result?.code
            })
          break
        } catch (error) {
          abort(signal)
          if (attempt || !transientPageFailure(error)) throw error
          onProgress({ key, label, count: rows.size, pages: page + 1, retrying: true })
          abort(signal)
          if (retryDelayMs) await new Promise((resolve) => setTimeout(resolve, retryDelayMs))
          abort(signal)
        }
      }
      abort(signal)
      const previous = rows.size
      const normalized = []
      for (const [index, raw] of result.feeds.entries()) {
        const record = normalize(raw, {
          index,
          start: result.start ?? pager.start ?? pager.pos ?? 0,
          total: result.total
        })
        if (record?.tid) {
          if (mergePage) {
            normalized.push(record)
            continue
          }
          if (maxItems && !rows.has(record.tid) && rows.size >= maxItems) break
          rows.set(record.tid, merge(rows.get(record.tid), record))
        }
      }
      if (mergePage) {
        const records = mergePage([...rows.values()], normalized)
        rows = new Map(
          (maxItems ? records.slice(0, maxItems) : records).map((record) => [record.tid, record])
        )
      }
      for (const warning of result.warnings || []) {
        if (!warnings.includes(warning)) warnings.push(warning)
      }
      if (Number.isFinite(Number(result.total)) && result.total != null)
        total = Math.max(total || 0, Number(result.total))
      onProgress({
        key,
        label,
        count: rows.size,
        pages: page + 1,
        total: maxItems
          ? Math.min(total > 0 && total >= rows.size ? total : maxItems, maxItems)
          : total > 0 && total >= rows.size
            ? total
            : null,
        warnings: [...warnings]
      })
      if (result.incompleteReason) throw new Error(result.incompleteReason)
      if (scope === 'recent' || (maxItems && rows.size >= maxItems))
        return {
          key,
          label,
          scope,
          feeds: [...rows.values()],
          total,
          maxItems,
          complete: !warnings.length,
          warnings
        }
      if ([false, 0, '0'].includes(result.hasMore)) {
        if (total && rows.size < total)
          throw new Error(`已读取 ${rows.size} / ${total} 条，后续内容不可读取`)
        return {
          key,
          label,
          scope,
          feeds: [...rows.values()],
          total,
          maxItems,
          complete: !warnings.length,
          warnings
        }
      }
      // Views, likes and HTML metadata can change on a repeated page. Only new
      // record identifiers indicate that history collection moved forward.
      stagnant = previous === rows.size ? stagnant + 1 : 0
      if (stagnant >= 3) {
        if (result.stalledPager) {
          warnings.push(
            `${label}：${result.pager.year} 年的后续分页没有新记录，已保留已读内容并继续较早年份。`
          )
          onProgress({ key, label, count: rows.size, pages: page + 1, warnings: [...warnings] })
          pager = result.stalledPager
          stagnant = 0
          continue
        }
        throw new Error('后续分页没有新记录，已结束重复读取')
      }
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
      maxItems,
      complete: false,
      warnings: [
        ...warnings,
        `${label}：${archiveWarningText(error?.message) || '暂未读取完整'}。已保留可读取部分。`
      ]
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
    const moreInYear = normalizePaginationFlag(result.hasMore) === true
    next = {
      ...pager,
      year: moreInYear ? year : year - 1,
      count: moreInYear ? Number(pager.count || pageSize) + pageSize : pageSize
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
    incompleteReason: key === 'lastYear' ? result.emptyDescription : '',
    ...(key === 'lastYear' &&
    normalizePaginationFlag(result.hasMore) === true &&
    hasMore &&
    Number(next.year) > minYear
      ? { stalledPager: { ...pager, year: next.year - 1, count: pageSize } }
      : {})
  }
}
