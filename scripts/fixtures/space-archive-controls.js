import { createApp, h, nextTick, ref } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import '@renderer/assets/main.css'
import '@renderer/styles/design-tokens.css'
import '@renderer/styles/index.css'
import '@renderer/styles/themes/qzone-dark.css'
import '@renderer/styles/element-theme.css'
import Feeds from '@renderer/views/photo/components/feeds-module.vue'
import ArchiveProgress from '@renderer/components/ArchiveProgress/index.vue'
import { useArchiveStore } from '@renderer/store/archive.store'
import { useDownloadStore } from '@renderer/store/download.store'
import { useUserStore } from '@renderer/store/user.store'
import { parseArchiveDocument, messageArchiveMarkup } from '@renderer/utils/archiveDocuments'

// An isolated UI regression: all APIs below are in-memory read fixtures, with no account or backend.
const calls = []
const call = (name, result) => async (payload, meta) => {
  calls.push({ name, payload, meta })
  if (meta?.background && window.archiveQA.hold === name) {
    window.archiveQA.pending = name
    await new Promise((resolve) => {
      window.archiveQA.release = resolve
    })
    window.archiveQA.pending = ''
  }
  return typeof result === 'function' ? result(payload) : structuredClone(result)
}
const actor = '10001'
const person = '20002'
const image = 'https://a.qpic.cn/archive-document.png'
const noop = async () => ({})
const home = {
  tid: 'home-post',
  uin: actor,
  appid: 311,
  abstime: 1700000000,
  html: '<div class="f-info">主页里的文字</div><a class="qz_like_btn_v3" data-likecnt="0" data-unikey="http://user.qzone.qq.com/10001/mood/home-post"></a>'
}
window.archiveQA = { calls, results: [], tasks: {}, events: [], attempts: 0, failBlog: false }
window.QzoneAPI = {
  demoMode: true,
  app: {
    reportHealth: async (payload) => {
      window.archiveQA.events.push(structuredClone(payload))
      return { stored: true }
    }
  },
  fetchUserInfo: async () => ({ code: 0, data: { uin: actor, nick: '归档测试' } }),
  getPersonalCard: call('profile', (payload) => ({
    code: 0,
    uin: payload.targetUin,
    nickname: payload.targetUin === actor ? '归档测试' : '测试好友',
    signature: '保留每一段回忆[em]e100[/em]'
  })),
  getHomeFeeds: call('home', (payload) => ({
    code: 0,
    feeds: [{ ...home, uin: payload.hostUin || actor }],
    hasMore: false,
    pager: { start: 1 }
  })),
  getShuoshuo: call('says', (payload) => ({
    code: 0,
    total: 1,
    msglist: [
      {
        tid: 'old-post',
        uin: payload.targetUin || actor,
        content: '更早的说说',
        created_time: 1600000000,
        cmtnum: 1
      }
    ]
  })),
  getShuoshuoDetail: noop,
  getShuoshuoComments: call('comments', (payload) => ({
    code: 0,
    hasMore: false,
    total: payload.tid === 'old-post' ? 1 : 0,
    comments:
      payload.tid === 'old-post'
        ? [
            {
              id: 'old-comment',
              uin: person,
              name: '留言的人',
              content: '留住回忆',
              create_time: 1600000001
            }
          ]
        : []
  })),
  getFeedLikers: call('likes', {
    code: 0,
    total: 1,
    hasMore: false,
    likers: [{ uin: person, name: '点赞的人' }]
  }),
  getFeedComments: call('html-comments', { code: 0, feedsHtml: '', hasMore: false }),
  getBlogList: call('blogs', {
    code: 0,
    total: 1,
    hasMore: false,
    blogs: [
      {
        blogId: 'blog-one',
        title: '当年的日志',
        category: '个人日记',
        pubTime: 1500000000,
        replyNum: 1,
        readNum: 15
      }
    ]
  }),
  getBlogDetail: call('blog-detail', () =>
    window.archiveQA.failBlog
      ? { code: -1, message: '当前无权读取正文' }
      : {
          code: 0,
          fragment: false,
          html: `<div id="veryContent"><p>正文外的控件文字</p><table id="blogContentTable"><tr><td><div id="blogDetailDiv" style="color:rgb(51,102,153);text-align:center"><h2>原来的标题</h2>
                         <div>连续文字第一行</div>
                         <div>连续文字第二行</div><pre>预排第一行
  预排第二行</pre><p>第一段 <b>加粗文字</b> [em]e100[/em]<span style="FONT-SIZE:0px">原网页隐藏的文字</span></p><img src="${image}"><p style="text-align:right;font-size:18px">图片之后的文字</p><table><tr><td>表格内容</td></tr></table><script>window.__archiveAttack=true</script></div></td></tr></table><div style="display:none"><img src="https://qzs.qq.com/ac/b.gif"></div></div>`
        }
  ),
  getBlogComments: call('blog-comments', {
    code: 0,
    valid: true,
    total: 1,
    hasMore: false,
    comments: [
      {
        id: 'blog-comment',
        uin: person,
        name: '日志读者',
        htmlContent:
          '<p>日志回复<img orgSrc="https://qzonestyle.gtimg.cn/qzone/em/e100.gif" src="https://qzonestyle.gtimg.cn/placeholder.gif"></p>',
        createTime: 1500000001,
        replyNum: 1,
        replyList: [
          {
            id: 'blog-reply',
            uin: actor,
            name: '归档测试',
            content: '谢谢[em]e100[/em]',
            createTime: 1500000002
          }
        ]
      }
    ]
  }),
  getMessageBoard: call('board', {
    code: 0,
    total: 2,
    start: 0,
    hasMore: false,
    comments: [
      {
        id: 'board-new',
        uin: person,
        nickname: '来访的人',
        pubtime: '2020-02-01 12:00:00',
        secret: 1,
        ubbContent: `[center]先读文字[img]${image}[/img]图片后的话[em]e100[/em][/center]`,
        replyList: [
          {
            id: 'board-reply',
            uin: actor,
            nickname: '归档测试',
            pubtime: '2020-02-01 13:00:00',
            content: '谢谢你的留言',
            targetUin: person,
            targetName: '来访的人'
          }
        ]
      },
      {
        id: 'board-old',
        uin: '30003',
        nickname: '另一位好友',
        pubtime: '2019-01-01 08:00:00',
        ubbContent: '旧留言',
        replyList: []
      }
    ]
  }),
  getFriendFeeds: call('friend', (payload) => ({
    code: 0,
    feeds: payload.pagenum > 1 ? [] : [{ ...home, tid: 'friend-post', uin: person }],
    hasMore: false,
    pager: { pagenum: 2, begintime: 1600000000 }
  })),
  getAboutMeFeeds: call('aboutMe', { code: 0, feeds: [], hasMore: false, pager: { offset: 0 } }),
  getLastYearFeeds: call('lastYear', { code: 0, feeds: [], hasMore: false }),
  getScheduledShuoshuo: call('scheduled', { code: 0, msglist: [], total: 0, hasMore: false }),
  getFavList: call('fav', { code: 0, favList: [], total: 0 }),
  getFeedsCount: async () => ({ code: 0, counts: {} }),
  getVisitorStatus: async () => ({ code: 0, data: { module_3: {} } }),
  getVisitorDetail: async () => ({ code: 0, data: {} }),
  getVisitorMore: async () => ({ code: 0, items: [], total: 0 }),
  download: {
    setCurrentUser: noop,
    startFeedArchive: async (payload) => {
      window.archiveQA.attempts++
      if (window.archiveQA.failSaveOnce) {
        window.archiveQA.failSaveOnce = false
        throw new Error('测试写入失败，重试即可保存')
      }
      window.archiveQA.results.push(structuredClone(payload))
      const taskId = 'isolated-space-archive-' + window.archiveQA.results.length
      window.archiveQA.tasks[taskId] = { id: taskId, status: 'waiting', progress: 0 }
      return { taskId, feedCount: payload.feeds.length }
    },
    getTasks: async ({ taskId }) => ({
      tasks: window.archiveQA.tasks[taskId] ? [window.archiveQA.tasks[taskId]] : []
    }),
    openFeedArchive: async () => ({ success: true })
  },
  upload: { setCurrentUser: noop }
}
const pinia = createPinia()
const host = ref(new URLSearchParams(location.search).get('friend') ? person : '')
const feedsVisible = ref(true)
const left = ref({ updateFeedsStats() {} })
const app = createApp({
  render: () =>
    h('div', { style: 'height:100%;min-height:0;display:flex;flex-direction:column' }, [
      feedsVisible.value ? h(Feeds) : h('div', '正在浏览其他内容'),
      h(ArchiveProgress)
    ])
})
  .use(pinia)
  .use(ElementPlus)
app.provide('hostUinOverride', host)
app.provide('leftRef', left)
const user = useUserStore(pinia)
user.Uin = actor
user.PSkey = 'isolated-fixture'
user.userInfo = { uin: actor, nick: '归档测试' }
window.archiveQA.store = useArchiveStore(pinia)
window.archiveQA.downloads = useDownloadStore(pinia)
window.archiveQA.hideFeeds = () => {
  feedsVisible.value = false
}
window.archiveQA.showFeeds = () => {
  feedsVisible.value = true
}
app.mount('#app')
document.body.style.cssText = 'margin:0;background:#111116;height:100vh'
document.querySelector('#app').style.cssText = 'height:100vh;display:flex;flex-direction:column'
window.archiveQA.ready = nextTick().then(() => true)
window.archiveQA.parse = (html, options) => parseArchiveDocument(html, options)
window.archiveQA.message = (text) =>
  parseArchiveDocument(messageArchiveMarkup(text), { fragment: true })
window.archiveQA.setHost = (value) => {
  host.value = value
}
