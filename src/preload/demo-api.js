import { sortDownloadTasks } from '../shared/download-task-sort.js'
import { normalizeDownloadConcurrency } from '../shared/download-concurrency.mjs'

const createDemoConcurrencySettings = () => {
  let concurrency = 3
  let automatic = true
  return {
    getConcurrency: async () => concurrency,
    getConcurrencySettings: async () => ({ concurrency, automatic }),
    setAutomaticConcurrency: async (enabled) => {
      automatic = Boolean(enabled)
      return { concurrency, automatic }
    },
    setConcurrency: async (value) => {
      concurrency = normalizeDownloadConcurrency(value)
      automatic = false
      return concurrency
    }
  }
}

const DEMO_ORIGIN = 'http://127.0.0.1:4173'
const asset = (name) => `${DEMO_ORIGIN}/assets/demo/${name}.png`
const noop = async () => ({ code: 0 })
const listen = () => () => {}

const images = ['sunset', 'flowers', 'coffee', 'city', 'cat', 'sky'].map(asset)
const now = Math.floor(Date.now() / 1000)

const albums = [
  {
    id: 'demo-daily',
    classid: 1,
    name: '生活随拍',
    total: 36,
    priv: 1,
    comment: 0,
    createtime: now - 360 * 86400,
    lastuploadtime: now - 2 * 86400,
    modifytime: now - 86400,
    coverUrl: images[2]
  },
  {
    id: 'demo-travel',
    classid: 1,
    name: '沿途风景',
    total: 48,
    priv: 1,
    comment: 6,
    createtime: now - 720 * 86400,
    lastuploadtime: now - 12 * 86400,
    modifytime: now - 10 * 86400,
    coverUrl: images[0]
  },
  {
    id: 'demo-pets',
    classid: 1,
    name: '猫咪日常',
    total: 24,
    priv: 1,
    comment: 2,
    createtime: now - 180 * 86400,
    lastuploadtime: now - 4 * 86400,
    modifytime: now - 4 * 86400,
    coverUrl: images[4]
  },
  {
    id: 'demo-memories',
    classid: 2,
    name: '值得纪念',
    total: 18,
    priv: 1,
    comment: 0,
    createtime: now - 1080 * 86400,
    lastuploadtime: now - 90 * 86400,
    modifytime: now - 72 * 86400,
    coverUrl: images[1]
  }
]

const photos = Array.from({ length: 18 }, (_, index) => {
  const url = images[index % images.length]
  return {
    id: `demo-photo-${index + 1}`,
    lloc: `demo-lloc-${index + 1}`,
    picKey: `demo-key-${index + 1}`,
    name: `演示照片 ${String(index + 1).padStart(2, '0')}.png`,
    url,
    pre: url,
    raw: url,
    modifytime: now - Math.floor(index / 6) * 86400,
    is_video: 0,
    size: 1280000 + index * 32000
  }
})

const feedHtml = (text, media, topicId) => `
  <div class="f-single">
    <a href="https://user.qzone.qq.com/100012026">时光收藏夹</a>
    <div class="qz_info_cut">${text}</div>
    <div class="pic-content">
      ${media.map((url) => `<a class="img-item" href="${url}"><img src="${url}" data-origin="${url}"></a>`).join('')}
    </div>
    <span class="qz_like_btn_v3" data-likecnt="28" data-islike="0"></span>
    <span class="qz_btn_reply"><em>6</em></span>
    <span class="qz_retweet_btn"><em>2</em></span>
    <span class="state">浏览 126 次</span>
    <span class="phone-style">来自 企鹅相册 · QzonePhoto</span>
    <i name="feed_data" data-topicid="${topicId}"></i>
  </div>`

const feeds = [
  {
    key: 'demo-feed-1',
    uin: '100012026',
    nickname: '时光收藏夹',
    logimg: asset('logo'),
    abstime: now - 3600,
    feedstime: '今天 18:26',
    appid: 4,
    typeid: 0,
    commentcnt: 6,
    relycnt: 2,
    html: feedHtml('把日常认真保存下来，回看时每一张都有意义。', images.slice(0, 3), 'demo-travel')
  },
  {
    key: 'demo-feed-2',
    uin: '100012026',
    nickname: '时光收藏夹',
    logimg: asset('logo'),
    abstime: now - 90000,
    feedstime: '昨天 16:08',
    appid: 311,
    typeid: 0,
    commentcnt: 3,
    relycnt: 0,
    html: feedHtml('普通的一天，也值得留下一点颜色。', images.slice(3, 6), 'demo-daily')
  }
]

const demoBlogs = [
  {
    blogId: 'demo-blog-1',
    hostUin: '100012026',
    nickname: '时光收藏夹',
    title: '给照片留一点文字',
    abstract: '照片记录光线，文字记录当时的心情。',
    pubTime: now - 172800
  }
]

const photoFeeds = [
  {
    skey: 'demo-photo-feed-1',
    time: String(now - 3600),
    desc: '把日常认真保存下来，回看时每一张都有意义。',
    photos: photos.slice(0, 6).map((photo) => ({
      id: photo.id,
      name: photo.name,
      url: photo.url,
      picsmallurl: photo.pre,
      picbigurl: photo.raw,
      raw: photo.raw,
      picKey: photo.picKey,
      lloc: photo.lloc
    })),
    photo_total: 6,
    albumname: '沿途风景',
    albumid: 'demo-travel',
    type: 'upload_photo',
    praiseNum: 28,
    comment_total: 6,
    comments: [],
    like_users: '',
    visitorCount: 126,
    source_name: '企鹅相册 · QzonePhoto'
  },
  {
    skey: 'demo-photo-feed-2',
    time: String(now - 90000),
    desc: '普通的一天，也值得留下一点颜色。',
    photos: photos.slice(6, 12).map((photo) => ({
      id: photo.id,
      name: photo.name,
      url: photo.url,
      picsmallurl: photo.pre,
      picbigurl: photo.raw,
      raw: photo.raw,
      picKey: photo.picKey,
      lloc: photo.lloc
    })),
    photo_total: 6,
    albumname: '生活随拍',
    albumid: 'demo-daily',
    type: 'upload_photo',
    praiseNum: 16,
    comment_total: 3,
    comments: [],
    like_users: '',
    visitorCount: 84,
    source_name: '企鹅相册 · QzonePhoto'
  }
]

const videos = images.slice(0, 6).map((pre, index) => ({
  vid: `demo-video-${index + 1}`,
  title: ['海边日落', '花园散步', '周末咖啡', '城市夜色', '猫咪午后', '晴空片段'][index],
  desc: ['海边日落', '花园散步', '周末咖啡', '城市夜色', '猫咪午后', '晴空片段'][index],
  pre,
  url: pre,
  duration: 18 + index * 7,
  commentCount: index + 2,
  uploadTime: now - index * 86400 * 12,
  size: 8_000_000 + index * 1_200_000
}))

const downloadTasks = photos.slice(0, 6).map((photo, index) => ({
  id: `demo-download-${index + 1}`,
  name: photo.name,
  type: 'photo',
  thumbnail_url: photo.pre,
  status: index < 2 ? 'downloading' : index < 5 ? 'completed' : 'waiting',
  progress: index < 2 ? 42 + index * 26 : index < 5 ? 100 : 0,
  downloaded: index < 2 ? 3_200_000 + index * 900_000 : 7_500_000,
  total: 7_500_000,
  speed: index < 2 ? 1_800_000 + index * 600_000 : 0,
  directory: '/Users/demo/Pictures/企鹅相册/沿途风景',
  create_time: Date.now() - index * 60000,
  error: ''
}))

const getDemoDownloadPage = async ({ page = 1, pageSize = 10, status = null, sort } = {}) => {
  const tasks = sortDownloadTasks(
    downloadTasks.filter((task) => !status || status === 'all' || task.status === status),
    sort
  )
  return {
    tasks: tasks.slice((page - 1) * pageSize, page * pageSize),
    pagination: {
      page,
      pageSize,
      total: tasks.length,
      totalPages: Math.ceil(tasks.length / pageSize)
    }
  }
}

const uploadTasks = photos.slice(6, 12).map((photo, index) => ({
  id: `demo-upload-${index + 1}`,
  filename: photo.name,
  filePath: photo.pre,
  previewUrl: photo.pre,
  albumId: 'demo-daily',
  albumName: '生活随拍',
  status: index < 2 ? 'uploading' : index < 5 ? 'completed' : 'waiting',
  progress: index < 2 ? 36 + index * 31 : index < 5 ? 100 : 0,
  total: 6_800_000,
  speed: index < 2 ? 1_200_000 + index * 400_000 : 0,
  create_time: Date.now() - index * 70000,
  error: '',
  retryCount: 0
}))

export const createDemoQzoneAPI = (realApi) => ({
  ...realApi,
  demoMode: true,
  fetchUserInfo: async () => ({
    code: 0,
    data: {
      uin: '100012026',
      nick: '时光收藏夹',
      nickname: '时光收藏夹',
      level: 7,
      score: 28640,
      speed: 18,
      diskused: 6842,
      diskTotal: 51200
    }
  }),
  setQzoneAuth: noop,
  getPhotoList: async () => ({
    code: 0,
    data: {
      albumsInUser: albums.length,
      user: { diskused: 6842 },
      classList: [
        { id: 1, name: '我的相册' },
        { id: 2, name: '珍藏时光' }
      ],
      albumListModeClass: [
        { classId: 1, className: '我的相册', albumList: albums.slice(0, 3), nextPageStart: 3 },
        { classId: 2, className: '珍藏时光', albumList: albums.slice(3), nextPageStart: 1 }
      ]
    }
  }),
  getPhotoByTopicId: async ({ pageStart = 0, pageNum = 100 } = {}) => ({
    code: 0,
    data: {
      photoList: photos.slice(pageStart, pageStart + pageNum),
      totalInAlbum: photos.length,
      nextPageStart: Math.min(pageStart + pageNum, photos.length),
      hasMore: pageStart + pageNum < photos.length,
      requestedCount: pageNum,
      skippedCount: 0
    }
  }),
  getAlbumQA: async () => ({ code: 0, data: {} }),
  getAlbumVisitors: async () => ({
    code: 0,
    data: {
      modvisitcount: [{ totalcount: 0, todaycount: 0 }],
      items: [],
      calvisitcount: Array(31).fill(0)
    }
  }),
  getFeeds: async () => ({ code: 0, data: { feeds: photoFeeds } }),
  getFriendPhotos: async () => ({ code: 0, data: { photos: [], hasmore: false } }),
  getHomeFeeds: async () => ({ code: 0, hasMore: false, pager: { start: feeds.length }, feeds }),
  deleteFeed: async () => ({ code: 0, message: 'success' }),
  setFeedTop: async () => ({ code: 0, message: 'success' }),
  getFriendFeeds: async () => ({ code: 0, hasMore: false, feeds }),
  getAboutMeFeeds: async () => ({ code: 0, hasMore: false, feeds }),
  getMobileInteractions: async () => ({ code: 0, hasMore: false, feeds: [] }),
  getLastYearFeeds: async () => ({ code: 0, hasMore: false, feeds }),
  getShareList: async () => ({ code: 0, html: '<div class="mod_contlist">分享为空哦</div>' }),
  getShareComments: async () => ({ code: 0, comments: [], total: 0 }),
  getBlogList: async () => ({
    code: 0,
    total: demoBlogs.length,
    pos: 0,
    num: 15,
    hasMore: false,
    blogs: demoBlogs
  }),
  getFeedsCount: async () => ({ code: 0, counts: { myFeeds_new_cnt: 2, friendFeeds_new_cnt: 8 } }),
  getFeedComments: async () => ({ code: 0, comments: [] }),
  getFeedLikers: async () => ({ code: 0, total: 0, likers: [], nextCursor: '0', hasMore: false }),
  getShuoshuoComments: async () => ({ code: 0, comments: [], hasMore: false }),
  getShuoshuo: async () => ({ code: 0, msglist: [] }),
  getScheduledShuoshuo: async () => ({
    code: 0,
    total: 0,
    pos: 0,
    num: 10,
    hasMore: false,
    msglist: []
  }),
  getVisitorStatus: async () => ({
    code: 0,
    data: { module_3: { data: { items: [] } } }
  }),
  getVisitorDetail: async ({ mod = 2 } = {}) => ({
    code: 0,
    data: {
      count: mod === 2 ? 12 : 0,
      items: [],
      calvisitcount: Array(30).fill(0),
      modvisitcount: [
        { mod: 0, todaycount: 18, totalcount: 8642 },
        { mod: 2, todaycount: 6, totalcount: 3126 }
      ],
      visitor_to_blk_count: 0,
      max_show_visitor_num: 12
    }
  }),
  getSpaceHistory: async () => ({ code: 0, items: [] }),
  getVisitorMore: async ({ page = 1 } = {}) => ({
    code: 0,
    page,
    totalPages: 1,
    total: 0,
    blockedCount: 0,
    items: []
  }),
  getQQGroups: async () => ({ code: 0, data: { groupinfo: [] } }),
  verifyGroupLogin: async () => ({ code: 0 }),
  getGroupPage: async () => ({ code: 0, data: { items: [], hasMore: false, total: 0 } }),
  getQQGroupMembers: async () => ({ code: 0, data: { groupmeminfo: {} } }),
  getVideoList: async () => ({
    code: 0,
    data: {
      Videos: videos,
      UserInfo: { diskUsed: 6842, diskTotal: 51200 },
      total: videos.length,
      nextPageStart: videos.length,
      isLast: 'true'
    }
  }),
  getImagePreview: async ({ filePath } = {}) => ({ dataUrl: filePath || images[0] }),
  getVideoPreview: async () => ({ dataUrl: images[5] }),
  app: {
    ...realApi.app,
    fetchNotices: async () => ({ code: 0, data: [] }),
    reportHealth: noop,
    submitFeedback: noop,
    fetchFeedbackReplies: async () => ({ replies: [] }),
    uploadLogs: noop
  },
  update: {
    ...realApi.update,
    checkForUpdates: async () => ({ code: 0, updateAvailable: false }),
    onUpdateChecking: listen,
    onUpdateAvailable: listen,
    onUpdateNotAvailable: listen,
    onDownloadProgress: listen,
    onUpdateDownloadFallback: listen,
    onUpdateDownloaded: listen,
    onUpdateError: listen,
    removeAllListeners: () => {}
  },
  download: {
    ...realApi.download,
    startContactBackup: async () => ({ taskId: 'demo-contact-backup' }),
    updateContactBackup: noop,
    finishContactBackup: async () => ({
      directory: '/Users/demo/Pictures/企鹅相册/联系人备份/2026-09-19_08-09-10_全部联系人',
      fileNames: [
        '联系人总览_2026-09-19_08-09-10.html',
        '备份说明_2026-09-19_08-09-10.txt',
        '联系人数据_2026-09-19_08-09-10.json',
        '联系人汇总_12条.csv',
        '好友/好友名单_2026-09-19_08-09-10.html',
        '好友/好友分组_3组.csv',
        '群/群与成员_2026-09-19_08-09-10.html',
        '亲密度/亲密度名单_2026-09-19_08-09-10.html'
      ],
      warningCount: 0
    }),
    failContactBackup: noop,
    openContactBackupOverview: async () => ({ success: true }),
    getTasks: getDemoDownloadPage,
    getActiveTasks: async () => downloadTasks.filter((task) => task.status === 'downloading'),
    getBatches: async () => [],
    finishBatch: async () => null,
    getStats: async () => ({
      total: 6,
      waiting: 1,
      downloading: 2,
      completed: 3,
      error: 0,
      paused: 0,
      cancelled: 0,
      active: 2
    }),
    getDefaultPath: async () => '/Users/demo/Pictures/企鹅相册',
    ...createDemoConcurrencySettings(),
    getReplaceExistingSetting: async () => false,
    getTimePreference: async () => 'shoot',
    setTimePreference: async (preference) => (preference === 'upload' ? 'upload' : 'shoot'),
    setCurrentUser: noop,
    setManagerOpen: noop,
    requestTasksPage: getDemoDownloadPage,
    onStatsUpdate: listen,
    onActiveTasksUpdate: listen,
    onTaskChanges: listen,
    onTasksPage: listen,
    onActiveCountUpdate: listen,
    onDetailedStatusUpdate: listen,
    removeAllListeners: () => {}
  },
  upload: {
    ...realApi.upload,
    getTasks: async () => ({
      tasks: uploadTasks,
      pagination: { page: 1, pageSize: 10, total: 6, totalPages: 1 }
    }),
    getActiveTasks: async () => uploadTasks.filter((task) => task.status === 'uploading'),
    getStats: async () => ({
      total: 6,
      waiting: 1,
      uploading: 2,
      completed: 3,
      error: 0,
      paused: 0,
      cancelled: 0,
      active: 2
    }),
    getAlbumsWithStats: async () =>
      albums.map((album) => ({
        id: album.id,
        name: album.name,
        total: album.total,
        waiting: 0,
        uploading: album.id === 'demo-daily' ? 2 : 0,
        completed: album.id === 'demo-daily' ? 3 : 0
      })),
    getConcurrency: async () => 3,
    setCurrentUser: noop,
    setManagerOpen: noop,
    onStatsUpdate: listen,
    onActiveTasksUpdate: listen,
    onTaskChanges: listen,
    onTasksPage: listen,
    onActiveCountUpdate: listen,
    onDetailedStatusUpdate: listen,
    removeAllListeners: () => {}
  }
})
