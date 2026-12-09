import assert from 'node:assert/strict'
import test from 'node:test'
import {
  archiveSourceOptions,
  defaultArchiveSources,
  archiveReadLimit,
  isArchiveReadLimit,
  collectArchiveSection,
  archivePageResult,
  archiveSectionPayload
} from '../src/renderer/src/utils/spaceArchive.js'
import { normalizeFeedArchive, buildFeedArchiveFiles } from '../src/shared/feed-archive.mjs'
import { normalizeArchiveBlocks, renderArchiveBlocks } from '../src/shared/archive-document.mjs'

test('archive defaults keep own finite content selected and isolate a single friend from the friend stream', () => {
  assert.deepEqual(defaultArchiveSources({}), ['home', 'blog', 'messageBoard'])
  assert.deepEqual(
    archiveSourceOptions({ friendMode: true }).map((item) => item.key),
    ['home', 'blog', 'messageBoard']
  )
  assert.deepEqual(defaultArchiveSources({ activeKey: 'blog', friendMode: true }), ['blog'])
  for (const key of ['friend', 'special', 'aboutMe']) {
    assert.equal(archiveReadLimit(key), 100)
    assert.equal(archiveReadLimit(key, 500), 500)
    assert.equal(archiveReadLimit(key, '1500'), 1500)
    assert.equal(archiveReadLimit(key, 10000), 10000)
    for (const value of [0, -1, Infinity, 'invalid', 100000, 1.5, '1e3', '', '123abc'])
      assert.equal(archiveReadLimit(key, value), 100)
  }
  assert.equal(archiveReadLimit('home', 100), 0)
})

test('custom archive limits accept whole counts within bounds without coercing malformed input', () => {
  for (const value of [1, 1500, 10000, '2000', ' 37 '])
    assert.equal(isArchiveReadLimit(value), true)
  for (const value of [
    undefined,
    null,
    true,
    '',
    ' ',
    0,
    -1,
    1.1,
    '1e3',
    '1.5',
    '500abc',
    10001,
    Infinity,
    NaN
  ])
    assert.equal(isArchiveReadLimit(value), false)
})

test('current-list and friend-stream snapshots never chase a moving history cursor', async () => {
  const loaded = [{ tid: 'one' }]
  let requests = 0
  const current = await collectArchiveSection({
    key: 'friend',
    label: '好友动态',
    scope: 'loaded',
    loaded,
    load: () => {
      throw Error('must not fetch history')
    }
  })
  assert.deepEqual(current.feeds, loaded)
  const recent = await collectArchiveSection({
    key: 'friend',
    label: '好友动态',
    scope: 'recent',
    load: async () => {
      requests++
      return { code: 0, feeds: loaded, hasMore: true, pager: { pagenum: 2 } }
    }
  })
  assert.equal(requests, 1)
  assert.equal(recent.scope, 'recent')
})

test('blog and board pagination preserve records across every page and distinguish incomplete totals', async () => {
  for (const [key, field, offset] of [
    ['blog', 'blogs', 'pos'],
    ['messageBoard', 'comments', 'start']
  ]) {
    const cursors = []
    const result = await collectArchiveSection({
      key,
      label: key,
      initialPager: { [offset]: 0, num: 2 },
      delayMs: 0,
      load: async (pager) => {
        cursors.push(pager[offset])
        const rows = pager[offset] ? [{ tid: 'third' }] : [{ tid: 'first' }, { tid: 'second' }]
        return archivePageResult(
          key,
          { code: 0, [field]: rows, total: 3, hasMore: !pager[offset] },
          pager
        )
      }
    })
    assert.equal(result.complete, true)
    assert.equal(result.feeds.length, 3)
    assert.deepEqual(cursors, [0, 2])
  }
  const partial = await collectArchiveSection({
    key: 'blog',
    label: '日志',
    load: async () => ({ code: 0, feeds: [{ tid: 'one' }], total: 3, hasMore: false })
  })
  assert.equal(partial.complete, false)
  assert.match(partial.warnings[0], /1 \/ 3/)
})

test('a streaming archive stops at the exact unique-record limit and preserves its offline scope', async () => {
  let requests = 0
  const updates = []
  const result = await collectArchiveSection({
    key: 'friend',
    label: '好友动态',
    maxItems: 3,
    delayMs: 0,
    onProgress: (progress) => updates.push(progress),
    load: async () => ({
      code: 0,
      total: 1000,
      hasMore: true,
      pager: { page: ++requests },
      feeds:
        requests === 1
          ? [{ tid: 'one' }, { tid: 'two' }]
          : [{ tid: 'two', revised: true }, { tid: 'three' }, { tid: 'four' }]
    })
  })
  assert.equal(requests, 2)
  assert.deepEqual(
    result.feeds.map((feed) => feed.tid),
    ['one', 'two', 'three']
  )
  assert.equal(result.feeds[1].revised, true)
  assert.equal(result.complete, true)
  assert.equal(result.scope, 'limited')
  assert.equal(result.maxItems, 3)
  assert.equal(updates.at(-1).total, 3)
  assert.ok(updates.every((progress) => progress.count <= 3))
  const snapshot = normalizeFeedArchive({
    feeds: result.feeds.map((feed) => ({ ...feed, archiveSection: 'friend' })),
    sections: [{ ...result, feeds: undefined }]
  })
  const files = buildFeedArchiveFiles(snapshot)
  const data = JSON.parse(files.json)
  assert.equal(data.sections[0].scope, 'limited')
  assert.equal(data.sections[0].maxItems, 3)
  assert.equal(data.complete, true)
  assert.match(files.html, /最多 3 条，不代表全部历史/)
})

test('bounded reads distinguish a genuine end, an early failure and an endless stream', async () => {
  for (const scenario of ['end', 'error', 'endless']) {
    let requests = 0
    const result = await collectArchiveSection({
      key: 'special',
      label: '特别关心',
      maxItems: 100,
      delayMs: 0,
      load: async () => {
        requests++
        if (scenario === 'error' && requests === 2) return { code: -3002, message: '无权访问' }
        return {
          code: 0,
          feeds: Array.from({ length: 60 }, (_, i) => ({ tid: `${requests}-${i}` })),
          hasMore: scenario !== 'end',
          pager: { page: requests }
        }
      }
    })
    assert.equal(result.feeds.length, scenario === 'endless' ? 100 : 60)
    assert.equal(result.complete, scenario !== 'error')
    assert.equal(requests, scenario === 'end' ? 1 : 2)
    assert.equal(result.scope, 'limited')
  }
})

test('error, repeated cursor and cancellation cannot produce a complete or endless space archive', async () => {
  const source = { key: 'special', label: '特别关心', initialPager: { pagenum: 1 }, delayMs: 0 }
  const partial = await collectArchiveSection({
    ...source,
    load: async (pager) =>
      pager.pagenum === 1
        ? { code: 0, feeds: [{ tid: 'one' }], hasMore: true, pager: { pagenum: 2 } }
        : { code: -1, message: '读取受限' }
  })
  assert.equal(partial.complete, false)
  assert.equal(partial.feeds.length, 1)
  let requests = 0
  const stalled = await collectArchiveSection({
    ...source,
    load: async () => {
      requests++
      return { code: 0, feeds: [{ tid: 'same' }], hasMore: true, pager: { pagenum: 1 } }
    }
  })
  assert.equal(stalled.complete, false)
  assert.equal(requests, 1)
  const controller = new AbortController()
  await assert.rejects(
    collectArchiveSection({
      ...source,
      signal: controller.signal,
      load: async () => {
        controller.abort()
        return { code: 0, feeds: [], hasMore: false }
      }
    }),
    { name: 'AbortError' }
  )
})

test('changing views and HTML on repeated pages cannot keep an archive running without new records', async () => {
  let requests = 0
  const result = await collectArchiveSection({
    key: 'special',
    label: '特别关心',
    delayMs: 0,
    load: async () => ({
      code: 0,
      feeds: [{ tid: 'same-post', viewCount: ++requests, html: `<span>${requests}</span>` }],
      hasMore: true,
      pager: { page: requests }
    })
  })
  assert.equal(requests, 4)
  assert.equal(result.feeds.length, 1)
  assert.equal(result.complete, false)
  assert.match(result.warnings[0], /没有新记录/)
})

test('a busy archive page retries once and permission failures do not retry or erase earlier records', async () => {
  let requests = 0
  const busy = await collectArchiveSection({
    key: 'aboutMe',
    label: '与我相关',
    delayMs: 0,
    retryDelayMs: 0,
    load: async () =>
      ++requests === 1
        ? { code: -1, message: 'network busy' }
        : { code: 0, feeds: [{ tid: 'saved' }], hasMore: false }
  })
  assert.equal(requests, 2)
  assert.equal(busy.complete, true)
  for (const failure of [
    { code: -3002, message: '无权访问' },
    { code: -1, message: 'network busy' }
  ]) {
    requests = 0
    const result = await collectArchiveSection({
      key: 'aboutMe',
      label: '与我相关',
      delayMs: 0,
      retryDelayMs: 0,
      load: async () =>
        ++requests === 1
          ? { code: 0, feeds: [{ tid: 'saved' }], hasMore: true, pager: { offset: 1 } }
          : failure
    })
    assert.equal(requests, failure.message === 'network busy' ? 3 : 2)
    assert.equal(result.complete, false)
    assert.equal(result.feeds[0].tid, 'saved')
    assert.doesNotMatch(result.warnings.join(' '), /network busy/)
  }
})

test('a capped last-year page continues to earlier years while marking the skipped continuation incomplete', async () => {
  const requested = []
  const result = await collectArchiveSection({
    key: 'lastYear',
    label: '那年今日',
    delayMs: 0,
    initialPager: { year: 2012, count: 2 },
    load: async (pager) => {
      requested.push([pager.year, pager.count])
      return archivePageResult(
        'lastYear',
        {
          code: 0,
          feeds:
            pager.year === 2010 ? [] : [{ tid: String(pager.year), viewCount: requested.length }],
          hasMore: pager.year === 2012,
          pager: { year: pager.year }
        },
        pager,
        { pageSize: 2, minYear: 2010 }
      )
    }
  })
  assert.deepEqual(requested, [
    [2012, 2],
    [2012, 4],
    [2012, 6],
    [2012, 8],
    [2011, 2],
    [2010, 2]
  ])
  assert.equal(result.feeds.length, 2)
  assert.equal(result.complete, false)
  assert.match(result.warnings[0], /2012 年.*继续较早年份/)
  assert.equal(
    archivePageResult(
      'lastYear',
      { code: 0, feeds: [], hasMore: '0', pager: { year: 2011 } },
      { year: 2011, count: 2 },
      { pageSize: 2, minYear: 2010 }
    ).pager.year,
    2010
  )
})

test('different sections preserve memberships without losing original post identifiers', () => {
  const section = { key: 'special', feeds: [{ tid: 'same', archivePostId: 'original' }] }
  assert.deepEqual(
    archiveSectionPayload(section, (item) => ({ ...item })),
    [{ tid: 'special__same', archivePostId: 'original', archiveSection: 'special' }]
  )
})

test('an unreadable earliest-year boundary remains partial even after earlier empty years were checked', async () => {
  const result = await collectArchiveSection({
    key: 'lastYear',
    label: '那年今日',
    initialPager: { year: 2025 },
    delayMs: 0,
    load: async (pager) =>
      archivePageResult(
        'lastYear',
        {
          code: 0,
          feeds: [],
          hasMore: false,
          pager: { year: 2010 },
          emptyDescription: '2025–2011 年已检查；2010 年的数据未能继续读取。'
        },
        pager
      )
  })
  assert.equal(result.complete, false)
  assert.match(result.warnings[0], /2010 年的数据未能继续读取/)
})

test('document snapshots preserve structured formatting without raw markup, executable attributes or external resources', () => {
  const blocks = normalizeArchiveBlocks(
    [
      {
        type: 'element',
        tag: 'p',
        format: { align: 'center', color: 'e63946', background: 'ffffff', size: 18 },
        children: [{ type: 'text', text: '<script>alert(1)</script>[em]e100[/em]' }]
      },
      { type: 'element', tag: 'script', children: [{ type: 'text', text: 'evil()' }] },
      {
        type: 'element',
        tag: 'span',
        format: {
          color: 'red; background:url(https://evil.invalid)',
          align: '" onmouseover="evil()'
        },
        children: []
      }
    ],
    () => {}
  )
  const snapshot = normalizeFeedArchive({
    ownerName: '自己',
    ownerUin: '10001',
    sections: [{ key: 'blog', label: '日志', complete: true }],
    feeds: [
      {
        tid: 'blog__one',
        isBlog: true,
        archiveSection: 'blog',
        archiveDocument: { complete: true, title: '完整日志', blocks }
      }
    ]
  })
  const files = buildFeedArchiveFiles(
    snapshot,
    Object.fromEntries(
      snapshot.assets.map((asset) => [asset.id, { file: `images/${asset.id}.png` }])
    )
  )
  const data = JSON.parse(files.json)
  assert.equal(data.complete, true)
  assert.equal(data.records[0].document.blocks.length, 2)
  assert.match(files.styles, /\.doc-color-e63946\{color:#e63946\}/)
  assert.match(files.html, /doc-align-center doc-color-e63946/)
  assert.doesNotMatch(files.html, /<script>alert|onmouseover=|src="http|style="/)
  assert.doesNotMatch(files.styles, /evil\.invalid/)
  assert.match(
    renderArchiveBlocks(blocks, {
      rich: (value) => value.replaceAll('<', '&lt;'),
      media: () => ''
    }),
    /&lt;script>/
  )
})

test('selected empty columns retain their status and profile instead of fabricating posts', () => {
  const files = buildFeedArchiveFiles(
    normalizeFeedArchive({
      ownerUin: '10001',
      ownerName: '自己',
      ownerFields: [{ label: '签名', value: '我的记录' }],
      sections: [{ key: 'blog', label: '日志', scope: 'history' }],
      feeds: []
    })
  )
  const data = JSON.parse(files.json)
  assert.equal(data.records.length, 0)
  assert.equal(data.sections.length, 1)
  assert.match(files.html, /我的记录/)
  assert.match(files.html, /data-section="blog"/)
})

test('a complete input flag cannot hide an incomplete document or section', () => {
  for (const incomplete of ['document', 'section']) {
    const snapshot = normalizeFeedArchive({
      complete: true,
      sections: [{ key: 'blog', label: '日志', complete: incomplete !== 'section' }],
      feeds: [
        {
          tid: 'one',
          isBlog: true,
          archiveSection: 'blog',
          archiveDocument: { complete: incomplete !== 'document', blocks: [] }
        }
      ]
    })
    assert.equal(snapshot.complete, false)
    assert.equal(JSON.parse(buildFeedArchiveFiles(snapshot).json).complete, false)
  }
})

test('private board placeholders preserve a floor and time while clearly explaining an unreadable body', () => {
  const files = buildFeedArchiveFiles(
    normalizeFeedArchive({
      complete: true,
      sections: [{ key: 'messageBoard', label: '留言板' }],
      feeds: [
        {
          tid: 'hidden',
          archiveSection: 'messageBoard',
          appType: '留言',
          secret: true,
          floor: 100,
          abstime: 1700000000,
          archiveDocument: {
            complete: false,
            blocks: [],
            unavailableReason: '官方未返回这条留言的正文。'
          }
        }
      ]
    })
  )
  const data = JSON.parse(files.json)
  assert.equal(data.complete, false)
  assert.equal(data.records[0].privateMessage, true)
  assert.equal(data.records[0].floor, 100)
  assert.match(files.html, /官方未返回这条留言的正文/)
  assert.match(files.html, /第 100 楼/)
  assert.match(files.html, /仅彼此可见/)
})
