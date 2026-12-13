import assert from 'node:assert/strict'
import test from 'node:test'
import { saveGroupArchive } from '../src/renderer/src/utils/groupArchive.js'
import { normalizeGroupPage } from '../src/shared/group-space.js'
import { archiveTelemetryProperties } from '../src/shared/archive-telemetry.mjs'
import { buildFeedArchiveFiles, normalizeFeedArchive } from '../src/shared/feed-archive.mjs'

const groupId = '555555'
const photo = {
  id: 'a',
  raw: 'https://a.qpic.cn/raw.jpg?private=1',
  name: '合照',
  desc: '雪景',
  ownername: '群友',
  uploadtime: 1700000000
}
const album = { id: 'abc', name: '冬日', total: 2, cover: 'https://a.qpic.cn/cover.jpg' }
const pages = (items, extra = {}) => ({ code: 0, data: { items, hasMore: false, ...extra } })
async function collect(options, response) {
  const result = { calls: [], group: { id: groupId, name: '读书会' }, account: '10001' }
  const controller = new AbortController()
  const store = {
    begin(info) {
      result.start = info
      return {
        signal: controller.signal,
        check() {
          if (!info.isCurrent()) controller.abort()
          controller.signal.throwIfAborted()
        },
        shouldStop: () => !!result.stop,
        update() {},
        updateSection() {}
      }
    },
    save(_, input) {
      result.input = input
    },
    fail(_, error) {
      result.error = error
    },
    finishEmpty() {
      result.empty = true
    }
  }
  const request = async (page, meta) => {
    result.calls.push({ ...page, background: meta?.background })
    return response(page, result)
  }
  await saveGroupArchive({
    api: { getGroupPage: request, getQQGroupMembers: request },
    store,
    currentAccount: () => result.account,
    group: result.group,
    scope: 'history',
    delayMs: 0,
    ...options
  })
  return result
}

test('群相册归档固定群和分页，保留照片说明、预览图、视频，并避免把群成员当作群主', async () => {
  const result = await collect(
    { keys: ['groupAlbums', 'groupMembers'] },
    ({ section, start }, state) => {
      state.group.id = '777777'
      state.group.name = '另一个群'
      if (section === 'memberProfiles')
        return pages([{ uin: '20002', qqAge: 12, joined: 1600000000 }])
      if (section === 'albums') return pages([album])
      if (section === 'photos') {
        if (!start)
          return pages([photo], {
            hasMore: true,
            total: 2,
            next: 1,
            cursor: 'next',
            albumInfo: { creator: '20002', creatorName: '小明', createdAt: 1700000000 }
          })
        return pages(
          [
            photo,
            {
              id: 'b',
              is_video: true,
              pre: album.cover,
              video_download_url: 'https://a.qq.com/test.mp4',
              name: '短片'
            }
          ],
          { total: 2 }
        )
      }
      return { code: 0, data: { groupmeminfo: { 20002: { nickname: '小明', remark: '同学' } } } }
    }
  )
  assert.ok(!result.error)
  assert.equal(result.calls.length, 5)
  assert.ok(result.calls.every((call) => call.groupId === groupId && call.background))
  assert.equal(result.calls[2].cursor, 'next')
  assert.equal(result.calls[2].albumId, 'abc')
  assert.equal(result.input.ownerName, '读书会')
  assert.equal(result.input.complete, true)
  const snapshot = normalizeFeedArchive(result.input)
  const saved = Object.fromEntries(
    snapshot.assets.map((a) => [
      a.id,
      { file: a.kind === 'video' ? `videos/${a.id}.mp4` : `images/${a.id}.jpg` }
    ])
  )
  const { html, json, counts } = buildFeedArchiveFiles(snapshot, saved)
  assert.equal(counts.downloadedVideos, 1)
  assert.match(html, /读书会 · 群空间/)
  assert.match(html, /群号 555555/)
  assert.match(html, /合照 · 雪景 · 群友/)
  assert.match(html, /小明/)
  assert.match(html, /备注 同学/)
  assert.match(html, /Q 龄 12 年/)
  assert.doesNotMatch(html + json, /private=1|a\.qpic\.cn|a\.qq\.com/)
  assert.match(html, /创建人 小明/)
  assert.match(html, /创建于 2023/)
  const groupAvatar = snapshot.assets.find((a) => a.id === snapshot.owner.avatarAssetId)
  assert.deepEqual(groupAvatar.urls, ['https://p.qlogo.cn/gh/555555/555555/100'])
  assert.equal(JSON.parse(json).owner.avatar, saved[groupAvatar.id].file)
  const withoutAvatar = buildFeedArchiveFiles(snapshot, { ...saved, [groupAvatar.id]: undefined })
  assert.equal(JSON.parse(withoutAvatar.json).owner.avatar, '')
  assert.equal(JSON.parse(json).owner.uin, '')
  assert.deepEqual(archiveTelemetryProperties(result.start).target, 'groupAlbums+groupMembers')
})

test('已加载群相册列表只保存封面，单册快照只保留已读照片，不请求后续页面', async () => {
  const list = await collect({ keys: ['groupAlbums'], scope: 'loaded', loaded: [album] })
  assert.equal(list.input.feeds[0].media[0].url, album.cover)
  assert.equal(list.calls.length, 0)
  const detail = await collect({
    keys: ['groupAlbum'],
    album,
    scope: 'loaded',
    loaded: [photo],
    contentOptions: { media: false }
  })
  assert.equal(detail.calls.length, 0)
  assert.equal(detail.input.complete, true)
  assert.match(detail.input.feeds[0].contentText, /雪景/)
  assert.deepEqual(normalizeFeedArchive(detail.input).assets, [])
})

test('群动态按唯一记录限量，保留网页附带的互动，已取消的选项不产生缺失提示', async () => {
  const user = { uin: 20002, nickname: '小明' }
  const post = normalizeGroupPage(
    {
      ret: 0,
      data: {
        all_feeds_data: [
          {
            feedskey: 'p',
            singlefeed: {
              1: { user },
              10: {
                num: 1,
                commments: [
                  { user, content: '好看', replynum: 1, replys: [{ user, content: '谢谢' }] }
                ]
              },
              11: { num: 1, likemans: [{ user }] }
            }
          }
        ]
      }
    },
    { section: 'feeds', groupId }
  ).data.items[0]
  const result = await collect(
    { keys: ['groupFeeds', 'groupRelated'], limits: { groupFeeds: 1 } },
    ({ section }) =>
      section === 'feeds'
        ? pages([post, { ...post, id: 'p2' }], { hasMore: true, next: 2 })
        : pages([{ ...post, interaction: 'like' }])
  )
  assert.equal(result.calls.length, 2)
  assert.equal(result.input.sections[0].scope, 'limited')
  const snapshot = normalizeFeedArchive(result.input)
  assert.equal(snapshot.feeds.length, 2)
  assert.equal(snapshot.feeds[0].comments[0].responses[0].text, '谢谢')
  assert.equal(snapshot.feeds[0].likers[0].name, '小明')
  assert.equal(snapshot.interactionsComplete, true)
  const missing = { ...post, likes: 3, comments: 2 }
  const partial = await collect({ keys: ['groupFeeds'], scope: 'loaded', loaded: [missing] })
  assert.equal(partial.input.complete, false)
  const excluded = await collect({
    keys: ['groupFeeds'],
    scope: 'loaded',
    loaded: [missing],
    contentOptions: { likes: false, comments: false }
  })
  assert.equal(excluded.input.complete, true)
  assert.deepEqual(excluded.input.feeds[0].comments, [])
  assert.deepEqual(excluded.input.feeds[0].likers, [])
})

test('群文件目录遍历子目录并防止循环，离线页转义文件名且不请求附件', async () => {
  const folder = { id: '/sub', folder: true, name: '课件' }
  const file = {
    id: 'file',
    folder: false,
    name: '<script>bad()</script>.pdf',
    size: 1024,
    owner: '老师'
  }
  const result = await collect({ keys: ['groupFiles'] }, ({ folderId }) =>
    folderId === '/' ? pages([folder]) : pages([folder, file])
  )
  assert.equal(result.calls.length, 2)
  assert.equal(result.input.feeds.length, 2)
  const snapshot = normalizeFeedArchive(result.input)
  assert.equal(snapshot.assets.length, 0)
  const { html } = buildFeedArchiveFiles(snapshot)
  assert.match(html, /全部文件 \/ 课件 · 1 KB · 老师/)
  assert.match(html, /未下载附件/)
  assert.match(html, /&lt;script&gt;/)
  assert.doesNotMatch(html, /<script>bad/)
  const current = await collect({
    keys: ['groupFiles'],
    scope: 'loaded',
    loaded: [file],
    folderPath: '当前目录'
  })
  assert.match(current.input.feeds[0].contentText, /当前目录/)
  assert.equal(current.calls.length, 0)
})

test('中止保留群相册已读取部分，权限失败标记未读全，切换登录账号不提交', async () => {
  const options = { keys: ['groupAlbum'], album }
  const partial = await collect(options, ({ start }) =>
    start ? { code: -1, message: '无权查看' } : pages([photo], { hasMore: true, next: 1, total: 2 })
  )
  assert.equal(partial.input.complete, false)
  assert.match(partial.input.warnings.join(' '), /无权查看/)
  assert.equal(partial.input.feeds[0].media.length, 1)
  const stopped = await collect(options, (_, state) => {
    state.stop = true
    return pages([photo], { hasMore: true, next: 1, total: 2 })
  })
  assert.equal(stopped.calls.length, 1)
  assert.equal(stopped.input.complete, false)
  assert.equal(stopped.input.feeds[0].media.length, 1)
  const switched = await collect(options, (_, state) => {
    state.account = '20002'
    return pages([photo])
  })
  assert.equal(switched.input, undefined)
  assert.equal(switched.error, undefined)
  const failed = await collect({ keys: ['groupFiles'] }, () => ({ code: 403, message: '无权读取' }))
  assert.match(failed.error.message, /无权读取/)
  assert.equal(failed.input, undefined)
})

test('目录首屏全群计数含其他文件夹，末页 next_index 为 0，归档按本目录实际结果完成', async () => {
  const result = await collect({ keys: ['groupFiles'] }, ({ start, section }) => {
    const page = normalizeGroupPage(
      {
        ec: 0,
        ...(start ? {} : { total_cnt: 633 }),
        next_index: start ? 0 : 1,
        file_list: [{ id: '/file' + start, type: 1, name: '照片' + start + '.jpg', safe_type: 0 }]
      },
      { section, start }
    )
    assert.equal(page.data.total, start ? 2 : null)
    return page
  })
  assert.equal(result.calls.length, 2)
  assert.equal(result.input.complete, true)
  assert.equal(result.input.feeds.length, 2)
})

test('联合归档只跳到同一相册内可确认的上传批次', async () => {
  const image = { ...photo, batchId: 'batchB', owner: '20002', id: 'b' }
  const post = { id: 'post', albumId: album.id, photos: [image], inlineComments: [], likers: [] }
  const result = await collect({ keys: ['groupAlbums', 'groupFeeds'] }, ({ section }) => {
    if (section === 'albums') return pages([album])
    if (section === 'photos') return pages([{ ...photo, batchId: 'batchA' }, image])
    return pages([post, { ...post, id: 'mix', photos: [image, photo] }])
  })
  const snapshot = normalizeFeedArchive(result.input)
  const { html, json } = buildFeedArchiveFiles(snapshot, {})
  assert.match(html, /data-position="1">查看这次上传/)
  assert.match(html, /data-position="">查看对应相册/)
  assert.doesNotMatch(json, /batchA|batchB/)
})

test('群公告归档保留置顶、日期、正文和配图，支持仅保存文字', async () => {
  const notice = {
    id: 'one',
    title: '活动安排',
    text: '周日集合',
    author: '负责人',
    pinned: true,
    toNew: true,
    readLabel: '2 人已读',
    time: 1700000000,
    photos: [photo]
  }
  const result = await collect({ keys: ['groupNotices'] }, ({ section }) => {
    assert.equal(section, 'notices')
    return pages([notice])
  })
  const snapshot = normalizeFeedArchive(result.input)
  const saved = Object.fromEntries(
    snapshot.assets.map((a) => [a.id, { file: 'images/' + a.id + '.jpg' }])
  )
  const { html, json } = buildFeedArchiveFiles(snapshot, saved)
  for (const word of [
    '群公告',
    '置顶',
    '发给新成员',
    '2 人已读',
    '2023',
    '活动安排',
    '周日集合',
    '负责人'
  ])
    assert.ok(html.includes(word), word)
  assert.doesNotMatch(html + json, /private=1/)
  assert.equal(JSON.parse(json).records[0].media.length, 1)
  const text = await collect({
    keys: ['groupNotices'],
    scope: 'loaded',
    loaded: [notice],
    contentOptions: { media: false }
  })
  assert.equal(text.calls.length, 0)
  assert.deepEqual(text.input.feeds[0].media, [])
})
