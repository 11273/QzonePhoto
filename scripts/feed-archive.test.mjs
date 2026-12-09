import assert from 'node:assert/strict'
import test from 'node:test'
import {
  archiveImageUrl,
  archiveVideoUrl,
  buildFeedArchiveFiles,
  normalizeFeedArchive,
  upgradeFeedArchiveSnapshot
} from '../src/shared/feed-archive.mjs'
import {
  collectHomeArchive,
  collectShuoshuoArchive,
  mergeArchiveFeeds,
  expandArchiveLongText,
  feedArchivePayload,
  collectArchiveInteractions
} from '../src/renderer/src/utils/feedArchive.js'
import { collectAllComments, collectAllLikers } from '../src/renderer/src/utils/feedInteractions.js'

const feed = (tid, extra = {}) => ({
  tid,
  name: '测试用户',
  contentText: `第 ${tid} 条\n正文`,
  abstime: 1700000000,
  ...extra
})

test('interaction choices skip unrequested calls and discard inline data without reporting it missing', async () => {
  for (const comments of [false, true])
    for (const likes of [false, true]) {
      const calls = []
      const record = feed('chosen', {
        appid: 311,
        cmtCount: 1,
        likeCount: 1,
        inlineComments: [{ id: 'comment', uin: '20002', text: 'inline comment' }],
        likers: [{ uin: '30003', name: 'inline liker' }]
      })
      const result = await collectArchiveInteractions([record], {
        contentOptions: { comments, likes },
        readComments: async () => {
          calls.push('comments')
          return {
            complete: true,
            comments: [{ id: 'comment', uin: '20002', text: 'complete comment' }]
          }
        },
        readLikers: async () => {
          calls.push('likes')
          return { complete: true, likers: [{ uin: '30003', name: 'complete liker' }] }
        }
      })
      assert.deepEqual(calls, [...(comments ? ['comments'] : []), ...(likes ? ['likes'] : [])])
      assert.equal(result.complete, true)
      assert.deepEqual(result.warnings, [])
      const payload = feedArchivePayload(record)
      assert.equal(payload.comments.length, comments ? 1 : 0)
      assert.equal(payload.likers.length, likes ? 1 : 0)
      assert.equal(payload.cmtCount, 1)
      assert.equal(payload.likeCount, 1)
    }
})

test('excluded content never creates media or participant assets and is recorded as a deliberate choice', () => {
  const snapshot = normalizeFeedArchive({
    contentOptions: { media: false, comments: false, likes: false },
    interactionsComplete: false,
    feeds: [
      feed('selection', {
        uin: '10001',
        cmtCount: 2,
        likeCount: 2,
        commentsComplete: false,
        likesComplete: false,
        contentText: '保留正文[em]e100[/em]',
        media: [
          { origin: 'https://a.qpic.cn/excluded-photo' },
          { type: 'video', raw: 'https://v.qq.com/excluded.mp4' }
        ],
        comments: [
          {
            id: 'comment',
            uin: '20002',
            name: 'excluded-commenter',
            text: 'excluded-comment-body',
            media: [{ origin: 'https://a.qpic.cn/excluded-comment-photo' }]
          }
        ],
        likers: [{ uin: '30003', name: 'excluded-liker' }],
        linkCard: { title: '链接文字保留', thumbnail: 'https://a.qpic.cn/excluded-thumb' },
        archiveDocument: {
          kind: 'blog',
          complete: true,
          blocks: [
            {
              type: 'element',
              tag: 'p',
              children: [
                { type: 'text', text: '段落仍保留' },
                { type: 'media', index: 0 }
              ]
            }
          ]
        }
      })
    ]
  })
  assert.equal(
    snapshot.assets.some((asset) => ['photo', 'video'].includes(asset.kind)),
    false
  )
  assert.equal(snapshot.assets.filter((asset) => asset.kind === 'avatar').length, 1)
  assert.doesNotMatch(JSON.stringify(snapshot), /excluded-|20002|30003/)
  const files = buildFeedArchiveFiles(
    snapshot,
    Object.fromEntries(
      snapshot.assets.map((asset) => [asset.id, { file: `images/${asset.id}.png` }])
    )
  )
  const data = JSON.parse(files.json)
  assert.equal(data.complete, true)
  assert.equal(data.interactionsComplete, true)
  assert.equal(data.records[0].commentsIncluded, false)
  assert.equal(data.records[0].likesIncluded, false)
  assert.equal(data.records[0].mediaIncluded, false)
  assert.deepEqual(data.records[0].comments, [])
  assert.deepEqual(data.records[0].likers, [])
  assert.equal(data.records[0].cmtCount, 2)
  assert.equal(data.records[0].likeCount, 2)
  assert.equal(files.missing, 0)
  assert.match(files.html, /本次未选择保存：图片与视频、评论与回复、点赞名单/)
  assert.match(files.html, /段落仍保留/)
  assert.doesNotMatch(
    files.html,
    /未读全|图片暂未保存|<video|class="archive-comment"|class="archive-likes"/
  )
})

test('HTML archive preserves pure text, long text, times, image order and full mention text', () => {
  const snapshot = normalizeFeedArchive(
    {
      feeds: [
        feed('text', {
          contentText: `${'完整文字'.repeat(1000)}\n@{uin:42,nick:小明,who:1} <script>alert(1)</script>`,
          media: []
        }),
        feed('images', {
          media: [{ origin: 'https://a.qpic.cn/first' }, { origin: 'https://a.qpic.cn/second' }]
        })
      ]
    },
    new Date('2026-12-02T08:00:00Z')
  )
  const files = buildFeedArchiveFiles(snapshot, {
    'image-000001': { file: 'images/image-000001.jpg' },
    'image-000002': { file: 'images/image-000002.png' }
  })
  assert.match(files.html, /完整文字完整文字/)
  assert.match(files.html, /qq-mention">@小明<\/span> &lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.match(files.html, /2023\/11\/15 06:13:20/)
  assert.ok(
    files.html.indexOf('src="images/image-000001.jpg"') <
      files.html.indexOf('src="images/image-000002.png"')
  )
  assert.doesNotMatch(files.html, /src="https?:|onerror=|<iframe|<script>/)
  assert.equal((files.html.match(/<script/g) || []).length, 1)
  assert.match(files.html, /<script src="assets\/archive.js" defer><\/script>/)
  const data = JSON.parse(files.json)
  assert.equal(data.complete, true)
  assert.ok(data.records[0].content.length > 4000)
  assert.equal(data.records[0].publishedAt, 1700000000000)
  assert.doesNotMatch(files.json, /qpic\.cn/)
})

test('QQ emoji in text, mentions and names is saved once and rendered with local assets', () => {
  const snapshot = normalizeFeedArchive({
    ownerUin: '10001',
    ownerName: '[em]e327807[/em]测试',
    feeds: [
      feed('emoji', {
        name: '[em]e327807[/em]测试',
        uin: '10001',
        appid: 311,
        contentText:
          '@{uin:20002,nick:[em]e327807[/em]芜芜木木,who:1}\n我一个电话[em]e401064[/em]\n就有无数个[em]e400846[/em]\n在你屏幕上亲你[em]e400846[/em]XOXO'
      })
    ]
  })
  assert.equal(Object.keys(snapshot.emojis).length, 3)
  assert.equal(snapshot.assets.filter((asset) => asset.kind === 'avatar').length, 1)
  const saved = Object.fromEntries(
    snapshot.assets.map((asset) => [asset.id, { file: `images/${asset.id}.png` }])
  )
  const files = buildFeedArchiveFiles(snapshot, saved)
  assert.equal(files.counts.photos, 0)
  assert.equal(files.counts.emojis, 3)
  assert.equal(files.missing, 0)
  assert.match(files.html, /qq-mention">@<img class="qq-emoji"[^>]+>芜芜木木<\/span>/)
  assert.match(files.html, /亲你<img class="qq-emoji"[^>]+>XOXO/)
  assert.doesNotMatch(files.html, /\[em\]|src="https?:|qzonestyle\.gtimg/)
  const data = JSON.parse(files.json)
  assert.equal(data.complete, true)
  assert.equal(data.records[0].kind, 'say')
  assert.match(data.records[0].richContent, /\[em\]e400846\[\/em\]/)
  assert.doesNotMatch(files.json, /https?:|p_skey/)
  const partial = buildFeedArchiveFiles(snapshot)
  assert.equal(JSON.parse(partial.json).complete, false)
  assert.match(partial.html, /表情暂未保存/)
  assert.doesNotMatch(partial.html, /src=""|\[em\]/)
})

test('resuming an old archive preserves saved photo IDs and adds missing inline emoji', () => {
  const original = {
    version: 1,
    ownerName: '测试',
    assets: [{ id: 'image-000001', urls: ['https://a.qpic.cn/image'] }],
    feeds: [
      {
        id: 'old',
        author: '测试',
        type: '说说',
        publishedAt: 1700000000000,
        content: '你好[em]e100[/em]',
        media: [{ assetId: 'image-000001', video: false }]
      }
    ],
    warnings: [],
    complete: true,
    createdAt: '2026-12-02T08:00:00Z'
  }
  const upgraded = upgradeFeedArchiveSnapshot(original)
  assert.equal(upgraded.assets[0].id, 'image-000001')
  assert.equal(upgraded.emojis.e100, 'image-000002')
  assert.equal(upgraded.feeds[0].media[0].assetId, 'image-000001')
  assert.equal(original.assets.length, 1)
  assert.equal(upgradeFeedArchiveSnapshot(upgraded), upgraded)
  const files = buildFeedArchiveFiles(upgraded, {
    'image-000001': { file: 'images/image-000001.jpg' },
    'image-000002': { file: 'images/image-000002.gif' }
  })
  assert.equal(JSON.parse(files.json).complete, true)
  assert.match(files.html, /你好<img class="qq-emoji"/)
})

test('archive only downloads trusted image addresses and never treats a video stream as its cover', () => {
  for (const url of [
    'file:///etc/passwd',
    'http://127.0.0.1/test',
    'https://a.qpic.cn.evil.test/a',
    'https://evil.test/a',
    'https://user:password@a.qpic.cn/a',
    'https://a.qpic.cn:1234/a'
  ])
    assert.equal(archiveImageUrl(url), '')
  const snapshot = normalizeFeedArchive({
    feeds: [
      feed('media', {
        media: [
          { url: 'https://a.qpic.cn/same', thumb: 'https://a.qpic.cn/thumb' },
          { origin: 'https://a.qpic.cn/same' },
          { type: 'video', url: 'https://a.qq.com/full.mp4' },
          {
            type: 'video',
            thumb: 'https://a.qpic.cn/video-cover',
            url: 'https://a.qq.com/full.mp4'
          },
          { origin: 'https://evil.test/tracker.png' }
        ]
      })
    ]
  })
  assert.equal(snapshot.assets.length, 3)
  assert.equal(snapshot.feeds[0].media.length, 5)
  assert.equal(snapshot.feeds[0].media[0].assetId, snapshot.feeds[0].media[1].assetId)
  const files = buildFeedArchiveFiles(snapshot, { 'image-000001': { file: '../../outside.jpg' } })
  assert.doesNotMatch(files.html, /src="\.\.\//)
  assert.match(files.html, /图片暂未保存/)
  assert.match(files.html, /视频暂未保存/)
  assert.equal(JSON.parse(files.json).complete, false)
})

test('archive video sources retain playback candidates, exclude covers and store only safe local filenames', () => {
  const payload = feedArchivePayload(
    feed('video', {
      media: [
        {
          type: 'video',
          thumb: 'https://a.qpic.cn/cover',
          origin: 'https://v.qq.com/play.m3u8',
          video_download_url: 'https://v.qq.com/full.mp4',
          width: 1080,
          height: 1920
        }
      ]
    })
  )
  const snapshot = normalizeFeedArchive({ feeds: [payload] })
  const video = snapshot.assets.find((asset) => asset.kind === 'video')
  assert.deepEqual(video.urls, ['https://v.qq.com/full.mp4', 'https://v.qq.com/play.m3u8'])
  const cover = snapshot.assets.find((asset) => asset.kind === 'photo')
  assert.deepEqual(cover.urls, ['https://a.qpic.cn/cover'])
  const files = buildFeedArchiveFiles(snapshot, {
    [cover.id]: { file: `images/${cover.id}.png`, width: 540, height: 960 },
    [video.id]: { file: `videos/${video.id}.mp4` }
  })
  assert.equal(files.missing, 0)
  assert.equal(files.counts.photos, 0)
  assert.equal(files.counts.videos, 1)
  assert.equal(files.counts.downloadedVideos, 1)
  assert.match(files.html, /<video controls playsinline preload="none"/)
  assert.match(files.html, /media-src 'self'/)
  assert.doesNotMatch(files.html, /autoplay|data-view-photo/)
  assert.doesNotMatch(files.json, /https?:|videoAssetId|assetId/)
  assert.equal(JSON.parse(files.json).records[0].media[0].height, 960)
  assert.equal(archiveVideoUrl('https://v.gtimg.com/sample.mp4'), 'https://v.gtimg.com/sample.mp4')
  assert.equal(archiveVideoUrl('http://127.0.0.1/sample.mp4'), '')
  assert.equal(archiveVideoUrl('https://v.gtimg.com:444/a.mp4'), '')
  assert.equal(archiveVideoUrl('https://v.gtimg.com.evil.test/a.mp4'), '')
  const unavailable = normalizeFeedArchive({
    feeds: [feed('no-source', { media: [{ type: 'video', thumb: 'https://a.qpic.cn/cover' }] })]
  })
  const missing = buildFeedArchiveFiles(unavailable)
  assert.equal(JSON.parse(missing.json).complete, false)
  assert.match(missing.html, /没有可用播放地址/)
})

test('text-only archives complete without images, retain unknown times and deduplicate records', () => {
  const snapshot = normalizeFeedArchive({
    feeds: [feed('one', { abstime: 0, feedstime: '2008年以前' }), feed('one')]
  })
  const files = buildFeedArchiveFiles(snapshot)
  assert.equal(snapshot.feeds.length, 1)
  assert.equal(files.missing, 0)
  assert.equal(JSON.parse(files.json).complete, true)
  assert.match(files.html, /2008年以前/)
  assert.match(files.html, /0 \/ 0 张图片/)
  assert.throws(() => normalizeFeedArchive({ feeds: [] }), /没有可归档/)
})

test('collector follows all homepage pages and keeps text-only records beyond the visible page', async () => {
  const offsets = []
  const result = await collectHomeArchive({
    delayMs: 0,
    normalize: (item) => item,
    load: async ({ start }) => {
      offsets.push(start)
      return {
        code: 0,
        feeds:
          start === 0
            ? [feed('pinned'), feed('first')]
            : start === 20
              ? [feed('pinned'), feed('second')]
              : [feed('oldest')],
        pager: { start: start + 20 },
        hasMore: start < 40
      }
    }
  })
  assert.deepEqual(offsets, [0, 20, 40])
  assert.deepEqual(
    result.feeds.map((item) => item.tid),
    ['pinned', 'first', 'second', 'oldest']
  )
  assert.equal(result.complete, true)
})

test('page errors and repeated cursors yield an explicitly partial archive rather than silently losing records', async () => {
  for (const failure of ['error', 'stalled']) {
    const result = await collectHomeArchive({
      delayMs: 0,
      normalize: (item) => item,
      load: async ({ start }) => {
        if (!start) return { code: 0, feeds: [feed('kept')], pager: { start: 20 }, hasMore: true }
        if (failure === 'error') throw new Error('network unavailable')
        return { code: 0, feeds: [feed('kept')], pager: { start: 20 }, hasMore: true }
      }
    })
    assert.equal(result.complete, false)
    assert.equal(result.feeds.length, 1)
    assert.equal(result.warnings.length, 1)
    assert.match(buildFeedArchiveFiles(normalizeFeedArchive(result)).html, /没有读完全部动态/)
  }
  await assert.rejects(
    collectHomeArchive({
      normalize: (item) => item,
      load: async () => ({ code: 403, message: '没有读取权限' })
    }),
    /没有读取权限/
  )
})

test('cancel during an outstanding page cannot start an export or issue another request', async () => {
  const controller = new AbortController()
  let completePage
  let requests = 0
  const pending = collectHomeArchive({
    signal: controller.signal,
    delayMs: 0,
    normalize: (item) => item,
    load: () => {
      requests++
      return new Promise((resolve) => {
        completePage = resolve
      })
    }
  })
  controller.abort()
  completePage({ code: 0, feeds: [feed('one')], hasMore: true, pager: { start: 20 } })
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(requests, 1)
})

test('archive supplements older text-only posts and replaces truncated homepage records without duplication', async () => {
  const offsets = []
  const history = await collectShuoshuoArchive({
    delayMs: 0,
    normalize: (raw) => raw,
    load: async ({ pos }) => {
      offsets.push(pos)
      return {
        code: 0,
        total: 3,
        msglist: pos === 0 ? [feed('post-1'), feed('post-2')] : [feed('oldest-text')]
      }
    }
  })
  assert.deepEqual(offsets, [0, 2])
  assert.equal(history.complete, true)
  const records = mergeArchiveFeeds(
    [
      feed('homepage-key', {
        appid: 311,
        uin: '42',
        contentText: 'truncated',
        topicId: '42_post-1__1'
      }),
      feed('album', { appid: 4 })
    ],
    [
      feed('post-1', { uin: '42', contentText: 'complete text' }),
      feed('old-text', { abstime: 1000000000 })
    ]
  )
  assert.equal(records.length, 3)
  assert.equal(records[0].contentText, 'complete text')
  assert.equal(records[0].tid, 'homepage-key')
  assert.equal(records[2].tid, 'old-text')
})

test('only truncated posts request the official detail and a detail failure is explicitly incomplete', async () => {
  const posts = [
    feed('full'),
    feed('long', { archiveNeedsDetail: true, archivePostId: 'long-post' })
  ]
  const requests = []
  const warnings = await expandArchiveLongText(posts, {
    load: async (tid) => {
      requests.push(tid)
      return { code: 0, content: '完整长文'.repeat(500) }
    }
  })
  assert.deepEqual(requests, ['long-post'])
  assert.deepEqual(warnings, [])
  assert.equal(posts[1].contentText.length, 2000)
  const failed = await expandArchiveLongText(posts, {
    load: async () => {
      throw new Error('unavailable')
    }
  })
  assert.match(failed[0], /1 条长说说全文暂未读取成功/)
})

test('archive collects all comment and liker pages, retaining replies and serializable payload fields', async () => {
  const feeds = [
    feed('social', { appid: 311, cmtCount: 3, likeCount: 65, inlineComments: [], likers: [] })
  ]
  const cursors = []
  const result = await collectArchiveInteractions(feeds, {
    readComments: (feed, initial, onPage) =>
      collectAllComments({
        initial,
        onPage,
        expected: feed.cmtCount,
        pageSize: 1,
        requestPage: async (start) =>
          start === 0
            ? {
                code: 0,
                comments: [
                  {
                    id: 'c1',
                    uin: '20002',
                    author: '甲',
                    text: '评论[em]e100[/em]',
                    responses: [
                      { id: 'r1', uin: '20003', author: '乙', text: '回复', responses: [] }
                    ]
                  }
                ],
                hasMore: true
              }
            : {
                code: 0,
                comments: [{ id: 'c2', uin: '20004', author: '丙', text: '第二条', responses: [] }],
                hasMore: false
              }
      }),
    readLikers: (feed, initial, onPage) =>
      collectAllLikers({
        initial,
        onPage,
        expected: feed.likeCount,
        requestPage: async (cursor) => {
          cursors.push(cursor)
          const offset = cursor === '0' ? 0 : 60
          return {
            code: 0,
            total: 65,
            likers: Array.from({ length: offset ? 5 : 60 }, (_, index) => ({
              uin: String(30000 + offset + index),
              name: '点赞者' + (offset + index)
            })),
            nextCursor: '30059',
            hasMore: !offset
          }
        }
      })
  })
  assert.equal(result.complete, true)
  assert.deepEqual(cursors, ['0', '30059'])
  const payload = feedArchivePayload(feeds[0])
  assert.equal(payload.comments.length, 2)
  assert.equal(payload.comments[0].responses.length, 1)
  assert.equal(payload.likers.length, 65)
  assert.equal(payload.commentsComplete, true)
  assert.equal(payload.likesComplete, true)
  assert.doesNotThrow(() => structuredClone(payload))
})

test('failed later interaction pages preserve early data and explicitly mark partial lists', async () => {
  const feeds = [
    feed('partial', { cmtCount: 5, likeCount: 4 }),
    feed('unavailable', {
      cmtCount: 1,
      likeCount: 2,
      commentsFetchable: false,
      likerFetchable: false
    })
  ]
  const result = await collectArchiveInteractions(feeds, {
    readComments: async (_, __, onPage) => {
      onPage([{ id: 'first', text: '已读取内容', responses: [] }])
      throw Error('later page unavailable')
    },
    readLikers: async (_, __, onPage) => {
      onPage([{ uin: '20002', name: '已读取昵称' }])
      throw Error('later page unavailable')
    }
  })
  assert.equal(result.complete, false)
  assert.equal(feeds[0].archiveComments[0].text, '已读取内容')
  assert.equal(feeds[0].archiveLikers[0].name, '已读取昵称')
  assert.equal(result.warnings.length, 2)
  const files = buildFeedArchiveFiles(
    normalizeFeedArchive({
      feeds: feeds.map(feedArchivePayload),
      interactionsComplete: result.complete,
      warnings: result.warnings
    })
  )
  assert.equal(JSON.parse(files.json).complete, false)
  assert.match(files.html, /名单未读全|未读全，已保留可读取部分/)
  assert.match(files.html, /已读取内容/)
})

test('cancelling interaction collection stops before any following page or feed', async () => {
  const controller = new AbortController()
  let calls = 0
  await assert.rejects(
    collectArchiveInteractions(
      [feed('one', { cmtCount: 1, likeCount: 1 }), feed('two', { cmtCount: 1 })],
      {
        signal: controller.signal,
        readComments: async () => {
          calls++
          controller.abort()
          return { comments: [], complete: true }
        },
        readLikers: async () => {
          calls++
          return { likers: [], complete: true }
        }
      }
    ),
    { name: 'AbortError' }
  )
  assert.equal(calls, 1)
})

test('offline social snapshots include local avatars, emoji, attachments, reply targets and exact times without remote markup', () => {
  const snapshot = normalizeFeedArchive({
    feeds: [
      feed('social', {
        isTop: true,
        actionText: '分享了链接',
        likeCount: 1,
        cmtCount: 2,
        commentsComplete: true,
        likesComplete: true,
        linkCard: {
          title: '链接[em]e100[/em]',
          url: 'https://example.com/page?g_tk=secret&test=1',
          thumbnail: 'https://a.qpic.cn/link'
        },
        likers: [{ uin: '20002', name: '甲[em]e100[/em]' }],
        comments: [
          {
            id: 'c1',
            uin: '20002',
            author: '甲',
            text: '第一行\n@{uin:20003,nick:乙,who:1} [em]e100[/em] <img src="https://evil.invalid/pixel">',
            publishedAt: 1700000000,
            media: [{ origin: 'https://a.qpic.cn/attachment' }],
            expectedReplyCount: 1,
            responses: [
              {
                id: 'r1',
                uin: '20003',
                author: '乙',
                targetUin: '20002',
                targetNick: '甲',
                text: '完整回复',
                publishedAt: 1700000100
              }
            ]
          }
        ]
      })
    ]
  })
  const saved = Object.fromEntries(
    snapshot.assets.map((asset) => [asset.id, { file: `images/${asset.id}.png` }])
  )
  const files = buildFeedArchiveFiles(snapshot, saved)
  const data = JSON.parse(files.json)
  assert.equal(data.complete, true)
  assert.equal(files.counts.comments, 2)
  assert.equal(files.counts.likers, 1)
  const comment = data.records[0].comments[0]
  assert.ok(comment.avatar.startsWith('images/'))
  assert.equal(comment.time, '2023/11/15 06:13:20')
  assert.ok(comment.media[0].file.startsWith('images/'))
  assert.equal(comment.responses[0].targetUin, '20002')
  assert.doesNotMatch(files.html, /src="https?:|<img src="https|\[em\]/)
  assert.match(files.html, /&lt;img src=/)
  assert.doesNotMatch(files.json, /secret|avatarAssetId|thumbnailAssetId|videoAssetId|qpic\.cn/)
  assert.match(files.json, /https:\/\/example.com\/page\?test=1/)
})
