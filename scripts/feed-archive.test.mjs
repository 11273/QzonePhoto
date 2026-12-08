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
  feedArchivePayload
} from '../src/renderer/src/utils/feedArchive.js'

const feed = (tid, extra = {}) => ({
  tid,
  name: '测试用户',
  contentText: `第 ${tid} 条\n正文`,
  abstime: 1700000000,
  ...extra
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
