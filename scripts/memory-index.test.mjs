import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  birthdayLabel,
  gatherMemories,
  memoryDay,
  memoryHtml,
  profileHistory,
  recordPeople
} from '../src/shared/memory-index.mjs'
import {
  matchesPhoto,
  photoDay,
  photoTimestamp,
  uploadBatch
} from '../src/shared/album-filters.mjs'
import { walkGroupFiles } from '../src/shared/group-file.mjs'

const self = '10001'
const peer = '20002'
const day = Date.UTC(2024, 1, 28, 16)

test('共同回忆按账号归并多份归档里的评论、回复和群互动', () => {
  const content = { uin: self, id: 'a', section: 'posts', content: '文字', publishedAt: day }
  const other = { uin: '30003', name: '同名' }
  const reply = { uin: peer, name: '同名', text: '回复', targetUin: self }
  const record = { ...content, comments: [{ ...other, text: '不收录', responses: [reply] }] }
  const records = [
    record,
    { ...content, id: 'b', likers: [other] },
    { section: 'messageBoard', uin: peer, content: '留言' }
  ]
  const personal = { owner: { uin: self }, records }
  const unrelated = { owner: { uin: '30003' }, records: [record] }
  const group = {
    owner: { groupId: '40004' },
    records: [
      { section: 'groupAlbums', uploaders: [{ uin: peer }, { uin: self }] },
      { section: 'groupFiles', uin: self, uploaders: [{ uin: peer }] },
      { section: 'groupFeeds', uin: peer }
    ]
  }
  const rows = gatherMemories([personal, personal, unrelated, group], self, peer)
  assert.equal(rows.length, 3)
  assert.equal(rows[0].date, '2024-02-29')
  assert.deepEqual(rows[0].replies, ['同名 · 回复'])
  assert.equal(rows[0].action, '回复')
  assert.ok(rows.some((r) => r.action === '上传'))
  assert.deepEqual(gatherMemories([personal], self, self), [])
  assert.deepEqual([...recordPeople({ content: '@{uin:20002,nick:小明}' }).keys()], [peer])
})

test('空间旧貌只对比本人保存过的资料，导出文本不执行外部内容', () => {
  const save = (createdAt, value, uin = self) => ({
    createdAt,
    owner: {
      uin,
      fields: [
        { label: '签名', value },
        { label: '电话', value: '忽略' }
      ]
    }
  })
  const rows = profileHistory(
    [
      save(day, '早'),
      save(day + 1, '早'),
      save(day + 2, '<script>'),
      save(day + 3, '其他', peer),
      null
    ],
    self
  )
  assert.equal(rows.length, 2)
  assert.equal(rows[0].when, day + 2)
  const html = memoryHtml(rows, '<img src="test">')
  assert.doesNotMatch(html, /<script>|<img|忽略|其他/)
  assert.match(html, /&lt;script&gt;/)
  assert.equal(memoryDay(undefined), '')
  assert.equal(memoryDay(day - 1), '2024-02-28')
  assert.equal(birthdayLabel(1, 1, new Date(2025, 11, 31)), '明天生日')
  assert.equal(birthdayLabel(2, 29, new Date(2025, 1, 28)), '')
  assert.equal(birthdayLabel(2, 29, new Date(2024, 1, 22)), '7 天后生日')
})

test('拍摄日期不回退到上传日期，按上传人和批次筛选', () => {
  const photo = {
    owner: peer,
    uploadtime: day / 1000,
    modifytime: day / 1000 + 86400,
    batchId: 'a'
  }
  assert.equal(photoTimestamp(photo), day)
  assert.equal(photoTimestamp(photo, true), 0)
  assert.equal(photoTimestamp({ rawshoottime: '0', shoottime: day }, true), day)
  assert.equal(
    photoDay(photoTimestamp({ rawshoottime: '2012:01:02 13:14:15' }, true)),
    '2012-01-02'
  )
  assert.ok(matchesPhoto(photo, { date: 'unknown', shot: true }))
  assert.ok(matchesPhoto(photo, { owner: peer, batch: 'a', date: photoDay(day) }))
  assert.ok(!matchesPhoto(photo, { owner: self }))
  assert.ok(!matchesPhoto(photo, { batch: 'b' }))
  assert.equal(photoTimestamp({ ...photo, shootTime: day }, true), day)
  assert.equal(uploadBatch({ photos: [photo, photo] }), 'a')
  assert.equal(uploadBatch({ photos: [photo, { batchId: 'b' }] }), '')
  assert.equal(uploadBatch({ photos: [{ batchId: '0' }] }), '')
})

test('全群搜索保留路径、区分 0 次和未知、处理目录循环和中断', async () => {
  const rows = []
  const options = { active: () => true, onPage: (files) => rows.push(...files) }
  const folder = { folder: true, id: 'child', name: '子目录' }
  await walkGroupFiles({
    ...options,
    read: async (id, start) => {
      if (id === 'child') return { items: [{ id: '/', folder: true }, folder, { id: 'b' }] }
      return start
        ? { items: [{ id: 'a', downloads: 0 }] }
        : { items: [folder], hasMore: true, next: 1 }
    }
  })
  assert.deepEqual(
    rows.map((f) => [f.path, f.downloads]),
    [
      ['全部文件', 0],
      ['全部文件 / 子目录', undefined]
    ]
  )
  await assert.rejects(
    walkGroupFiles({ ...options, read: async () => ({ items: [folder], hasMore: true, next: 0 }) }),
    /未读完/
  )
  let active = true
  await walkGroupFiles({
    ...options,
    active: () => active,
    read: async () => {
      active = false
      return { items: [{ id: 'late' }] }
    }
  })
  assert.equal(rows.length, 2)
})
