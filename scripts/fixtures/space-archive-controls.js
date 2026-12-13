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
import PhotoModule from '@renderer/views/photo/components/photo-module.vue'
import '@renderer/styles/themes/spring-festival-dark.css'
import SpringGridSnow from '@renderer/components/SpringGridSnow.vue'
import SpringSnowCap from '@renderer/components/SpringSnowCap.vue'
import FriendRecovery from '@renderer/views/photo/components/friend-recovery.vue'
import AlbumFaceWall from '@renderer/views/photo/components/album-face-wall.vue'
import GroupSpace from '@renderer/views/photo/components/group-space.vue'
import FriendDrawer from '@renderer/views/photo/components/friend-drawer.vue'
import ArchiveProgress from '@renderer/components/ArchiveProgress/index.vue'
import { useArchiveStore } from '@renderer/store/archive.store'
import { useDownloadStore } from '@renderer/store/download.store'
import { useUserStore } from '@renderer/store/user.store'
import { usePrivacyStore } from '@renderer/store/privacy.store'
import { parseArchiveDocument, messageArchiveMarkup } from '@renderer/utils/archiveDocuments'

// An isolated UI regression: all APIs below are in-memory read fixtures, with no account or backend.
const calls = []
const call = (name, result) => async (payload, meta) => {
  calls.push({ name, payload, meta })
  if (
    meta?.background &&
    (window.archiveQA.hold === name ||
      (name === 'group' && window.archiveQA.hold === payload.section))
  ) {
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
const interaction = (uin, id, title = '赞了你的说说') => ({
  title: { title },
  userinfo: { user: { uin, nickname: '互动参与人' } },
  comm: { appid: 311, time: 1700000300 },
  original: {
    cell_comm: { appid: 311, time: 1700000000 },
    cell_id: { cellid: id },
    cell_userinfo: { user: { uin: actor, nickname: '归档测试' } },
    cell_summary: { summary: '原动态测试正文 @{uin:30003,nick:小企鹅} @{uin:40004}' }
  }
})
window.archiveQA = { calls, results: [], tasks: {}, events: [], attempts: 0, failBlog: false }
window.QzoneAPI = {
  demoMode: true,
  getAuthQRCode: async () => ({ img: image, qrsig: 'test', pt_login_sig: 'test' }),
  checkLoginState: async () => ({ code: 0, data: 'fixture' }),
  getLoginInfo: async () => {
    const uin = window.archiveQA.verifyAccount
    if (uin === actor) window.archiveQA.fileLoginNeeded = false
    return { uin, p_skey: 'fixture', cookies: { skey: 'fixture' } }
  },
  getQQGroups: async () => ({
    code: 0,
    data: {
      groupinfo: [
        { groupid: '555555', groupname: '摄影小组' },
        { groupid: '666666', groupname: '园艺小组' }
      ]
    }
  }),
  getQQGroupMembers: async () => ({
    code: 0,
    data: {
      groupmeminfo: Object.fromEntries(
        Array.from({ length: 65 }, (_, i) => [String(10001 + i), { nickname: '成员' + i }])
      )
    }
  }),
  getGroupPage: call('group', ({ section, groupId, folderId, start }) => {
    if (section === 'recycleAlbums' && window.archiveQA.busyAlbums)
      throw Object.assign(new Error('相册服务繁忙'), { code: -10001 })
    if (section === 'related' && window.archiveQA.browsing) {
      return {
        code: 0,
        data: {
          items: [
            {
              id: start ? 'two' : 'one',
              author: '小明',
              text: start ? '第二页' : '第一页',
              photos: []
            }
          ],
          hasMore: !start,
          next: start + 1,
          cursor: start ? '' : 'two'
        }
      }
    }
    if (section === 'fileStats') return { code: 0, data: { count: 78, used: 4096, total: 8192 } }
    if (section === 'files' && window.archiveQA.browsing) {
      if (
        window.archiveQA.fileLoginNeeded === true ||
        (window.archiveQA.fileLoginNeeded === 'next-page' && start > 0)
      )
        throw Object.assign(new Error('请重新登录'), { code: -41001 })
      const items =
        folderId === '/'
          ? start
            ? [{ id: '/later', name: '下页.txt', owner: '小明' }]
            : [
                { id: '/plan', name: '活动安排', folder: true, owner: '小明' },
                ...Array.from({ length: 30 }, (_, i) => ({
                  id: '/note' + i,
                  name: '资料' + i + '.pdf',
                  downloads: i + 2,
                  size: 2048
                }))
              ]
          : [{ id: '/readme', name: '计划.txt', owner: '小明', ownerUin: person, size: 20 }]
      return { code: 0, data: { items, hasMore: folderId === '/' && !start, next: 1 } }
    }
    const rows = {
      memberProfiles: [{ uin: '10001', qqAge: 10, joined: 1600000000 }],
      notices: [
        {
          id: 'notice',
          author: '小明',
          uin: person,
          title: '出游安排',
          text: '明天集合&#10;小组&amp;nbsp;出发[em]e327995[/em]&lt;img id="unexpected-notice-image"&gt;',
          toNew: true,
          readLabel: '2 人已读',
          pinned: true,
          photos: []
        }
      ],
      albums: [{ id: 'winter', name: groupId === '666666' ? '春日花开' : '冬日出游', total: 2 }],
      feeds: [
        {
          id: 'post',
          author: '小明',
          uin: person,
          albumId: 'winter',
          albumName: '冬日出游',
          count: 2,
          likes: 1,
          likers: [{ uin: '30003', name: '小红' }],
          time: 1700000000,
          photos: [],
          text: '这次的活动很开心',
          inlineComments: [
            {
              id: 'comment',
              uin: '30003',
              name: '小红',
              text: '下次见',
              publishedAt: 1700000011,
              responses: [{ uin: '40004', name: '小丽', text: '好呀' }]
            }
          ]
        }
      ],
      photos: [
        {
          id: '1',
          name: '第一天',
          raw: image,
          url: image,
          pre: image,
          lloc: '1',
          owner: person,
          ownername: '小明',
          uploadtime: 1700020800
        },
        {
          id: '2',
          name: '第二天',
          raw: 'https://a.qpic.cn/day2.png',
          pre: 'https://a.qpic.cn/day2.png',
          lloc: '2'
        }
      ],
      recyclePhotos: [
        {
          id: 'bin-1',
          name: '滑雪',
          owner: person,
          ownername: '小明',
          uploadtime: 1700000000,
          url: image,
          pre: image
        },
        {
          id: 'bin-2',
          name: '',
          owner: person,
          ownername: '一位昵称超过单行显示宽度的群成员',
          uploadtime: 1700000000,
          url: image,
          pre: image
        }
      ],
      recycleAlbums: [{ id: 'bin-a', name: '毕业季', total: 3, creator: '30003' }],
      deletions: [
        { id: 'd', kind: '影像', title: '滑雪', uin: '40004', name: '小丽', time: 1700000000 }
      ],
      files: [{ id: 'item', name: '出游计划.pdf', size: 2048, owner: '小明' }]
    }
    if (window.archiveQA.browsing && (section === 'albums' || section === 'feeds')) {
      const list = rows[section]
      for (let i = 1; i < (section === 'albums' ? 12 : 4); i++)
        list.push({ ...list[0], id: 'extra-' + i })
    }
    return {
      code: 0,
      data: {
        items: rows[section],
        hasMore: false,
        total: rows[section]?.length,
        ...(section === 'photos' && {
          albumInfo: { creator: '30003', creatorName: '小红', createdAt: 1690000000 }
        })
      }
    }
  }),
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
  getFriendPhotos: call('friend-photos', {
    code: 0,
    data: {
      hasmore: false,
      photos: [person, actor, person].map((uin, index) => ({
        owner: { uin, nick: '同名', face: image },
        is_video: index === 1 ? 1 : 0,
        medium_url: image,
        lloc: 'sample-' + index,
        uploadtime: index === 0 ? 1600000000 : 1700000000
      }))
    }
  }),
  getFeeds: call('photo-timeline', {
    code: 0,
    data: {
      hasMore: false,
      feeds: [
        {
          skey: 'day1',
          time: 1700000000,
          photos: [
            { id: 'first', url: image, rawshoottime: Date.UTC(2012, 6, 5, 4) / 1000 },
            { id: 'second', url: image }
          ]
        }
      ]
    }
  }),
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
  getAboutMeFeeds: call('aboutMe', {
    code: 0,
    feeds: [
      {
        uin: person,
        nickname: '互动参与人',
        key: 'web-like',
        abstime: 1700000300,
        appid: 217,
        html: `<div class="f-aside">赞了你的说说</div><i name="feed_data" data-origtid="shared-post" data-origuin="${actor}" data-subappid="311"></i>`
      }
    ],
    hasMore: false
  }),
  getMobileInteractions: call('mobileInteractions', ({ cursor, stream }) => {
    if (
      stream === 2 &&
      calls.filter((call) => call.name === 'mobileInteractions' && call.payload.stream === 2)
        .length === 1
    )
      return { code: 503, message: '服务暂时异常' }
    if (cursor && window.archiveQA.failInteractionPage)
      return { code: 503, message: '服务暂时异常' }
    return {
      code: 0,
      feeds:
        stream === 2
          ? []
          : cursor
            ? [interaction('40004', 'older-post', '在说说中提到了你')]
            : [
                interaction(person, 'shared-post'),
                ...Array.from({ length: 24 }, (_, i) =>
                  interaction(String(21000 + i), 'other-post-' + i)
                )
              ],
      hasMore: stream === 1 && !cursor,
      pager: { cursor: stream === 1 && !cursor ? 'older' : '' }
    }
  }),
  getLastYearFeeds: call('lastYear', { code: 0, feeds: [], hasMore: false }),
  getScheduledShuoshuo: call('scheduled', { code: 0, msglist: [], total: 0, hasMore: false }),
  getShareList: call('shares', ({ page, friends = false }) => ({
    friends,
    code: 0,
    owner: actor,
    html: `<script>var totalPage = 2;var currentPage = ${page};</script>
      <div class="__item_main__" data-uin="${friends ? person : actor}" data-itemid="123${page}">
        <h4><a>${friends ? '朋友测试' : '归档测试'}</a> 分享：<span><script>SHARE.ui.renderProcessUrl('分享留言 &amp; 回忆');</script></span></h4>
        <div class="mod_brief"><a class="_share_title" href="${page === 1 ? 'https://example.org/notes' : 'javascript:alert(1)'}">游记第${page}篇</a>
          <p>分享摘要</p><p class="comming">来自：旅行日记</p></div>
        <a class="img_wrap"><img src="${image}" onerror="window.__archiveAttack=true"></a>
        <div class="mod_scraps"><span class="mgrl">2025年01月0${page}日 18:27</span></div>
        <script>window.__archiveAttack=true</script>
      </div>`
  })),
  getShareComments: call('share-comments', ({ shareId }) => ({
    code: 0,
    total: 1,
    comments: [
      {
        id: shareId,
        poster: { uin: person, name: '读者' },
        content: '来自分享的评论',
        postTime: 1700000000
      }
    ]
  })),
  getFavList: call('fav', { code: 0, favList: [], total: 0 }),
  getFeedsCount: async () => ({ code: 0, counts: {} }),
  getVisitorStatus: async () => ({ code: 0, data: { module_3: {} } }),
  getSpaceHistory: call('history', ({ kind }) => ({
    code: 0,
    items:
      kind === 'recovery'
        ? [
            { days: 7, uins: ['20002'] },
            { days: 14, uins: ['20002', '30003'] }
          ]
        : kind === 'faces'
          ? [
              {
                key: 'one',
                count: window.archiveQA.emptyFaces ? 0 : 2,
                boxes: [
                  { left: 10, top: 20, width: 15, height: 10 },
                  { left: 60, top: 10, width: 20, height: 15 }
                ]
              }
            ]
          : kind === 'apps'
            ? [{ id: '1', name: '旧应用', time: 0, last: 0 }]
            : ['one', 'two'].map((id, i) => ({
                id,
                time: 1700000000 - i * 60,
                pictures: ['https://a.qq.com/cover.gif'],
                count: 3
              }))
  })),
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
const photoType = ref('my-photos')
const left = ref({
  updateFeedsStats() {},
  updatePhotoStats(stats) {
    window.archiveQA.stats = stats
  },
  friendPhotoFilters: { year: 'all', media: 'all', owner: '' }
})
window.archiveQA.filters = left.value.friendPhotoFilters
const faces = new URLSearchParams(location.search).has('faces')
const calendar = new URLSearchParams(location.search).has('calendar')
const group = new URLSearchParams(location.search).has('group')
const groupSection = ref('')
window.archiveQA.browsing = group
const app = createApp({
  render: () =>
    h('div', { style: 'height:100%;min-height:0;display:flex;flex-direction:column' }, [
      group
        ? h('div', { style: 'display:flex;min-height:0;flex:1' }, [
            h('aside', { style: 'width:240px;display:flex;flex-direction:column;min-height:0' }, [
              h(FriendDrawer)
            ]),
            groupSection.value &&
              h(GroupSpace, {
                section: groupSection.value,
                onEnterFriend: (member) => {
                  window.archiveQA.visited = member.uin
                },
                onChangeSection: (value) => {
                  groupSection.value = value
                }
              })
          ])
        : faces
          ? h(AlbumFaceWall, {
              album: { id: 'test', name: '我的相册' },
              photos: [{ lloc: 'one', url: 'https://a.qq.com/one.jpg', is_video: '0' }]
            })
          : calendar
            ? h(PhotoModule, {
                photoType: photoType.value,
                onPhotoTypeChange: (value) => {
                  photoType.value = value
                }
              })
            : feedsVisible.value
              ? h(Feeds)
              : h('div', '正在浏览其他内容'),
      faces && h(FriendRecovery),
      h(ArchiveProgress)
    ])
})
  .use(pinia)
  .use(ElementPlus)
app.component('SpringGridSnow', SpringGridSnow)
app.component('SeasonalSnowCap', SpringSnowCap)
window.archiveQA.theme = ref('')
app.provide('activeThemeId', window.archiveQA.theme)
app.provide('groupSection', groupSection)
app.provide('hostUinOverride', host)
app.provide('leftRef', left)
const user = useUserStore(pinia)
user.Uin = actor
user.PSkey = 'isolated-fixture'
user.userInfo = { uin: actor, nick: '归档测试' }
window.archiveQA.privacy = usePrivacyStore(pinia)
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
