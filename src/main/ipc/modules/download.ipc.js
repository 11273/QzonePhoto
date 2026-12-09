// eslint-disable-next-line no-unused-vars
import { DownloadService } from '@main/services/main/download'
import { ServiceNames } from '@main/services/service-manager'
import { IPC_DOWNLOAD } from '@shared/ipc-channels'
import { downloadEventPusher } from '@main/services/download-event-pusher'

export function createDownloadHandlers(service) {
  /** @type {DownloadService} */
  const downloadService = service.get(ServiceNames.DOWNLOAD)

  // 初始化推送管理器
  downloadEventPusher.setDownloadService(downloadService)
  downloadEventPusher.startPush()

  return {
    // 添加单个下载任务
    [IPC_DOWNLOAD.ADD_TASK]: async (event, context) => {
      return downloadService.addTask(context.payload)
    },

    // 添加相册下载任务
    [IPC_DOWNLOAD.ADD_ALBUM]: async (event, context) => {
      return await downloadService.addAlbumTasks(context.payload, context.headers)
    },

    // 添加动态/说说下载任务（按动态聚合）
    [IPC_DOWNLOAD.ADD_FEEDS]: async (event, context) => {
      return await downloadService.addFeedsTasks(context.payload, context.headers)
    },

    [IPC_DOWNLOAD.START_FEED_ARCHIVE]: async (_event, context) =>
      downloadService.startFeedArchive(context.payload, context.headers),

    [IPC_DOWNLOAD.OPEN_FEED_ARCHIVE]: async (_event, context) =>
      downloadService.openFeedArchive(context.payload?.taskId),

    [IPC_DOWNLOAD.START_CONTACT_BACKUP]: async (event, context) => {
      return await downloadService.startContactBackupTask(context.payload)
    },

    [IPC_DOWNLOAD.UPDATE_CONTACT_BACKUP]: async (event, context) => {
      return await downloadService.updateContactBackupTask(context.payload)
    },

    [IPC_DOWNLOAD.FINISH_CONTACT_BACKUP]: async (event, context) => {
      return await downloadService.finishContactBackupTask(context.payload)
    },

    [IPC_DOWNLOAD.FAIL_CONTACT_BACKUP]: async (event, context) => {
      return await downloadService.failContactBackupTask(context.payload)
    },

    // 获取任务列表（分页）
    [IPC_DOWNLOAD.GET_TASKS]: async (event, context) => {
      const taskId = context?.payload?.taskId
      if (taskId) {
        const task =
          downloadService.activeTasks.get(taskId) || downloadService.getTaskFromDB(taskId)
        return { tasks: task ? [task] : [] }
      }
      const { page = 1, pageSize = 50, status = null, sort = null } = context?.payload || {}
      return downloadService.getTasks(page, pageSize, status, sort)
    },

    [IPC_DOWNLOAD.GET_TASK_PREVIEW]: async (event, context) => {
      return downloadService.getTaskPreview(context?.payload?.taskId)
    },

    // 获取活跃任务
    [IPC_DOWNLOAD.GET_ACTIVE_TASKS]: async () => {
      return downloadService.getActiveTasks()
    },

    // 获取任务统计
    [IPC_DOWNLOAD.GET_STATS]: async () => {
      return downloadService.getTaskStats()
    },

    [IPC_DOWNLOAD.GET_BATCHES]: async (event, context) => {
      return downloadService.getDownloadBatches(context?.payload?.limit)
    },

    [IPC_DOWNLOAD.FINISH_BATCH]: async (event, context) => {
      return downloadService.finishDownloadBatch(context?.payload)
    },

    // 暂停任务
    [IPC_DOWNLOAD.PAUSE_TASK]: async (event, context) => {
      await downloadService.pauseTask(context.payload)
      return { success: true }
    },

    // 继续任务
    [IPC_DOWNLOAD.RESUME_TASK]: async (event, context) => {
      downloadService.setFeedArchiveAuth(context?.headers)
      await downloadService.resumeTask(context.payload)
      return { success: true }
    },

    // 重试任务
    [IPC_DOWNLOAD.RETRY_TASK]: async (event, context) => {
      downloadService.setFeedArchiveAuth(context?.headers)
      await downloadService.retryTask(context.payload)
      return { success: true }
    },

    // 删除任务
    [IPC_DOWNLOAD.DELETE_TASK]: async (event, context) => {
      const { taskId, deleteFile = false } = context.payload
      await downloadService.deleteTask(taskId, deleteFile)
      return { success: true }
    },

    // 取消所有任务
    [IPC_DOWNLOAD.CANCEL_ALL]: async () => {
      await downloadService.cancelAll()
      return { success: true }
    },

    // 恢复所有任务
    [IPC_DOWNLOAD.RESUME_ALL]: async (_event, context) => {
      downloadService.setFeedArchiveAuth(context?.headers)
      await downloadService.resumeAll()
      return { success: true }
    },

    // 清空任务列表
    [IPC_DOWNLOAD.CLEAR_TASKS]: async () => {
      await downloadService.clearTasks()
      return { success: true }
    },

    // 选择下载目录
    [IPC_DOWNLOAD.SELECT_DIRECTORY]: async () => {
      return downloadService.selectDirectory()
    },

    // 打开下载文件夹
    [IPC_DOWNLOAD.OPEN_FOLDER]: async (event, context) => {
      const folderPath = context?.payload?.folderPath
      return downloadService.openFolder(folderPath)
    },

    [IPC_DOWNLOAD.OPEN_CONTACT_BACKUP_OVERVIEW]: async (event, context) => {
      return downloadService.openContactBackupOverview(context?.payload?.taskId)
    },

    // 获取默认下载路径
    [IPC_DOWNLOAD.GET_DEFAULT_PATH]: async () => {
      return downloadService.getDefaultPath()
    },

    // 设置默认下载路径
    [IPC_DOWNLOAD.SET_DEFAULT_PATH]: async (event, context) => {
      return downloadService.setDefaultPath(context.payload)
    },

    // 获取并发数
    [IPC_DOWNLOAD.GET_CONCURRENCY]: async () => {
      return downloadService.getConcurrency()
    },

    [IPC_DOWNLOAD.GET_SPEED_LIMIT]: async () => downloadService.getSpeedLimit(),
    [IPC_DOWNLOAD.SET_SPEED_LIMIT]: async (_event, context) =>
      downloadService.setSpeedLimit(context.payload),

    // 设置并发数
    [IPC_DOWNLOAD.SET_CONCURRENCY]: async (event, context) => {
      return downloadService.setConcurrency(context.payload)
    },

    [IPC_DOWNLOAD.GET_CONCURRENCY_SETTINGS]: async () => {
      return downloadService.getConcurrencySettings()
    },

    [IPC_DOWNLOAD.SET_AUTOMATIC_CONCURRENCY]: async (event, context) => {
      return downloadService.setAutomaticConcurrency(context.payload)
    },

    // 获取文件替换设置
    [IPC_DOWNLOAD.GET_REPLACE_EXISTING]: async () => {
      return downloadService.getReplaceExistingSetting()
    },

    // 设置文件替换选项
    [IPC_DOWNLOAD.SET_REPLACE_EXISTING]: async (event, context) => {
      return downloadService.setReplaceExistingSetting(context.payload)
    },

    // 获取动态图片说明写入设置
    [IPC_DOWNLOAD.GET_WRITE_FEED_DESCRIPTION]: async () => {
      return downloadService.getWriteFeedDescriptionSetting()
    },

    // 设置动态图片说明写入选项
    [IPC_DOWNLOAD.SET_WRITE_FEED_DESCRIPTION]: async (event, context) => {
      return downloadService.setWriteFeedDescriptionSetting(context.payload)
    },

    [IPC_DOWNLOAD.GET_TIME_PREFERENCE]: async () => {
      return downloadService.getDownloadTimePreference()
    },

    [IPC_DOWNLOAD.SET_TIME_PREFERENCE]: async (event, context) => {
      return downloadService.setDownloadTimePreference(context.payload)
    },

    // 设置下载管理器打开状态
    [IPC_DOWNLOAD.SET_MANAGER_OPEN]: async (event, context) => {
      const isOpen = context?.payload?.isOpen || false
      downloadEventPusher.setDownloadManagerOpen(isOpen)
      return { success: true }
    },

    // 请求分页任务列表
    [IPC_DOWNLOAD.REQUEST_TASKS_PAGE]: async (event, context) => {
      const { page = 1, pageSize = 50, status = null, sort = null } = context?.payload || {}
      return await downloadEventPusher.requestTasksPage(page, pageSize, status, sort)
    },

    // 设置当前用户
    [IPC_DOWNLOAD.SET_CURRENT_USER]: async (event, context) => {
      const { uin } = context?.payload || {}
      await downloadService.setCurrentUser(uin)
      return { success: true }
    }
  }
}
