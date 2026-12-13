import { formatDateWithYear, formatTime } from './formatters.js'

export const recordLabels = {
  faces: '面孔墙',
  apps: '老应用',
  dress: '历史装扮',
  friendship: '好友纪念日',
  visitors: '访客记录'
}

export function appDates(app) {
  return (
    [
      app.time && '添加于 ' + formatDateWithYear(app.time),
      app.last && '最近使用 ' + formatDateWithYear(app.last)
    ]
      .filter(Boolean)
      .join(' · ') || '未记录时间'
  )
}

export function historyEntries(key, items) {
  return items.map((row, index) => {
    const base = {
      archiveSection: key,
      tid: key + '-' + index,
      appType: recordLabels[key],
      abstime: row.time
    }
    if (key === 'faces')
      return {
        ...base,
        name: row.name || '相册照片',
        contentText: row.count + ' 处面孔记录',
        media: [{ url: row.url, pre: row.pre }]
      }
    if (key === 'apps')
      return { ...base, abstime: row.last || row.time, name: row.name, contentText: appDates(row) }
    if (key === 'dress')
      return {
        ...base,
        name: row.time
          ? formatDateWithYear(row.time) + ' ' + formatTime(row.time) + ' 保存的装扮'
          : '空间装扮',
        contentText:
          row.count +
          ' 件装扮' +
          (row.pictures.length ? ' · ' + row.pictures.length + ' 张预览图' : ' · 暂无预览图'),
        media: row.pictures.map((url) => ({ url }))
      }
    if (key === 'friendship')
      return {
        ...base,
        name: row.name,
        uin: row.uin,
        contentText:
          '于 ' + formatDateWithYear(row.time) + ' 成为 QQ 好友，保存时已相识 ' + row.days + ' 天'
      }
    if (key === 'visitors')
      return {
        ...base,
        name: row.anonymous ? '隐身访客' : row.name || row.uin,
        uin: row.anonymous ? '' : row.uin,
        contentText: row.direction === 'outgoing' ? '我看过谁' : '谁看过我'
      }
    throw new Error('不支持的空间记录')
  })
}

export async function saveHistory(store, currentAccount, key, items, description) {
  if (store.busy) {
    store.show()
    return
  }
  const label = recordLabels[key]
  const accountUin = currentAccount()
  if (!items.length || !accountUin) return
  const section = { key, label, scope: 'loaded', complete: true, total: items.length }
  const sections = [section]
  const contentOptions = { media: ['dress', 'faces'].includes(key), likes: false, comments: false }
  const task = store.begin({
    accountUin,
    label,
    sections,
    contentOptions,
    scope: 'loaded',
    rangeLabel: '已加载记录',
    isCurrent: () => currentAccount() === accountUin
  })
  if (!task) return
  try {
    const feeds = historyEntries(key, items)
    task.updateSection(key, { state: 'done', count: feeds.length })
    task.update({ completedSections: 1, count: feeds.length })
    await store.save(task, {
      title: label,
      ownerUin: accountUin,
      ownerName: label,
      ownerDescription: description,
      complete: true,
      sections,
      feeds,
      contentOptions
    })
  } catch (e) {
    store.fail(task, e)
  }
}
