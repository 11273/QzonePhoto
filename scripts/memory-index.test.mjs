import { test } from 'node:test'
import assert from 'node:assert/strict'
import { memoryDay, recordPeople } from '../src/shared/memory-index.mjs'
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

test('离线筛选按账号区分同名参与者，日期按北京时间计算', () => {
  const people = recordPeople({
    uin: self,
    author: '同名',
    content: '@{uin:20002,nick:同名}',
    comments: [{ uin: peer, name: '同名' }]
  })
  assert.deepEqual([...people.keys()], [self, peer])
  assert.ok(people.get(peer).actions.has('被提到'))
  assert.equal(recordPeople({ section: 'groupFiles', uin: self }).size, 0)
  assert.equal(memoryDay(day - 1), '2024-02-28')
  assert.equal(memoryDay(day), '2024-02-29')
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
