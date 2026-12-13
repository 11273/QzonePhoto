import assert from 'node:assert/strict'
import test from 'node:test'
import {
  interactionPostReference,
  mergeInteractionFeeds,
  normalizeMobileInteractions
} from '../src/shared/interaction-history.mjs'
import {
  initialInteractionPager,
  loadInteractionPage,
  retryInteractionSources
} from '../src/renderer/src/utils/interactionHistory.js'
import { collectArchiveSection } from '../src/renderer/src/utils/spaceArchive.js'
import { buildFeedArchiveFiles, normalizeFeedArchive } from '../src/shared/feed-archive.mjs'

const original = {
  cell_id: { cellid: 'sample-post' },
  cell_comm: { appid: 311, time: 1700000000 },
  cell_userinfo: { user: { uin: '10001', nickname: '原作者' } },
  cell_summary: { summary: '原动态内容' },
  cell_pic: {
    picdata: {
      pic: [
        {
          photourl: [
            { url: 'http://a.qpic.cn/sample-small', width: 200, height: 100 },
            { url: 'https://a.qpic.cn/sample-large', width: 1600, height: 800 }
          ]
        },
        { photourl: [{ url: 'https://qpic.cn.example.invalid/unsafe' }] }
      ]
    }
  }
}
const actor = { uin: '20002', nickname: '参与人' }
const item = (title, time = 1700000300, body = '', id = '') => ({
  userinfo: { user: actor },
  comm: { appid: 311, time },
  title: { title },
  comment: { main_comment: { commentid: id, content: body } },
  original
})

test('reads four activity types and restricts original links and media to QQ', () => {
  const rows = [
    item('赞了你的说说'),
    item('评论了你的说说', 1700000400, '留个脚印', 'comment-1'),
    item('回复了你的评论', 1700000500, '回头见', 'reply-1'),
    item('在说说中提到了你')
  ].flatMap((record) => normalizeMobileInteractions(record))
  assert.deepEqual(
    rows.map((row) => row.interaction.kind),
    ['like', 'comment', 'reply', 'mention']
  )
  assert.equal(rows[0].interaction.original.url, 'https://user.qzone.qq.com/10001/mood/sample-post')
  assert.equal(rows[0].interaction.original.name, '原作者')
  assert.equal(rows[0].media.length, 1)
  assert.equal(rows[0].media[0].origin, 'https://a.qpic.cn/sample-large')
  assert.equal(rows[1].interaction.text, '留个脚印')
  assert.equal(rows[2].interaction.eventId, 'reply-1')
  assert.equal(normalizeMobileInteractions(item('访问了你的空间')).length, 0)
  for (const url of [
    'javascript:alert(1)',
    'https://user.qzone.qq.com.evil.invalid/10001/mood/bad',
    'https://user.qzone.qq.com/10001/',
    'https://name@user.qzone.qq.com/10001/mood/bad'
  ])
    assert.equal(interactionPostReference({ url }).url, '')
})

test('a plain mobile post yields only identified likes, comments and replies', () => {
  const post = {
    id: original.cell_id,
    comm: original.cell_comm,
    userinfo: original.cell_userinfo,
    summary: original.cell_summary,
    like: { num: 99, likemans: [actor] },
    comment: {
      comments: [
        {
          user: actor,
          content: '评论',
          date: 1700000600,
          commentid: 'cm',
          replys: [{ user: { uin: '30003' }, content: '回复', date: 1700000700, replyid: 'rp' }]
        }
      ]
    }
  }
  const records = normalizeMobileInteractions(post, 2)
  assert.deepEqual(
    records.map((record) => record.interaction.kind),
    ['like', 'comment', 'reply']
  )
  assert.equal(records[0].abstime, 0, 'the post time is not a like time')
  assert.equal(records[1].interaction.original.id, 'sample-post')
  assert.equal(
    normalizeMobileInteractions({ ...post, like: { num: 99 }, comment: {} }, 2).length,
    0
  )
})

test('merges matching cross-source activities but keeps distinct comments and replies', () => {
  const [mobile] = normalizeMobileInteractions(item('赞了你的说说'))
  const web = {
    ...mobile,
    tid: 'web-like',
    abstime: mobile.abstime + 35,
    media: [],
    contentText: '',
    interaction: {
      ...mobile.interaction,
      source: 'web',
      original: { ...mobile.interaction.original, media: [], content: '' }
    }
  }
  const [first] = normalizeMobileInteractions(
    item('评论了你的说说', 1700000400, '一样的文字', 'comment-a')
  )
  const [second] = normalizeMobileInteractions(
    item('评论了你的说说', 1700000400, '一样的文字', 'comment-b')
  )
  const [reply] = normalizeMobileInteractions(
    item('回复了你的评论', 1700000400, '一样的文字', 'reply-a')
  )
  const rows = mergeInteractionFeeds([web, first], [mobile, second, reply, mobile])
  assert.equal(rows.length, 4)
  assert.equal(rows.at(-1).tid, 'web-like')
  assert.equal(rows.at(-1).interaction.original.content, '原动态内容')
  assert.equal(rows.at(-1).media.length, 1)
})

test('a failed source keeps its cursor and can be retried without reloading an exhausted source', async () => {
  let failMobile = true
  const calls = []
  const read = async (method, params) => {
    calls.push([method, params])
    if (method === 'getAboutMeFeeds') return { code: 0, hasMore: false, feeds: [{ tid: 'web' }] }
    if (params.stream === 2) return { code: 0, hasMore: false, feeds: [] }
    if (failMobile) throw Object.assign(new Error('untrusted details'), { code: 403 })
    return { code: 0, hasMore: true, pager: { cursor: 'next' }, feeds: [item('赞了你的说说')] }
  }
  const helpers = { read, pageSize: 10, normalizeWeb: (record) => record }
  const first = await loadInteractionPage(initialInteractionPager(), helpers)
  assert.equal(first.code, 0)
  assert.equal(first.feeds.length, 1)
  assert.deepEqual(first.warnings, ['移动端通知暂时无法读取'])
  assert.equal(first.hasMore, false)
  failMobile = false
  const second = await loadInteractionPage(retryInteractionSources(first.pager), helpers)
  assert.equal(second.code, 0)
  assert.equal(second.feeds.length, 1)
  assert.equal(second.hasMore, true)
  assert.equal(calls.length, 4)
  const repeated = await loadInteractionPage(second.pager, helpers)
  assert.equal(repeated.hasMore, false)
  assert.match(repeated.warnings[0], /没有返回下一页位置/)
})

test('automatically retries a mobile page with the same cursor and serializes mobile reads', async () => {
  const pager = initialInteractionPager()
  pager.web.done = true
  pager.mobilePosts.params.cursor = 'older'
  const attempts = []
  let active = 0
  const result = await loadInteractionPage(pager, {
    pageSize: 10,
    read: async (_method, { stream, cursor }) => {
      assert.equal(active++, 0)
      await Promise.resolve()
      active--
      attempts.push([stream, cursor])
      if (stream === 2 && attempts.length === 2) return { code: 503, message: '服务暂时异常' }
      return { code: 0, hasMore: false, feeds: [] }
    }
  })
  assert.deepEqual(attempts, [
    [1, ''],
    [2, 'older'],
    [2, 'older']
  ])
  assert.equal(result.code, 0)
  assert.deepEqual(result.warnings, [])
})

test('history export deduplicates before the count limit and renders a local original and type filter', async () => {
  const [record] = normalizeMobileInteractions(
    item('评论了你的说说', 1700000400, '<script>不可执行</script>', 'comment')
  )
  const web = {
    ...record,
    tid: 'web-summary',
    interaction: { ...record.interaction, source: 'web' }
  }
  const result = await collectArchiveSection({
    key: 'aboutMe',
    label: '与我相关',
    initialPager: { offset: 0 },
    maxItems: 2,
    delayMs: 0,
    mergePage: mergeInteractionFeeds,
    load: async ({ offset }) => ({
      code: 0,
      feeds: offset ? [record] : [web],
      pager: { offset: offset + 1 },
      hasMore: !offset,
      warnings: ['其中一个来源未读全']
    })
  })
  assert.equal(result.feeds.length, 1)
  assert.equal(result.complete, false)
  const archive = normalizeFeedArchive({
    ownerName: '测试',
    ownerUin: '10001',
    sections: [result],
    feeds: result.feeds.map((feed) => ({
      ...feed,
      archiveSection: 'aboutMe',
      interaction: {
        kind: feed.interaction.kind,
        text: feed.interaction.text,
        originalName: '原作者'
      }
    }))
  })
  const files = buildFeedArchiveFiles(archive)
  assert.match(files.html, /id="archive-interaction"/)
  assert.match(files.html, /data-interaction="comment"/)
  assert.match(files.html, /查看原动态/)
  assert.match(files.html, /原动态内容/)
  assert.doesNotMatch(files.html, /<script>不可执行<\/script>/)
})
