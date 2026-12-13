import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC_AUTH,
  IPC_DOWNLOAD,
  IPC_UPLOAD,
  IPC_PHOTO,
  IPC_USER,
  IPC_FRIEND,
  IPC_UPDATE,
  IPC_FILE,
  IPC_APP,
  IPC_SHELL,
  IPC_WINDOW
} from '@shared/ipc-channels'
import { ipcClient } from '@preload/lib/ipc-client'
import { registerAuthExpiredCallback } from '@preload/lib/auth-checker'
import { getQrLoginFailure } from '@shared/qr-login-response.mjs'
import { createDemoQzoneAPI } from './demo-api'

const SAFE_INVOKE_CHANNELS = new Set([
  IPC_WINDOW.MINIMIZE,
  IPC_WINDOW.MAXIMIZE,
  IPC_WINDOW.CLOSE,
  IPC_WINDOW.IS_MAXIMIZED,
  IPC_WINDOW.OPEN_QZONE_WEB,
  IPC_APP.GET_INFO,
  IPC_APP.GET_API_CONFIG,
  IPC_SHELL.OPEN_EXTERNAL
])
const SAFE_LISTEN_CHANNELS = new Set([IPC_WINDOW.MAXIMIZED])

const invokeSafe = (channel, ...args) => {
  if (!SAFE_INVOKE_CHANNELS.has(channel)) {
    return Promise.reject(new Error(`不允许调用 IPC 通道: ${String(channel)}`))
  }
  return ipcRenderer.invoke(channel, ...args)
}

// 读取类接口如果在主进程发生网络、超时或解析异常，必须把真实的安全错误说明
// 交给界面分类展示；否则 IPC 会只返回 null，界面无法区分空数据与读取失败。
const callReadable = (channel, payload = {}, { background = false, ...meta } = {}) =>
  ipcClient.call(channel, payload, meta, { throwOnResponseError: true, background })

try {
  const QzoneAPI = {
    // 获取二维码图片
    getAuthQRCode: () => ipcClient.call(IPC_AUTH.GET_QR, {}, {}, { throwOnResponseError: true }),
    // 监听登录结果
    checkLoginState: (data) =>
      ipcClient.call(
        IPC_AUTH.LISTEN_QR,
        data,
        {},
        {
          throwOnResponseError: true,
          responseCheck: getQrLoginFailure
        }
      ),
    // 获取登录ck
    getLoginInfo: (url) =>
      ipcClient.call(IPC_AUTH.LOGIN_INFO, { url }, {}, { throwOnResponseError: true }),
    // 获取本地账号列表
    getLocalUnis: () => ipcClient.call(IPC_AUTH.LOCAL_UNIS),
    // 获取本地登录跳转的url用于登录
    getLocalLoginJump: (userInfo) =>
      ipcClient.call(IPC_AUTH.LOCAL_LOGIN, { userInfo }, {}, { throwOnResponseError: true }),
    // 获取个人信息
    fetchUserInfo: () => callReadable(IPC_USER.ME_INFO),
    // 获取相册列表
    getPhotoList: (data, meta) => callReadable(IPC_PHOTO.PHOTO_LIST, data, meta),
    // 获取我的相册中的照片
    getPhotoByTopicId: (data, meta) => callReadable(IPC_PHOTO.PHOTO_BY_TOPIC_ID, data, meta),
    // 获取照片浮层视图列表
    getPhotoFloatviewList: (data, meta) => callReadable(IPC_PHOTO.PHOTO_FLOATVIEW_LIST, data, meta),
    // 获取照片或视频信息
    getPhotoOrVideoInfo: (data, meta) => callReadable(IPC_PHOTO.PHOTO_OR_VIDEO_INFO, data, meta),
    // 获取视频信息
    getVideoInfo: (data, meta) => callReadable(IPC_PHOTO.VIDEO_INFO, data, meta),
    // 批量获取视频信息
    batchGetVideoInfo: (data, meta) => callReadable(IPC_PHOTO.BATCH_VIDEO_INFO, data, meta),
    // 删除照片
    deletePhotos: (data, meta) => ipcClient.call(IPC_PHOTO.DELETE_PHOTOS, data, meta),
    // 获取QQ空间动态（说说）
    getFeeds: (data, meta) => callReadable(IPC_PHOTO.GET_FEEDS, data, meta),
    // 删除动态
    deleteFeed: (data, meta) => ipcClient.call(IPC_PHOTO.DELETE_FEED, data, meta),
    // 置顶或取消置顶自己的动态
    setFeedTop: (data, meta) => ipcClient.call(IPC_PHOTO.SET_FEED_TOP, data, meta),
    // 获取视频列表
    getVideoList: (data, meta) => callReadable(IPC_PHOTO.GET_VIDEO_LIST, data, meta),
    // 获取相册问题和答案
    getAlbumQA: (data, meta) => callReadable(IPC_PHOTO.GET_ALBUM_QA, data, meta),
    // 获取相册访客信息（总访客 / 今日访客 / 最近访客列表）
    getAlbumVisitors: (data, meta) => callReadable(IPC_PHOTO.GET_ALBUM_VISITORS, data, meta),
    // 获取好友照片动态流
    getFriendPhotos: (data, meta) => callReadable(IPC_PHOTO.GET_FRIEND_PHOTOS, data, meta),
    // 获取「好友动态」时间线（scope=0 好友 / scope=7 特别关心）
    getFriendFeeds: (data, meta) => callReadable(IPC_PHOTO.GET_FRIEND_FEEDS, data, meta),
    // 获取「我的主页 / 好友主页」时间线
    getHomeFeeds: (data, meta) => callReadable(IPC_PHOTO.GET_HOME_FEEDS, data, meta),
    // 拉某条好友动态的评论列表（顶层评论 + 子回复，预渲染 HTML）
    getFeedComments: (data, meta) => callReadable(IPC_PHOTO.GET_FEED_COMMENTS, data, meta),
    getFeedLikers: (data, meta) => callReadable(IPC_PHOTO.GET_FEED_LIKERS, data, meta),
    getShuoshuoComments: (data, meta) => callReadable(IPC_PHOTO.GET_SHUOSHUO_COMMENTS, data, meta),
    // 顶部 5 类动态未读计数（动态 tab 角标）
    getFeedsCount: (data, meta) => callReadable(IPC_PHOTO.GET_FEEDS_COUNT, data, meta),
    // 「与我相关」时间线（feeds2_html_pav_all）
    getAboutMeFeeds: (data, meta) => callReadable(IPC_PHOTO.GET_ABOUT_ME_FEEDS, data, meta),
    getMobileInteractions: (data, meta) =>
      callReadable(IPC_PHOTO.GET_MOBILE_INTERACTIONS, data, { ...meta, skipAuthCheck: true }),
    // 「那年今日」时间线（feeds2_html_today_lastyear）
    getLastYearFeeds: (data, meta) => callReadable(IPC_PHOTO.GET_LAST_YEAR_FEEDS, data, meta),
    // 「我的收藏」列表（get_fav_list）
    getFavList: (data, meta) => callReadable(IPC_PHOTO.GET_FAV_LIST, data, meta),
    // 获取「留言板」列表
    getMessageBoard: (data, meta) => callReadable(IPC_PHOTO.GET_MESSAGE_BOARD, data, meta),
    // 获取「日志」摘要列表
    getShareList: (data, meta) => callReadable(IPC_PHOTO.GET_SHARE_LIST, data, meta),
    getShareComments: (data, meta) => callReadable(IPC_PHOTO.GET_SHARE_COMMENTS, data, meta),
    getBlogList: (data, meta) => callReadable(IPC_PHOTO.GET_BLOG_LIST, data, meta),
    getBlogDetail: (data, meta) => callReadable(IPC_PHOTO.GET_BLOG_DETAIL, data, meta),
    getBlogComments: (data, meta) => callReadable(IPC_PHOTO.GET_BLOG_COMMENTS, data, meta),
    // 获取好友亲密度列表
    getFriendList: (data, meta) => callReadable(IPC_FRIEND.GET_FRIEND_LIST, data, meta),
    // 获取 QQ 好友及分组
    getQQFriends: (data, meta) => callReadable(IPC_FRIEND.GET_QQ_FRIENDS, data, meta),
    // 获取当前账号可见的 QQ 群
    getQQGroups: (data, meta) => callReadable(IPC_FRIEND.GET_QQ_GROUPS, data, meta),
    verifyGroupLogin: (purpose = 'notices') =>
      callReadable(IPC_FRIEND.GROUP_LOGIN, { purpose }, { skipAuthCheck: true, background: true }),
    getGroupPage: (data, { background = false } = {}) =>
      callReadable(IPC_FRIEND.GET_GROUP_PAGE, data, { skipAuthCheck: true, background }),
    getQQGroupMembers: (data, meta) => callReadable(IPC_FRIEND.GET_QQ_GROUP_MEMBERS, data, meta),
    // 获取好友个人名片（真实姓名、亲密度、星座等）
    getPersonalCard: (data, meta) => callReadable(IPC_USER.PERSONAL_CARD, data, meta),
    // 获取访客在线状态
    getVisitorStatus: (meta) => callReadable(IPC_USER.VISITOR_STATUS, {}, meta),
    // 获取访客详细记录
    getVisitorDetail: (data, meta) => callReadable(IPC_USER.VISITOR_DETAIL, data, meta),
    getSpaceHistory: (data, meta) => callReadable(IPC_USER.SPACE_HISTORY, data, meta),
    getVisitorMore: (data, meta) => callReadable(IPC_USER.VISITOR_MORE, data, meta),
    // 获取说说列表（含评论IP、设备型号）
    getShuoshuo: (data, meta) => callReadable(IPC_USER.SHUOSHUO, data, meta),
    getShuoshuoDetail: (data, meta) => callReadable(IPC_USER.SHUOSHUO_DETAIL, data, meta),
    // 获取当前账号的定时说说（只读）
    getScheduledShuoshuo: (data, meta) => callReadable(IPC_USER.SCHEDULED_SHUOSHUO, data, meta),
    // 同步给内置 QQ 空间网页窗口使用，避免打开用户主页时重复登录
    setQzoneAuth: (auth) => ipcRenderer.invoke(IPC_WINDOW.SET_QZONE_AUTH, auth),

    // 文件系统相关API
    openFileDialog: (data) => ipcClient.call(IPC_FILE.DIALOG_OPEN_FILE, data),
    getFileInfo: (data) => ipcClient.call(IPC_FILE.GET_FILE_INFO, data),
    getImagePreview: (data) => ipcClient.call(IPC_FILE.GET_IMAGE_PREVIEW, data),
    getVideoPreview: (data) => ipcClient.call(IPC_FILE.GET_VIDEO_PREVIEW, data),
    getVideoMetadata: (data) => ipcClient.call(IPC_FILE.GET_VIDEO_METADATA, data),

    // 下载相关API
    download: {
      // 任务管理
      addTask: (options) => ipcClient.call(IPC_DOWNLOAD.ADD_TASK, options),
      addAlbum: (albumData) => ipcClient.call(IPC_DOWNLOAD.ADD_ALBUM, albumData),
      addFeeds: (feedsData) => ipcClient.call(IPC_DOWNLOAD.ADD_FEEDS, feedsData),
      startFeedArchive: (snapshot) =>
        ipcClient.call(
          IPC_DOWNLOAD.START_FEED_ARCHIVE,
          snapshot,
          {},
          { throwOnResponseError: true, responseCheck: () => null }
        ),
      openFeedArchive: (taskId) => ipcClient.call(IPC_DOWNLOAD.OPEN_FEED_ARCHIVE, { taskId }),
      startContactBackup: (options) => ipcClient.call(IPC_DOWNLOAD.START_CONTACT_BACKUP, options),
      updateContactBackup: (data) => ipcClient.call(IPC_DOWNLOAD.UPDATE_CONTACT_BACKUP, data),
      finishContactBackup: (data) => ipcClient.call(IPC_DOWNLOAD.FINISH_CONTACT_BACKUP, data),
      failContactBackup: (data) => ipcClient.call(IPC_DOWNLOAD.FAIL_CONTACT_BACKUP, data),
      getTasks: (params = {}) => ipcClient.call(IPC_DOWNLOAD.GET_TASKS, params),
      getTaskPreview: (taskId) => ipcClient.call(IPC_DOWNLOAD.GET_TASK_PREVIEW, { taskId }),
      getActiveTasks: () => ipcClient.call(IPC_DOWNLOAD.GET_ACTIVE_TASKS),
      getStats: () => ipcClient.call(IPC_DOWNLOAD.GET_STATS),
      getBatches: (limit = 30) => ipcClient.call(IPC_DOWNLOAD.GET_BATCHES, { limit }),
      finishBatch: (data) => ipcClient.call(IPC_DOWNLOAD.FINISH_BATCH, data),

      // 任务控制
      pauseTask: (taskId) => ipcClient.call(IPC_DOWNLOAD.PAUSE_TASK, taskId),
      resumeTask: (taskId) => ipcClient.call(IPC_DOWNLOAD.RESUME_TASK, taskId),
      retryTask: (taskId) => ipcClient.call(IPC_DOWNLOAD.RETRY_TASK, taskId),
      deleteTask: (params) => ipcClient.call(IPC_DOWNLOAD.DELETE_TASK, params),

      // 批量操作
      cancelAll: () => ipcClient.call(IPC_DOWNLOAD.CANCEL_ALL),
      resumeAll: () => ipcClient.call(IPC_DOWNLOAD.RESUME_ALL),
      clearTasks: () => ipcClient.call(IPC_DOWNLOAD.CLEAR_TASKS),

      // 文件操作
      selectDirectory: () => ipcClient.call(IPC_DOWNLOAD.SELECT_DIRECTORY),
      openFolder: (folderPath) => ipcClient.call(IPC_DOWNLOAD.OPEN_FOLDER, { folderPath }),
      openContactBackupOverview: (taskId) =>
        ipcClient.call(IPC_DOWNLOAD.OPEN_CONTACT_BACKUP_OVERVIEW, { taskId }),
      getDefaultPath: () => ipcClient.call(IPC_DOWNLOAD.GET_DEFAULT_PATH),
      setDefaultPath: (path) => ipcClient.call(IPC_DOWNLOAD.SET_DEFAULT_PATH, path),

      // 设置管理
      getConcurrency: () => ipcClient.call(IPC_DOWNLOAD.GET_CONCURRENCY),
      getSpeedLimit: () => ipcClient.call(IPC_DOWNLOAD.GET_SPEED_LIMIT),
      setSpeedLimit: (rate) => ipcClient.call(IPC_DOWNLOAD.SET_SPEED_LIMIT, rate),
      setConcurrency: (concurrency) => ipcClient.call(IPC_DOWNLOAD.SET_CONCURRENCY, concurrency),
      getConcurrencySettings: () => ipcClient.call(IPC_DOWNLOAD.GET_CONCURRENCY_SETTINGS),
      setAutomaticConcurrency: (enabled) =>
        ipcClient.call(IPC_DOWNLOAD.SET_AUTOMATIC_CONCURRENCY, enabled),
      getReplaceExistingSetting: () => ipcClient.call(IPC_DOWNLOAD.GET_REPLACE_EXISTING),
      setReplaceExistingSetting: (replaceExisting) =>
        ipcClient.call(IPC_DOWNLOAD.SET_REPLACE_EXISTING, replaceExisting),
      getWriteFeedDescriptionSetting: () => ipcClient.call(IPC_DOWNLOAD.GET_WRITE_FEED_DESCRIPTION),
      setWriteFeedDescriptionSetting: (enabled) =>
        ipcClient.call(IPC_DOWNLOAD.SET_WRITE_FEED_DESCRIPTION, enabled),
      getTimePreference: () => ipcClient.call(IPC_DOWNLOAD.GET_TIME_PREFERENCE),
      setTimePreference: (preference) =>
        ipcClient.call(IPC_DOWNLOAD.SET_TIME_PREFERENCE, preference),

      // 用户管理
      setCurrentUser: (uin) => ipcClient.call(IPC_DOWNLOAD.SET_CURRENT_USER, { uin }),

      // 事件监听 - 新的推送事件
      onStatsUpdate: (callback) => ipcClient.on(IPC_DOWNLOAD.STATS_UPDATE, callback),
      onActiveTasksUpdate: (callback) => ipcClient.on(IPC_DOWNLOAD.ACTIVE_TASKS_UPDATE, callback),
      onTaskChanges: (callback) => ipcClient.on(IPC_DOWNLOAD.TASK_CHANGES, callback),
      onTasksPage: (callback) => ipcClient.on(IPC_DOWNLOAD.TASKS_PAGE, callback),
      onActiveCountUpdate: (callback) => ipcClient.on(IPC_DOWNLOAD.ACTIVE_COUNT_UPDATE, callback),
      onDetailedStatusUpdate: (callback) =>
        ipcClient.on(IPC_DOWNLOAD.DETAILED_STATUS_UPDATE, callback),

      // 移除监听器
      removeAllListeners: () => {
        ipcClient.removeAllListeners(IPC_DOWNLOAD.STATS_UPDATE)
        ipcClient.removeAllListeners(IPC_DOWNLOAD.ACTIVE_TASKS_UPDATE)
        ipcClient.removeAllListeners(IPC_DOWNLOAD.TASK_CHANGES)
        ipcClient.removeAllListeners(IPC_DOWNLOAD.TASKS_PAGE)
        ipcClient.removeAllListeners(IPC_DOWNLOAD.ACTIVE_COUNT_UPDATE)
        // ipcClient.removeAllListeners(IPC_DOWNLOAD.DETAILED_STATUS_UPDATE)
      },

      // 设置下载管理器打开状态
      setManagerOpen: (isOpen) => ipcClient.call(IPC_DOWNLOAD.SET_MANAGER_OPEN, { isOpen }),

      // 请求分页任务列表
      requestTasksPage: (params = {}) => ipcClient.call(IPC_DOWNLOAD.REQUEST_TASKS_PAGE, params)
    },

    // 上传相关API
    upload: {
      // 任务管理
      addTask: (options) => ipcClient.call(IPC_UPLOAD.ADD_TASK, options),
      addBatchTasks: (files, albumId, albumName, sessionId) =>
        ipcClient.call(IPC_UPLOAD.ADD_BATCH_TASKS, { files, albumId, albumName, sessionId }),
      getTasks: (params = {}) => ipcClient.call(IPC_UPLOAD.GET_TASKS, params),
      getActiveTasks: () => ipcClient.call(IPC_UPLOAD.GET_ACTIVE_TASKS),
      getPendingTasksByAlbum: (albumId) =>
        ipcClient.call(IPC_UPLOAD.GET_PENDING_TASKS_BY_ALBUM, albumId),
      getTasksBySession: (sessionId) => ipcClient.call(IPC_UPLOAD.GET_TASKS_BY_SESSION, sessionId),
      getStats: () => ipcClient.call(IPC_UPLOAD.GET_STATS),

      // 任务控制
      pauseTask: (taskId) => ipcClient.call(IPC_UPLOAD.PAUSE_TASK, taskId),
      resumeTask: (taskId) => ipcClient.call(IPC_UPLOAD.RESUME_TASK, taskId),
      retryTask: (taskId) => ipcClient.call(IPC_UPLOAD.RETRY_TASK, taskId),
      deleteTask: (taskId) => ipcClient.call(IPC_UPLOAD.DELETE_TASK, taskId),

      // 批量操作
      cancelAll: () => ipcClient.call(IPC_UPLOAD.CANCEL_ALL),
      cancelTasksByAlbum: (albumId, sessionId = null) =>
        ipcClient.call(IPC_UPLOAD.CANCEL_TASKS_BY_ALBUM, { albumId, sessionId }),
      deleteTasksBySession: (sessionId) =>
        ipcClient.call(IPC_UPLOAD.DELETE_TASKS_BY_SESSION, sessionId),
      pauseAll: () => ipcClient.call(IPC_UPLOAD.PAUSE_ALL),
      resumeAll: () => ipcClient.call(IPC_UPLOAD.RESUME_ALL),
      clearTasks: () => ipcClient.call(IPC_UPLOAD.CLEAR_TASKS),
      retryAllFailed: (albumId = null) => ipcClient.call(IPC_UPLOAD.RETRY_ALL_FAILED, albumId),
      clearCompleted: (albumId = null) => ipcClient.call(IPC_UPLOAD.CLEAR_COMPLETED, albumId),
      clearCancelled: (albumId = null) => ipcClient.call(IPC_UPLOAD.CLEAR_CANCELLED, albumId),

      // 设置管理
      getConcurrency: () => ipcClient.call(IPC_UPLOAD.GET_CONCURRENCY),
      getSpeedLimit: () => ipcClient.call(IPC_UPLOAD.GET_SPEED_LIMIT),
      setSpeedLimit: (rate) => ipcClient.call(IPC_UPLOAD.SET_SPEED_LIMIT, rate),
      setConcurrency: (concurrency) => ipcClient.call(IPC_UPLOAD.SET_CONCURRENCY, concurrency),

      // 用户管理
      setCurrentUser: (uin, p_skey, hostUin) =>
        ipcClient.call(IPC_UPLOAD.SET_CURRENT_USER, { uin, p_skey, hostUin }),

      // 相册管理
      getAlbumsWithStats: () => ipcClient.call(IPC_UPLOAD.GET_ALBUMS_WITH_STATS),
      getAlbumStats: (albumId) => ipcClient.call(IPC_UPLOAD.GET_ALBUM_STATS, albumId),

      // 事件监听 - 推送事件
      onStatsUpdate: (callback) => ipcClient.on(IPC_UPLOAD.STATS_UPDATE, callback),
      onActiveTasksUpdate: (callback) => ipcClient.on(IPC_UPLOAD.ACTIVE_TASKS_UPDATE, callback),
      onTaskChanges: (callback) => ipcClient.on(IPC_UPLOAD.TASK_CHANGES, callback),
      onTasksPage: (callback) => ipcClient.on(IPC_UPLOAD.TASKS_PAGE, callback),
      onActiveCountUpdate: (callback) => ipcClient.on(IPC_UPLOAD.ACTIVE_COUNT_UPDATE, callback),
      onDetailedStatusUpdate: (callback) =>
        ipcClient.on(IPC_UPLOAD.DETAILED_STATUS_UPDATE, callback),

      // 移除监听器
      removeAllListeners: () => {
        ipcClient.removeAllListeners(IPC_UPLOAD.STATS_UPDATE)
        ipcClient.removeAllListeners(IPC_UPLOAD.ACTIVE_TASKS_UPDATE)
        ipcClient.removeAllListeners(IPC_UPLOAD.TASK_CHANGES)
        ipcClient.removeAllListeners(IPC_UPLOAD.TASKS_PAGE)
        ipcClient.removeAllListeners(IPC_UPLOAD.ACTIVE_COUNT_UPDATE)
        ipcClient.removeAllListeners(IPC_UPLOAD.DETAILED_STATUS_UPDATE)
      },

      // 设置上传管理器打开状态
      setManagerOpen: (isOpen) => ipcClient.call(IPC_UPLOAD.SET_MANAGER_OPEN, isOpen),

      // 请求分页任务列表
      requestTasksPage: (params = {}) => ipcClient.call(IPC_UPLOAD.REQUEST_TASKS_PAGE, params)
    },

    // 更新相关API
    update: {
      // 检查更新
      checkForUpdates: () => ipcClient.call(IPC_UPDATE.CHECK_UPDATE),
      // 下载更新
      downloadUpdate: () => ipcClient.call(IPC_UPDATE.DOWNLOAD_UPDATE),
      // 取消下载
      cancelDownload: () => ipcClient.call(IPC_UPDATE.CANCEL_DOWNLOAD),
      // 安装更新
      installUpdate: () => ipcClient.call(IPC_UPDATE.INSTALL_UPDATE),
      // 获取下载进度
      getProgress: () => ipcClient.call(IPC_UPDATE.GET_PROGRESS),

      // 更新事件监听
      onUpdateChecking: (callback) => ipcClient.on(IPC_UPDATE.CHECKING, callback),
      onUpdateAvailable: (callback) => ipcClient.on(IPC_UPDATE.AVAILABLE, callback),
      onUpdateNotAvailable: (callback) => ipcClient.on(IPC_UPDATE.NOT_AVAILABLE, callback),
      onDownloadProgress: (callback) => ipcClient.on(IPC_UPDATE.DOWNLOAD_PROGRESS, callback),
      onUpdateDownloadFallback: (callback) => ipcClient.on(IPC_UPDATE.DOWNLOAD_FALLBACK, callback),
      onUpdateDownloaded: (callback) => ipcClient.on(IPC_UPDATE.DOWNLOADED, callback),
      onUpdateError: (callback) => ipcClient.on(IPC_UPDATE.ERROR, callback),

      // 移除监听器
      removeAllListeners: () => {
        ipcClient.removeAllListeners(IPC_UPDATE.CHECKING)
        ipcClient.removeAllListeners(IPC_UPDATE.AVAILABLE)
        ipcClient.removeAllListeners(IPC_UPDATE.NOT_AVAILABLE)
        ipcClient.removeAllListeners(IPC_UPDATE.DOWNLOAD_PROGRESS)
        ipcClient.removeAllListeners(IPC_UPDATE.DOWNLOAD_FALLBACK)
        ipcClient.removeAllListeners(IPC_UPDATE.DOWNLOADED)
        ipcClient.removeAllListeners(IPC_UPDATE.ERROR)
      }
    },

    shell: {
      openExternal: (url) => ipcClient.call(IPC_SHELL.OPEN_EXTERNAL, url)
    },

    // 应用信息和用户体验优化上报
    app: {
      fetchNotices: ({ background = false, ...options } = {}) =>
        ipcClient.call(
          IPC_APP.FETCH_NOTICES,
          options,
          {},
          { background, throwOnResponseError: true }
        ),
      submitFeedback: (payload = {}) => ipcClient.call(IPC_APP.SUBMIT_FEEDBACK, payload),
      fetchFeedbackReplies: () => ipcClient.call(IPC_APP.FETCH_FEEDBACK_REPLIES),
      fetchFeedbackThreads: ({ background = false } = {}) =>
        ipcClient.call(
          IPC_APP.FETCH_FEEDBACK_THREADS,
          {},
          {},
          { background, throwOnResponseError: true }
        ),
      submitFeedbackMessage: (feedbackId, payload = {}) =>
        ipcClient.call(IPC_APP.SUBMIT_FEEDBACK_MESSAGE, { feedbackId, ...payload }),
      uploadLogs: (payload = {}) => ipcClient.call(IPC_APP.UPLOAD_LOGS, payload),
      reportHealth: (payload = {}) =>
        ipcClient.call(
          IPC_APP.REPORT_HEALTH,
          payload,
          {},
          { background: true, throwOnResponseError: true }
        )
    }
  }

  // 通用API - 包含窗口控制等基础功能
  const api = {
    // 兼容现有渲染层调用，但只允许明确列出的窗口、应用信息和外链通道。
    invoke: invokeSafe,
    on: (channel, callback) => {
      if (!SAFE_LISTEN_CHANNELS.has(channel)) {
        throw new Error(`不允许监听 IPC 通道: ${String(channel)}`)
      }
      const wrappedCallback = (event, ...args) => callback(...args)
      ipcRenderer.on(channel, wrappedCallback)
      return () => ipcRenderer.removeListener(channel, wrappedCallback)
    },
    // 注册认证过期回调
    onAuthExpired: (callback) => {
      registerAuthExpiredCallback(callback)
    }
  }

  contextBridge.exposeInMainWorld('api', api)

  contextBridge.exposeInMainWorld(
    'QzoneAPI',
    process.env.QZONE_DEMO_MODE === '1' ? createDemoQzoneAPI(QzoneAPI) : QzoneAPI
  )
} catch (error) {
  console.error('[Preload] 暴露API失败:', error)
  console.error('[Preload] 错误堆栈:', error.stack)
}
