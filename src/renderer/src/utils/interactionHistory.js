import { normalizeMobileInteractions } from '../../../shared/interaction-history.mjs'
import {
  classifyContentLoadFailure,
  CONTENT_LOAD_REASON
} from '../../../shared/content-load-state.js'
import { retryPageRequest } from './paginationGuard.js'

const sources = {
  web: { label: '网页端', method: 'getAboutMeFeeds', params: { offset: 0 } },
  mobile: {
    label: '移动端通知',
    method: 'getMobileInteractions',
    params: { stream: 1, cursor: '' }
  },
  mobilePosts: {
    label: '移动端动态',
    method: 'getMobileInteractions',
    params: { stream: 2, cursor: '' }
  }
}

export const initialInteractionPager = () =>
  Object.fromEntries(
    Object.entries(sources).map(([key, source]) => [key, { params: { ...source.params } }])
  )

const activeSources = (pager) =>
  Object.keys(sources).filter((key) => !pager[key]?.done && !pager[key]?.error)

export const interactionWarnings = (pager) =>
  Object.keys(sources)
    .filter((key) => pager[key]?.error)
    .map((key) => pager[key].error)

export const retryInteractionSources = (pager) =>
  Object.fromEntries(
    Object.entries(pager).map(([key, state]) => [
      key,
      state.error ? { params: state.params } : state
    ])
  )

const temporaryReasons = new Set([
  CONTENT_LOAD_REASON.NETWORK,
  CONTENT_LOAD_REASON.TIMEOUT,
  CONTENT_LOAD_REASON.SERVER,
  CONTENT_LOAD_REASON.INVALID_RESPONSE
])
const temporaryTransportCodes = new Set([
  'ECONNABORTED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'ERR_NETWORK',
  'ERR_BAD_RESPONSE',
  'EPIPE'
])

export async function loadInteractionPage(
  pager,
  { read, normalizeWeb, pageSize, isCurrent = () => true }
) {
  const active = activeSources(pager)
  const readSource = async (key) => {
    const source = sources[key]
    const previous = pager[key].params
    const response = await retryPageRequest(
      async () => {
        if (!isCurrent()) throw new DOMException('已停止读取互动', 'AbortError')
        const result = await read(source.method, {
          ...previous,
          ...(key === 'web' ? { count: pageSize } : {})
        })
        if (result?.code != null && Number(result.code) !== 0) throw result
        if (!Array.isArray(result?.feeds)) throw new Error('QQ 空间返回的互动数据不完整')
        return result
      },
      {
        attempts: 2,
        delayMs: 500,
        shouldRetry: (error) =>
          isCurrent() &&
          (temporaryTransportCodes.has(error?.code) ||
            temporaryReasons.has(classifyContentLoadFailure(error).reason))
      }
    )
    const records =
      key === 'web'
        ? response.feeds.map(normalizeWeb).filter(Boolean)
        : response.feeds.flatMap((item) => normalizeMobileInteractions(item, previous.stream))
    if (![true, 1, '1', 'true'].includes(response.hasMore))
      return { records, state: { params: previous, done: true } }
    const params = { ...previous, ...response.pager }
    const advanced =
      key === 'web'
        ? Number(params.offset) > Number(previous.offset)
        : Boolean(params.cursor && params.cursor !== previous.cursor)
    if (!advanced)
      return { records, state: { params: previous, error: `${source.label}没有返回下一页位置` } }
    return { records, state: { params } }
  }
  // Both mobile sources share the same endpoint. Let each request finish before
  // reading the next mobile source, while the independent web source can run alongside.
  let mobilePending = Promise.resolve()
  const replies = await Promise.allSettled(
    active.map((key) => {
      if (key === 'web') return readSource(key)
      const pending = mobilePending.then(() => readSource(key))
      mobilePending = pending.catch(() => {})
      return pending
    })
  )
  const next = { ...pager }
  const feeds = []
  let readAny = false
  replies.forEach((reply, index) => {
    const key = active[index]
    if (reply.status === 'fulfilled') {
      readAny = true
      feeds.push(...reply.value.records)
      next[key] = reply.value.state
    } else {
      next[key] = { params: pager[key].params, error: `${sources[key].label}暂时无法读取` }
    }
  })
  const warnings = interactionWarnings(next)
  return {
    code: readAny || !warnings.length ? 0 : -1,
    message: warnings.join('，'),
    pager: next,
    feeds,
    hasMore: activeSources(next).length > 0,
    warnings
  }
}
