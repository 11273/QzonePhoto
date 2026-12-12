const identity = (value) => {
  const id = String(value || '').replace(/^o/, '')
  return /^[1-9]\d{4,19}$/.test(id) ? id : ''
}
const list = (v) => (Array.isArray(v) ? v : [])
const text = (v) => (typeof v === 'string' ? v : '')
export function recordPeople(record) {
  const people = new Map()
  if (['groupFiles', 'groupMembers'].includes(record.section)) return people
  const add = (id, name, action) => {
    id = identity(id)
    if (!id) return
    if (!people.has(id)) people.set(id, { name: text(name), actions: new Set() })
    people.get(id).actions.add(action)
  }
  const mentions = (value) => {
    for (const match of text(value).matchAll(/@\{uin:(\d+),nick:([^,}]+)/g))
      add(match[1], match[2], '被提到')
  }
  add(record.uin, record.author, record.type || '发布')
  mentions(record.richContent || record.content)
  for (const person of list(record.likers)) add(person?.uin, person?.name, '点赞')
  const comments = [...list(record.comments)]
  for (const comment of comments) {
    if (!comment) continue
    add(comment.uin, comment.name, comment.targetUin ? '回复' : '评论')
    add(comment.targetUin, comment.targetNick, '收到回复')
    mentions(comment.text)
    for (const reply of list(comment.responses)) comments.push(reply)
  }
  for (const uploader of list(record.uploaders)) add(uploader?.uin, uploader?.name, '上传')
  return people
}
const dates = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})
export function memoryDay(ms) {
  if (typeof ms !== 'number' || !(ms > 0 && ms < 8640000000000000)) return ''
  return dates.format(ms)
}
export function gatherMemories(archives, account, peer) {
  const self = identity(account)
  const friend = identity(peer)
  if (!self || !friend || self === friend) return []
  const events = new Map()
  for (const archive of archives) {
    const owner = identity(archive?.owner?.uin)
    const group = identity(archive?.owner?.groupId)
    if (!group && ![self, friend].includes(owner)) continue
    for (const row of list(archive?.records)) {
      if (!row || typeof row !== 'object') continue
      const people = recordPeople(row)
      const both = people.has(self) && people.has(friend)
      const board = row.kind === 'messageBoard' || row.section === 'messageBoard'
      const related = row.section === 'aboutMe'
      const direct =
        !group &&
        (board || related) &&
        ((owner === self && people.has(friend)) || (owner === friend && people.has(self)))
      if (!both && !direct) continue
      const actions = people.get(friend)?.actions
      const replies = []
      const stack = [...list(row.comments)]
      for (const c of stack) {
        if (!c) continue
        if ([self, friend].includes(identity(c.uin)) && text(c.text))
          replies.push((text(c.name) || '评论') + ' · ' + c.text)
        for (const r of list(c.responses)) stack.push(r)
      }
      const summary =
        text(row.content) ||
        text(row.document?.title) ||
        text(row.linkCard?.title) ||
        text(row.actionText) ||
        text(row.type) ||
        '互动记录'
      const date = memoryDay(row.publishedAt)
      const key = JSON.stringify([
        group || owner,
        row.section,
        identity(row.uin),
        row.postId || row.id || summary,
        date
      ])
      const event = {
        date,
        when: date ? row.publishedAt : 0,
        title: group ? text(archive.owner.name) || '群空间' : text(row.author) || '空间用户',
        action: actions ? [...actions].join('、') : '收到留言',
        summary,
        replies
      }
      if (!events.has(key) || events.get(key).replies.length < replies.length)
        events.set(key, event)
    }
  }
  return [...events.values()].sort((a, b) => b.when - a.when)
}
export function birthdayLabel(month, day, now = new Date()) {
  if (!month || !day) return ''
  for (let offset = 0; offset <= 7; offset++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
    if (date.getMonth() + 1 === Number(month) && date.getDate() === Number(day))
      return offset === 0 ? '今天生日' : offset === 1 ? '明天生日' : offset + ' 天后生日'
  }
  return ''
}

export function profileHistory(archives, account) {
  const rows = []
  if (!identity(account)) return rows
  for (const a of archives) {
    if (identity(a?.owner?.uin) !== identity(account) || a.owner.groupId) continue
    const fields = list(a.owner.fields).filter(
      (f) => ['签名', '个人说明', '主人寄语'].includes(f?.label) && text(f.value)
    )
    const summary = fields.map((f) => f.label + '　' + f.value).join('\n')
    if (!summary) continue
    const time = Number(a.createdAt) || Date.parse(a.createdAt)
    rows.push({
      date: memoryDay(time),
      when: time || 0,
      title: text(a.owner.name) || '我的空间',
      action: '保存时的资料',
      summary,
      replies: []
    })
  }
  return rows
    .sort((a, b) => b.when - a.when)
    .filter(
      (row, i, sorted) =>
        !i || sorted[i - 1].summary !== row.summary || sorted[i - 1].title !== row.title
    )
}

export function memoryHtml(rows, title) {
  const escape = (v) =>
    String(v || '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
  return (
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><title>' +
    escape(title) +
    '</title><style>body{margin:5vw auto;max-width:660px;padding:0 20px;color:#312a24;background:#fffcf7;font:16px/1.75 system-ui;overflow-wrap:anywhere}article{padding:18px 0;border-top:1px solid #e6dbcc;break-inside:avoid}time{font-size:14px;color:#935026}p,blockquote{white-space:pre-wrap;margin:.4em 0}blockquote{border-left:2px solid #caa680;padding-left:14px;color:#68594c}</style><h1>' +
    escape(title) +
    '</h1><p>从所选归档整理 · ' +
    rows.length +
    ' 条记录</p>' +
    rows
      .map(
        (row) =>
          '<article><time>' +
          escape(row.date || '日期未知') +
          '</time><br><strong>' +
          escape(row.title) +
          '</strong>　' +
          escape(row.action) +
          '<p>' +
          escape(row.summary) +
          '</p>' +
          row.replies.map((r) => '<blockquote>' + escape(r) + '</blockquote>').join('') +
          '</article>'
      )
      .join('') +
    '</html>'
  )
}
