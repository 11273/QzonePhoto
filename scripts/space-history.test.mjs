import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeNotices } from '../src/shared/group-space.js'
import { collectAlbumFaces } from '../src/renderer/src/utils/albumFaces.js'
import { albumFaceCounts, normalizeSpaceHistory } from '../src/shared/space-history.mjs'
import { visitorMetrics, visitorPage } from '../src/shared/visitor-records.mjs'
import { normalizeFeedArchive, buildFeedArchiveFiles } from '../src/shared/feed-archive.mjs'
import { saveHistory } from '../src/renderer/src/utils/historyArchive.js'

async function exportHistory(key, items) {
  let result
  const store = {
    begin: () => ({ updateSection() {}, update() {} }),
    save: (_, input) => {
      const data = normalizeFeedArchive(input)
      const saved = Object.fromEntries(
        data.assets.map((a) => [a.id, { file: 'images/' + a.id + '.gif' }])
      )
      result = buildFeedArchiveFiles(data, saved)
    },
    fail: (_, e) => {
      throw e
    }
  }
  await saveHistory(store, () => '10001', key, items, '测试')
  return result
}

test('访客按方向展示，保留不同时间的来访，匿名访客不带身份信息', async () => {
  assert.deepEqual(
    visitorMetrics({
      modvisitcount: [
        { mod: 0, totalcount: 30, todaycount: 0 },
        { mod: 8, totalcount: 5 },
        { mod: 43, totalcount: 2 }
      ]
    }),
    { views: 30, today: 0, spaceBlocked: 5, albumBlocked: 2 }
  )
  assert.equal(visitorMetrics({}).albumBlocked, null)
  const data = {
    totalpage: 4,
    items: [
      { uin: 11111, time: 1700000000 },
      { uin: 11111, time: 1700000060 },
      {
        uin: 22222,
        name: '隐藏名字',
        time: 1700000030,
        is_hide_visit: 1,
        img: 'https://a.qq.com/secret'
      }
    ],
    visitto_items: [{ uin: 33333, time: 1700000000 }]
  }
  const incoming = visitorPage(data, false, 1)
  const outgoing = visitorPage(data, true, 1)
  assert.equal(incoming.totalPages, 4)
  assert.notEqual(incoming.items[0].key, incoming.items[1].key)
  assert.equal(incoming.items[2].anonymous, true)
  assert.equal(outgoing.items[0].uin, '33333')
  assert.equal(outgoing.totalPages, 1)
  assert.notEqual(visitorPage({ items: [] }, true, 1).code, 0)
  const { html, json } = await exportHistory('visitors', incoming.items)
  assert.match(html, /隐身访客/)
  assert.doesNotMatch(html + json, /隐藏名字|22222|secret/)
})
test('老应用保留无日期的条目，忽略重复应用和无效时间', async () => {
  const { items } = normalizeSpaceHistory('apps', {
    applist: [
      { appid: 1, app_alias: '应用甲', install_time: '0' },
      { appid: 2, app_alias: '应用乙', lastplay_time: 1700000000 },
      { appid: 2, app_alias: '应用丙' }
    ]
  })
  assert.equal(items.length, 2)
  assert.equal(items[0].name, '应用乙')
  const { html } = await exportHistory('apps', items)
  assert.match(html, /未记录时间/)
  assert.match(html, /最近使用/)
  assert.doesNotMatch(html, /1970年|老应用的QQ空间/)
  assert.notEqual(normalizeSpaceHistory('apps', {}).code, 0)
})
test('装扮只展示历史保存项，封面优先，离线文件使用本地素材', async () => {
  const { items } = normalizeSpaceHistory('dress', {
    data: {
      now: [{ id: 22 }],
      history: [
        { time: 1700000000, itemlist: '14_123_0|27_456_0|27_456_1|27_bad|54_http://example.org' }
      ]
    }
  })
  assert.equal(items.length, 1)
  assert.equal(items[0].pictures.length, 2)
  assert.match(items[0].pictures[0], /\/8\/456_1.gif$/)
  const { html, json } = await exportHistory('dress', items)
  assert.match(html, /历史装扮/)
  assert.match(html, /images\/image-/)
  assert.doesNotMatch(json + html, /gtimg.cn|example.org/)
})
test('好友关系只采用有效的官方时间', async () => {
  const read = (time) =>
    normalizeSpaceHistory('friendship', { data: { addFriendTime: time, systemTime: 1700086400 } })
      .items
  assert.deepEqual(read(0), [])
  assert.deepEqual(read(1800000000), [])
  assert.equal(read(1700000000)[0].days, 2)
  const { html } = await exportHistory('friendship', [
    { ...read(1700000000)[0], name: '好友甲', uin: '10002' }
  ])
  assert.match(html, /好友甲/)
  assert.match(html, /成为 QQ 好友/)
})
test('公告保留单份置顶与可见图片，区分空列表、权限和登录问题', () => {
  const first = {
    fid: 'first',
    u: 10001,
    pinned: 1,
    msg: { title: '公告', text: '公告', pics: [{ id: 'valid-1' }, { id: '../bad' }] },
    read_num: 8
  }
  const page = normalizeNotices({
    ec: 0,
    role: 1,
    inst: [first],
    feeds: [first, { fid: 'second', msg: { text: '第二条 &amp; 说明' } }],
    ui: { 10001: { n: '群主' } },
    sta: 1,
    next_index: -3
  })
  assert.equal(page.data.items.length, 2)
  assert.equal(page.data.items[0].photos.length, 1)
  assert.equal(page.data.items[0].author, '群主')
  assert.equal(page.data.items[0].readLabel, '')
  assert.equal(page.data.items[0].text, '')
  assert.equal(page.data.items[1].text, '第二条 & 说明')
  assert.equal(page.data.cursor, '-3')
  assert.equal(page.data.hasMore, true)
  assert.equal(
    normalizeNotices({ ec: 0, sta: 1, next_index: null, feeds: [first] }).data.hasMore,
    false
  )
  assert.equal(normalizeNotices({ ec: 0, feeds: [] }).data.items.length, 0)
  assert.equal(normalizeNotices({ ec: 2 }).code, -41001)
  assert.equal(normalizeNotices({ ec: 13 }).code, 13)
  assert.notEqual(normalizeNotices({}).code, 0)
})

test('面孔墙仅统计本相册已加载的照片，离线页不含人脸数据和远程地址', async () => {
  const face = { targetnick: '未公开昵称', faceUrl: 'private.jpg', faceid: 'hidden' }
  const response = albumFaceCounts(
    {
      data: {
        photos: [
          { picKey: 'one', albumId: 'a', faceList: [face, face] },
          { picKey: 'two', albumId: 'a', faceList: null },
          { picKey: 'three', albumId: 'a', faceList: [face] },
          { picKey: 'four', albumId: 'b', faceList: [face] }
        ]
      }
    },
    'a'
  )
  assert.deepEqual(response.items, [
    { key: 'one', count: 2 },
    { key: 'two', count: 0 },
    { key: 'three', count: 1 }
  ])
  const photos = ['one', 'two', 'video'].map((lloc) => ({
    lloc,
    is_video: lloc === 'video',
    url: 'https://a.qpic.cn/' + lloc + '.jpg'
  }))
  const states = []
  await collectAlbumFaces({
    photos,
    albumId: 'a',
    read: async () => response,
    active: () => true,
    progress: (v) => states.push(v)
  })
  const result = states.at(-1)
  assert.equal(result.checked, 2)
  assert.equal(result.total, 2)
  assert.equal(result.items.length, 1)
  const { html, json } = await exportHistory('faces', result.items)
  assert.match(html, /2 处面孔记录/)
  assert.match(html, /images\/image-/)
  assert.doesNotMatch(html + json, /private.jpg|未公开昵称|faceid|qpic.cn/)
  let current = true
  const events = []
  await collectAlbumFaces({
    photos,
    albumId: 'a',
    read: async () => {
      current = false
      return response
    },
    active: () => current,
    progress: (v) => events.push(v)
  })
  assert.equal(events.length, 1)
  assert.equal(events[0].checked, 0)
})
