import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createGroupPhotoReader,
  isGroupAlbumId,
  normalizeGroupPage,
  readGroupFeedPage
} from '../src/shared/group-space.js'

const groupId = '123456'
const albumId = 'album-1'
const photo = {
  lloc: 'photo-1',
  realLloc: 'original-1',
  uUploadTime: 1770000000,
  photourl: {
    0: { url: 'https://a.qpic.cn/raw.jpg' },
    1: { url: 'http://a.photo.store.qq.com/large.jpg' },
    11: { url: 'https://a.qpic.cn/thumb.jpg' }
  }
}
const album = { albumid: albumId, albumname: '旅行', albumnum: 2, uploadnum: 1, picdata: [photo] }
const feed = {
  feedskey: 'feed-1',
  singlefeed: {
    1: { user: { nickname: '成员' } },
    5: album,
    9: { remark: '春天' },
    11: { num: 3 },
    30: { data_num: 1 }
  }
}
const page = (section, data, opts) =>
  normalizeGroupPage({ ret: 0, data }, { groupId, section, ...opts })

test('群相册封面和动态预览使用各自尺寸，保留原图、所属相册及互动数', () => {
  const [cover] = page('albums', { all_album_list_data: [feed] }).data.items
  assert.equal(cover.total, 2)
  assert.equal(cover.cover, 'https://a.qpic.cn/thumb.jpg')
  for (const section of ['feeds', 'related']) {
    const [post] = page(section, { all_feeds_data: [feed] }).data.items
    assert.equal(post.albumId, cover.id)
    assert.equal(post.author, '成员')
    assert.equal(post.text, '春天')
    assert.equal(post.likes, 3)
    assert.equal(post.comments, 1)
    assert.equal(post.photos[0].raw, 'https://a.qpic.cn/raw.jpg')
    assert.equal(post.photos[0].url, 'https://a.photo.store.qq.com/large.jpg')
    assert.equal(post.photos[0].id, 'original-1')
    assert.equal(post.photos[0].uploadtime, photo.uUploadTime)
  }
  assert.deepEqual(page('related', { all_feeds_data: [] }).data.items, [])
})

test('与我相关从原动态提取照片和相册，区分同一张照片上的评论与赞', () => {
  const image = { ...photo, picname: '合照', pic_host_nick: { nick: '拍摄者' } }
  const original = { 2: { cellid: albumId, subid: 'feed' }, 5: { picdata: [image] } }
  const like = {
    0: { time: 1770000000 },
    1: { user: { uin: '12345', nickname: '群友' } },
    14: { original_data: original }
  }
  const comment = { ...like, 3: {}, 4: { summary: '新年快乐' } }
  const [a, b] = page('related', {
    all_feeds_data: [{ singlefeed: like }, { singlefeed: comment }]
  }).data.items
  assert.notEqual(a.id, b.id)
  assert.equal(a.interaction, 'like')
  assert.equal(b.interaction, 'comment')
  assert.equal(b.text, '新年快乐')
  assert.equal(a.albumId, albumId)
  assert.equal(b.photos[0].ownername, '拍摄者')
  assert.equal(b.photos[0].name, '合照')
})

test('群动态和与我相关遇到空页时检查一次后续内容', async () => {
  for (const section of ['feeds', 'related']) {
    const get = async (second) => {
      const calls = []
      const result = await readGroupFeedPage({ section, cursor: '' }, (payload) => {
        calls.push(payload.cursor)
        return page(
          section,
          payload.cursor
            ? second
            : {
                all_feeds_data: [],
                hasmore: 1,
                attach_info: 'next',
                auto_load: 0
              },
          payload
        )
      })
      assert.deepEqual(calls, ['', 'next'])
      return result
    }
    const older = await get({ all_feeds_data: [feed], hasmore: 0 })
    assert.equal(older.data.items.length, 1)
    for (const cursor of ['next', 'other']) {
      const empty = await get({ all_feeds_data: [], hasmore: 1, attach_info: cursor, auto_load: 0 })
      assert.equal(empty.code, 0)
      assert.deepEqual(empty.data.items, [])
      assert.equal(empty.data.hasMore, false)
    }
    const denied = await get({ ret: 42, msg: '没有访问权限', all_feeds_data: [] })
    assert.equal(denied.code, 42)
    assert.equal(denied.message, '没有访问权限')
  }
})

test('群动态空列表和无权访问、读取异常分别处理', async () => {
  const first = async (body) =>
    readGroupFeedPage({ section: 'feeds' }, (opts) => normalizeGroupPage(body, opts))
  assert.deepEqual(
    (await first({ ret: 0, data: { all_feeds_data: [], hasmore: 0 } })).data.items,
    []
  )
  assert.equal((await first({ ret: 42, msg: '没有访问权限' })).code, 42)
  assert.notEqual((await first({ ret: 0, data: {} })).code, 0)
  await assert.rejects(
    readGroupFeedPage({ section: 'feeds' }, async () => {
      throw new Error('网络异常')
    }),
    /网络异常/
  )
})

test('群相册翻页按服务端实际页长和游标推进，浏览、下载和刷新互不干扰', async () => {
  const request = async ({ start, cursor, section, albumId: id, groupId: gid }) => {
    assert.deepEqual([gid, id, section], [groupId, albumId, 'photos'])
    assert.equal(cursor, start ? 'next-page' : '')
    return page(
      section,
      {
        albuminfo: { qunid: groupId, total: 2 },
        photolist: start ? [photo, { ...photo, realLloc: 'original-2' }] : [photo],
        hasmore: start ? 0 : 1,
        attach_info: start ? '' : 'next-page'
      },
      { start, cursor }
    )
  }
  const view = createGroupPhotoReader({ groupId, albumId }, request)
  const download = createGroupPhotoReader({ groupId, albumId }, request)
  const first = await view(0)
  assert.equal(first.data.nextPageStart, 1)
  assert.equal(first.data.totalInAlbum, 2)
  await download(0)
  await assert.rejects(view(40), /分页/)
  for (const read of [view, download]) {
    const last = await read(1)
    assert.deepEqual(
      last.data.photoList.map((p) => p.id),
      ['original-2']
    )
    assert.equal(last.data.hasMore, false)
    assert.equal((await read(0)).data.photoList.length, 1)
  }
})

test('群文件使用独立错误码，按 next_index 翻页，区分文件和文件夹', () => {
  const read = (body, start = 0) => normalizeGroupPage(body, { section: 'files', start })
  const list = read({
    ec: 0,
    total_cnt: 11,
    next_index: 10,
    file_list: [
      { id: '/dir', name: '照片', type: 2 },
      { id: '/doc', name: '文件', type: 1, size: 42 }
    ]
  }).data
  assert.deepEqual(
    list.items.map((f) => f.folder),
    [true, false]
  )
  assert.equal(list.next, 10)
  assert.equal(list.hasMore, true)
  assert.equal(
    read({ ec: 0, total_cnt: 11, next_index: 11, file_list: [{ id: '/end' }] }, 10).data.hasMore,
    false
  )
  assert.deepEqual(read({ ec: 0, total_cnt: 0 }).data.items, [])
  assert.equal(read({ ec: 52 }).code, 52)
  assert.notEqual(read({}).code, 0)
})

test('权限、错群、残缺页和停滞游标不能变成空相册或无限翻页', async () => {
  const failure = normalizeGroupPage({ ret: -1, msg: '拒绝访问' }, { section: 'photos' })
  assert.equal(failure.message, '拒绝访问')
  await assert.rejects(
    createGroupPhotoReader({ groupId, albumId }, async () => failure)(0),
    /拒绝访问/
  )
  assert.notEqual(page('photos', { albuminfo: { qunid: '555555' }, photolist: [photo] }).code, 0)
  assert.notEqual(page('albums', { all_album_list_data: [{}] }).code, 0)
  assert.notEqual(page('feeds', { all_feeds_data: [], hasmore: 1 }).code, 0)
  assert.notEqual(
    page('feeds', { all_feeds_data: [feed], hasmore: 1, attach_info: 'same' }, { cursor: 'same' })
      .code,
    0
  )
  const bad = page('photos', {
    photolist: [
      { lloc: 'x', rawurl: 'https://a.qpic.cn.example.org/raw', url: 'file:///tmp/image' }
    ]
  }).data.items[0]
  assert.equal(bad.raw, '')
  assert.equal(bad.url, '')
})

test('群相册首屏以创建人字段识别相册归属，上传人只对应自己的照片', async () => {
  const info = {
    albumid: albumId,
    qunid: groupId,
    total: 2,
    createUin: '20002',
    createtime: 1680000000,
    lastuploadtime: 1690000000,
    desc: '活动记录'
  }
  const first = {
    ...photo,
    uploadUin: '10001',
    pic_host_nick: { uin: '10001', nick: '小林' },
    commentcount: 4,
    likecount: 2
  }
  const creatorPhoto = { ...photo, realLloc: 'b', pic_host_nick: { uin: '20002', nick: '小安' } }
  const result = page('photos', { albuminfo: info, photolist: [first, creatorPhoto] }, { albumId })
  const reader = createGroupPhotoReader({ groupId, albumId }, async () => result)
  const { albumInfo, photoList } = (await reader(0)).data
  assert.equal(albumInfo.creator, '20002')
  assert.equal(albumInfo.creatorName, '小安')
  assert.equal(albumInfo.createdAt, info.createtime)
  assert.equal(albumInfo.desc, info.desc)
  assert.equal(albumInfo.lastuploadtime, info.lastuploadtime)
  assert.equal(photoList[0].owner, '10001')
  assert.equal(photoList[0].ownername, '小林')
  assert.equal(photoList[0].commentNum, 4)
  assert.equal(photoList[0].praiseNum, 2)
  const other = page('photos', { albuminfo: info, photolist: [first] }, { albumId }).data
  assert.equal(other.albumInfo.creatorName, '')
  assert.equal(
    page('photos', { albuminfo: info, photolist: [first] }, { albumId, start: 1 }).data.albumInfo,
    undefined
  )
})

test('动态保留可见的点赞人、评论与回复。缺少有效账号时不生成可进入的身份', () => {
  const user = { uin: 34567, nickname: '林林' }
  const cells = {
    1: { user },
    5: album,
    10: {
      comments: [
        {
          user,
          date: 1700000000,
          content: '一起出游',
          replys: [{ user: { uin: 0, nickname: '匿名' }, content: '好' }]
        }
      ]
    },
    11: { likemans: [{ user }] }
  }
  const [post] = page('feeds', { all_feeds_data: [{ feedskey: 'p', singlefeed: cells }] }).data
    .items
  assert.equal(post.uin, '34567')
  assert.equal(post.likes, 1)
  assert.equal(post.comments, 1)
  assert.deepEqual(post.likers, [{ uin: '34567', name: '林林' }])
  assert.equal(post.inlineComments[0].publishedAt, 1700000000)
  assert.equal(post.inlineComments[0].responses[0].uin, '')
  assert.equal(post.inlineComments[0].responses[0].name, '匿名')
})

test('群相册保留特殊字符并可翻到末页', async () => {
  const id = 'a1.-w*!!'
  assert.equal(isGroupAlbumId(id), true)
  for (const invalid of ['a/b', '..&cmd=other', '?bad', '', 'a'.repeat(129), null, ['a']]) {
    assert.equal(isGroupAlbumId(invalid), false)
  }
  const read = createGroupPhotoReader({ groupId, albumId: id }, async (params) => {
    assert.equal(params.albumId, id)
    const { start, cursor } = params
    assert.equal(cursor, start ? 'second' : '')
    return page(
      'photos',
      {
        albuminfo: { albumid: id, qunid: groupId, total: 57 },
        photolist: Array.from({ length: start ? 17 : 40 }, (_, i) => ({
          ...photo,
          realLloc: 'photo-' + (start + i)
        })),
        attach_info: start ? '' : 'second'
      },
      params
    )
  })
  const first = await read(0)
  assert.equal(first.data.hasMore, true)
  assert.equal(first.data.nextPageStart, 40)
  const last = await read(first.data.nextPageStart)
  assert.equal(last.data.hasMore, false)
  assert.equal(new Set([...first.data.photoList, ...last.data.photoList].map((p) => p.id)).size, 57)
})

test('群回收站按影像和相册独立翻页，删除者只来自删除记录', () => {
  const restored = page('recyclePhotos', {
    ret: 0,
    total: 2,
    photos: [
      {
        id: 'p1',
        url: 'http://a.qpic.cn/s',
        burl: 'https://a.qpic.cn/b',
        name: '合照',
        owner: 12345,
        ownername: '上传人',
        bheight: 100,
        bwidth: 200,
        commentcnt: 2,
        uploadtime: 1700000000
      }
    ]
  })
  const p = restored.data.items[0]
  assert.deepEqual(
    [p.pre, p.url, p.width, p.height, p.owner, p.ownername, p.commentNum],
    ['https://a.qpic.cn/s', 'https://a.qpic.cn/b', 200, 100, '12345', '上传人', 2]
  )
  assert.equal(restored.data.hasMore, true)
  assert.equal(restored.data.next, 1)
  const albums = page('recycleAlbums', {
    total: 1,
    album: [
      {
        id: 'a',
        title: '旅行',
        photocnt: 5,
        createuin: 22222,
        coverurl: 'https://invalid.example/cover'
      }
    ]
  })
  assert.deepEqual(albums.data.items, [
    { id: 'a', name: '旅行', total: 5, desc: '', creator: '22222', cover: '' }
  ])
  const entry = {
    nick_uin: 67890,
    nick_name: '操作者',
    title: '合照',
    type: 2,
    deltime: 1701000000
  }
  const history = page('deletions', { total: 100, delmes: [entry, { ...entry, type: 1 }] })
  assert.equal(history.data.hasMore, false)
  assert.deepEqual(
    history.data.items.map((x) => x.kind),
    ['影像', '相册']
  )
  assert.notEqual(history.data.items[0].id, history.data.items[1].id)
  assert.equal(history.data.items[0].uin, '67890')
  assert.equal(history.data.items[0].time, 1701000000)
  assert.deepEqual(page('deletions', { total: 0 }).data.items, [])
  assert.equal(page('recyclePhotos', { ret: 0, total: 3 }).code, -1)
  assert.deepEqual(page('recycleAlbums', { ret: -10001, msg: '请稍后重试' }), {
    code: -10001,
    message: '请稍后重试'
  })
})
