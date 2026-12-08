import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import test from 'node:test'
import electron from 'electron'
import { createArchiveMediaFixture } from './fixtures/archive-media.mjs'
import {
  normalizeFeedArchive,
  buildFeedArchiveFiles,
  feedArchiveStyle,
  feedArchiveScript
} from '../src/shared/feed-archive.mjs'

test(
  'native browser: moved HTML archive remains offline, safe, readable and responsive',
  { timeout: 30000 },
  async (t) => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'qzone-archive-browser-'))
    t.after(() => fs.rm(directory, { recursive: true, force: true }))
    const original = path.join(directory, 'original')
    const moved = path.join(directory, '移动后的动态归档')
    await fs.mkdir(path.join(original, 'images'), { recursive: true })
    await fs.mkdir(path.join(original, 'videos'))
    const mediaDirectory = path.join(directory, 'media-fixture')
    await createArchiveMediaFixture(mediaDirectory)
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/6N8AAAAASUVORK5CYII=',
      'base64'
    )
    const snapshot = normalizeFeedArchive({
      ownerUin: '10001',
      ownerName: '[em]e327807[/em]离线归档测试',
      feeds: Array.from({ length: 12 }, (_, index) => ({
        tid: String(index),
        uin: '10001',
        name: '离线归档测试',
        appid: index % 3 === 0 ? 311 : 4,
        appType: index % 3 === 1 ? '视频' : index % 3 === 0 ? '说说' : '相册',
        abstime: 1700000000 - index * 366 * 86400,
        contentText: `${index === 0 ? '@{uin:20002,nick:[em]e327807[/em]芜芜木木,who:1}\n我一个电话[em]e401064[/em]\n就有无数个[em]e400846[/em]\n在你屏幕上亲你[em]e400846[/em]XOXO\n' : ''}${'离线保存文字\n'.repeat(4)}<script>window.__archiveAttack = true</script><img src="https://example.com/tracker" onerror="alert(1)">`,
        cmtCount: index === 0 ? 14 : 0,
        likeCount: index === 0 ? 10 : 0,
        commentsComplete: true,
        likesComplete: true,
        likers:
          index === 0
            ? Array.from({ length: 10 }, (_, person) => ({
                uin: String(20000 + person),
                name: '点赞者' + person
              }))
            : [],
        comments:
          index === 0
            ? Array.from({ length: 5 }, (_, comment) => ({
                id: 'comment-' + comment,
                uin: String(21000 + comment),
                author: '评论者' + comment,
                text: '评论换行\n[em]e401064[/em] <script>window.__archiveAttack=true</script>',
                publishedAt: 1700000000,
                media:
                  comment === 0
                    ? [
                        { origin: 'https://a.qpic.cn/comment-landscape-1' },
                        { origin: 'https://a.qpic.cn/comment-landscape-2' }
                      ]
                    : [],
                responses: Array.from({ length: comment === 0 ? 5 : 1 }, (_, reply) => ({
                  id: `reply-${comment}-${reply}`,
                  uin: '22000',
                  author: '回复者',
                  text: '完整回复' + reply,
                  targetNick: '评论者' + comment,
                  targetUin: String(21000 + comment)
                }))
              }))
            : [],
        media: [1, 10].includes(index)
          ? [
              {
                type: 'video',
                thumb: 'https://a.qpic.cn/landscape-cover',
                raw: 'https://v.qq.com/sample.mp4'
              }
            ]
          : Array.from({ length: index === 0 ? 1 : index === 11 ? 4 : index }, (_, position) => ({
              origin: `https://a.qpic.cn/${index === 0 || index === 11 ? 'portrait' : 'landscape'}-${index}-${position}`
            }))
      }))
    })
    const saved = {}
    for (const asset of snapshot.assets) {
      const file = asset.kind === 'video' ? `videos/${asset.id}.mp4` : `images/${asset.id}.png`
      await fs.writeFile(
        path.join(original, file),
        asset.kind === 'video'
          ? await fs.readFile(path.join(mediaDirectory, 'sample.mp4'))
          : asset.kind === 'photo'
            ? await fs.readFile(
                path.join(
                  mediaDirectory,
                  asset.urls[0].includes('portrait') ? 'portrait.png' : 'landscape.png'
                )
              )
            : png
      )
      saved[asset.id] = {
        file,
        ...(asset.kind === 'photo'
          ? asset.urls[0].includes('portrait')
            ? { width: 360, height: 540 }
            : { width: 800, height: 450 }
          : {})
      }
    }
    const files = buildFeedArchiveFiles(snapshot, saved)
    await fs.mkdir(path.join(original, 'assets'))
    await fs.writeFile(path.join(original, 'assets/archive.css'), feedArchiveStyle)
    await fs.writeFile(path.join(original, 'assets/archive.js'), feedArchiveScript)
    await fs.writeFile(path.join(original, 'index.html'), files.html)
    await fs.writeFile(path.join(original, '动态记录.json'), files.json)
    await fs.rename(original, moved)
    const env = {
      ...process.env,
      QZONE_ARCHIVE_BROWSER_DIR: directory,
      QZONE_ARCHIVE_BROWSER_HTML: path.join(moved, 'index.html')
    }
    delete env.ELECTRON_RUN_AS_NODE
    const fixture = path.resolve('scripts/fixtures/feed-archive-browser.mjs')
    const headless = process.platform === 'linux' && !env.DISPLAY
    const args = [...(process.platform === 'linux' ? ['--no-sandbox'] : []), fixture]
    const child = spawn(
      headless ? 'xvfb-run' : electron,
      headless ? ['--auto-servernum', electron, ...args] : args,
      { env }
    )
    t.after(() => {
      if (child.exitCode === null) child.kill()
    })
    let output = ''
    child.stdout.on('data', (chunk) => {
      output += chunk
    })
    child.stderr.on('data', (chunk) => {
      output += chunk
    })
    const [code] = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('exit', (...args) => resolve(args))
    })
    assert.equal(code, 0, output)
    assert.match(output, /FEED_ARCHIVE_BROWSER_OK/)
    console.log(output.trim())
  }
)
