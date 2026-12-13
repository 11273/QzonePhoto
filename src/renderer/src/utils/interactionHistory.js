import { normalizeMobileInteractions } from '../../../shared/interaction-history.mjs'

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

export async function loadInteractionPage(pager, { read, normalizeWeb, pageSize }) {
  const active = activeSources(pager)
  const replies = await Promise.allSettled(
    active.map(async (key) => {
      const source = sources[key]
      const previous = pager[key].params
      const response = await read(source.method, {
        ...previous,
        ...(key === 'web' ? { count: pageSize } : {})
      })
      if (Number(response?.code) !== 0 || !Array.isArray(response?.feeds))
        throw new Error('读取失败')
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
