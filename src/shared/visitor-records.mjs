const count = (value) =>
  value != null && value !== '' && Number.isSafeInteger(Number(value)) && Number(value) >= 0
    ? Number(value)
    : null

export function visitorMetrics(data) {
  const modules = Array.isArray(data?.modvisitcount) ? data.modvisitcount : []
  const metric = (mod, key = 'totalcount') =>
    count(modules.find((m) => Number(m?.mod) === mod)?.[key])
  return {
    views: metric(0),
    today: metric(0, 'todaycount'),
    spaceBlocked: metric(8) ?? count(data?.noright_totalcount),
    albumBlocked: metric(43)
  }
}

export function visibleVisitors(rows) {
  return rows.flatMap((row, i) => {
    if (!row || typeof row !== 'object') return []
    const time = count(row.time ?? row.visittime ?? row.visitTime ?? row.visit_time) || 0
    if (Number(row.is_hide_visit) || row.anonymous || row.name === '隐身访客') {
      return [{ anonymous: true, name: '隐身访客', time, key: 'hidden-' + time + '-' + i }]
    }
    const uin = String(row.uin || row.visitoruin || row.visitor_uin || row.id || '')
    if (!/^\d{5,12}$/.test(uin)) return []
    return [
      {
        uin,
        key: uin + '-' + time,
        name: String(row.name || row.nick || row.nickname || ''),
        time,
        img: row.img,
        count: count(row.visitcount ?? row.visitCount ?? row.count),
        isFriend: !!Number(row.isFriend),
        haveNewFeeds: !!Number(row.haveNewFeeds)
      }
    ]
  })
}

export function visitorPage(data, outgoing, page) {
  const rows = outgoing
    ? data.visitto_items
    : (data.items ?? data.list ?? data.visitors ?? data.visitor)
  if (!Array.isArray(rows)) return { code: -1, message: '暂未读到此方向的访客记录' }
  const items = visibleVisitors(rows)
  return {
    code: 0,
    items,
    page: outgoing ? 1 : page,
    totalPages:
      outgoing || !rows.length
        ? page
        : Math.max(
            page,
            count(
              data.totalpage ??
                data.totalPage ??
                data.total_page ??
                data.pages ??
                data.pagecount ??
                data.pageCount
            ) || 1
          ),
    total: outgoing
      ? items.length
      : count(data.count ?? data.total ?? data.totalcount ?? data.totalCount),
    blockedCount: count(data.noright_totalcount)
  }
}
