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
