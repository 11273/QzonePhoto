import assert from 'node:assert/strict'
import test from 'node:test'
import http from 'node:http'
import path from 'node:path'
import { createRequire } from 'node:module'
import { compileFunction } from 'node:vm'
import { fileURLToPath } from 'node:url'
import axios from 'axios'
import { build } from 'esbuild'

test('real HTTP blog reads validate identity, decode UTF-8/GBK, preserve permission errors and refuse redirects', async (t) => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const requests = []
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost')
    requests.push({
      method: request.method,
      path: url.pathname,
      params: url.searchParams,
      cookie: request.headers.cookie
    })
    if (url.pathname.endsWith('/cgi_qzsharegetmylistbytype')) {
      response.setHeader('Content-Type', 'text/html;charset=utf-8')
      response.end('<div class="mod_contlist">分享为空哦</div>')
      return
    }
    if (url.pathname.endsWith('/cgi_qzshareget_comment')) {
      const topic = url.searchParams.get('topicId')
      const data =
        topic === '10001_1'
          ? { total: 0 }
          : topic === '10001_2'
            ? { total: 3 }
            : { total: 1, comments: [{ id: 1, content: '分享评论' }] }
      response.end('_Callback(' + JSON.stringify({ code: 0, data }) + ');')
      return
    }
    if (url.pathname.endsWith('/get_comment_list')) {
      const denied = url.searchParams.get('topicId').endsWith('_denied')
      const loggedIn = String(request.headers.cookie || '').includes('p_uin=o10001')
      response.setHeader('Content-Type', 'application/javascript;charset=utf-8')
      response.end(
        '_Callback(' +
          JSON.stringify({
            code: loggedIn ? 0 : -3000,
            message: loggedIn ? '' : '请登录空间',
            data: denied
              ? { code: -3002, message: '当前不可读取' }
              : { comments: [{ id: 'comment', content: '评论正文' }], total: 1, hasMore: false }
          }) +
          ')'
      )
      return
    }
    const id = url.searchParams.get('blogid')
    if (id === 'redirect') {
      response.writeHead(302, { Location: 'https://untrusted.invalid/' })
      response.end()
      return
    }
    if (id === 'denied') {
      response.setHeader('Content-Type', 'text/html;charset=utf-8')
      response.end('<p>主人设置了访问权限</p>')
      return
    }
    if (id === 'gbk') {
      response.setHeader('Content-Type', 'text/html;charset=gb2312')
      response.end(
        Buffer.concat([
          Buffer.from('<div id="blogDetailDiv">'),
          Buffer.from('d6d0cec4', 'hex'),
          Buffer.from('</div>')
        ])
      )
      return
    }
    if (id === 'utf8-legacy-header' || id === 'utf8-legacy-meta') {
      response.setHeader(
        'Content-Type',
        id === 'utf8-legacy-header' ? 'text/html;charset=gbk' : 'text/html'
      )
      response.end('<meta charset="gb2312"><div id="blogDetailDiv">真实日志中文与表情😀</div>')
      return
    }
    response.setHeader('Content-Type', 'text/html;charset=utf-8')
    response.end(
      '<div id="blogDetailDiv">完整中文日志<script>globalThis.__blogApiAttack=true</script></div>'
    )
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const origin = `http://127.0.0.1:${server.address().port}`
  const client = {
    get: (url, options) => {
      assert.ok(
        url.startsWith('https://user.qzone.qq.com/proxy/domain/b.qzone.qq.com/cgi-bin/blognew/') ||
          url ===
            'https://user.qzone.qq.com/p/h5/pc/api/sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzsharegetmylistbytype' ||
          url === 'https://sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzshareget_comment'
      )
      return axios.get(origin + new URL(url).pathname, options)
    }
  }
  const boundaries = {
    axios: 'export default network',
    '@main/api/utils/request': 'export default network',
    '@main/utils': 'export const parseSetCookie=()=>({})'
  }
  const bundled = await build({
    stdin: {
      contents:
        "export {get_blog_detail,get_blog_comments,get_share_list,get_share_comments} from '@main/api/qzone/photo'",
      resolveDir: root
    },
    write: false,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    alias: { '@main': path.join(root, 'src/main'), '@shared': path.join(root, 'src/shared') },
    plugins: [
      {
        name: 'blog-http-boundaries',
        setup(build) {
          build.onResolve({ filter: /.*/ }, ({ path }) =>
            Object.hasOwn(boundaries, path) ? { path, namespace: 'boundary' } : undefined
          )
          build.onLoad({ filter: /.*/, namespace: 'boundary' }, ({ path }) => ({
            contents: boundaries[path],
            loader: 'js'
          }))
        }
      }
    ]
  })
  const module = { exports: {} }
  compileFunction(bundled.outputFiles[0].text, ['require', 'module', 'exports', 'network'])(
    createRequire(import.meta.url),
    module,
    module.exports,
    client
  )
  const { get_blog_detail: detail, get_blog_comments: comments } = module.exports
  const account = ['o10001', 'test-only-session']
  const utf8 = await detail(...account, { hostUin: '20002', blogId: 'one' })
  assert.equal(utf8.code, 0)
  assert.match(utf8.html, /完整中文日志/)
  assert.equal(globalThis.__blogApiAttack, undefined)
  const gbk = await detail(...account, { hostUin: '20002', blogId: 'gbk' })
  assert.match(gbk.html, /中文/)
  for (const blogId of ['utf8-legacy-header', 'utf8-legacy-meta']) {
    const result = await detail(...account, { hostUin: '20002', blogId })
    assert.match(result.html, /真实日志中文与表情😀/)
    assert.doesNotMatch(result.html, /\uFFFD/)
  }
  assert.equal((await detail(...account, { hostUin: '20002', blogId: 'denied' })).code, -1)
  await assert.rejects(detail(...account, { hostUin: '20002', blogId: 'redirect' }), /HTTP 302/)
  const before = requests.length
  await assert.rejects(
    detail(...account, { hostUin: '../../localhost', blogId: 'one' }),
    /标识无效/
  )
  await assert.rejects(detail(...account, { hostUin: '20002', blogId: '../escape' }), /标识无效/)
  assert.equal(requests.length, before)
  const visible = await comments(...account, { hostUin: '20002', blogId: 'one', start: 0, num: 50 })
  assert.equal(visible.valid, true)
  assert.equal(visible.comments[0].content, '评论正文')
  const denied = await comments(...account, { hostUin: '20002', blogId: 'denied' })
  assert.equal(denied.code, -3002)
  assert.match(denied.message, /不可读取/)
  assert.ok(requests.every((request) => request.method === 'GET'))
  assert.ok(requests.every((request) => request.cookie.includes('p_skey=test-only-session')))
  assert.ok(
    requests
      .filter((request) => request.path.endsWith('/get_comment_list'))
      .every((request) => request.cookie.includes('p_uin=o10001'))
  )
  assert.equal(requests[0].params.get('uin'), '20002')
  assert.equal(requests.at(-2).params.get('topicId'), '20002_one')

  const { get_share_list: shares, get_share_comments: replies } = module.exports
  const page = await shares(...account, { page: 2, hostUin: '20002' })
  assert.equal(page.owner, '10001')
  assert.match(page.html, /分享为空/)
  assert.equal(requests.at(-1).params.get('uin'), '10001')
  assert.equal(requests.at(-1).params.get('isfriend'), '0')
  assert.equal(requests.at(-1).params.get('page'), '2')
  assert.deepEqual((await replies(...account, { shareId: '1' })).comments, [])
  await assert.rejects(replies(...account, { shareId: '2' }), /不完整/)
  const full = await replies(...account, { shareId: '3' })
  assert.equal(full.comments[0].content, '分享评论')
  assert.equal(full.hasMore, false)
  assert.equal(requests.at(-1).params.get('topicId'), '10001_3')
  await assert.rejects(shares(...account, { page: 0 }), /页码/)
  await assert.rejects(replies(...account, { shareId: '../' }), /有误/)
})
