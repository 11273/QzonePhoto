import { app, dialog, shell } from 'electron'
import axios from 'axios'
import path from 'path'
import fs from 'fs'
import { pipeline } from 'node:stream/promises'
import { TransferRateLimiter } from '@main/utils/transfer-rate-limiter.mjs'
import { normalizeTransferRate } from '@shared/transfer-rate.mjs'
import { downloadHlsVideo, isHlsDownload, requestHlsResource } from '@main/utils/hls-download.mjs'
import { resolveVideoDownloadSource } from '@shared/video-download-source.mjs'
import logger from '@main/core/logger'
import { is } from '@electron-toolkit/utils'
import { Low } from 'lowdb'
import { JSONFile } from 'lowdb/node'
import { APP_NAME } from '@shared/const'
import { ServiceNames } from '@main/services/service-manager'
import { reportHealthEvent, telemetryBuckets } from '@main/services/app-telemetry'
import {
  getPhotoFileTime,
  normalizeDownloadTimePreference
} from '@main/utils/download-file-time.mjs'
import { writeTaskMediaMetadata } from '@main/utils/media-metadata-writer.mjs'
import {
  isExpectedMediaKind,
  readMediaFileSignature,
  replaceMediaFilenameExtension
} from '@main/utils/download-media-file.mjs'
import { isVideoPhoto, mergeEnrichedImagesInOriginalOrder } from '@main/utils/photo-order.mjs'
import { downloadFolderUin } from '@main/utils/download-directory.mjs'
import {
  buildImageDownloadCandidates,
  downloadBatchTaskStatus,
  filterAlbumMediaByDate,
  filterFeedsByDate,
  formatDownloadBatchDateRange,
  normalizeDownloadBatch,
  shouldFallbackDownload
} from '@shared/download-batch'
import {
  buildContactBackupFiles,
  CONTACT_BACKUP_SCOPE_CATEGORIES,
  CONTACT_BACKUP_SCOPE_LABELS,
  contactBackupTimestamp
} from '@shared/contact-backup'
import { DOWNLOAD_TASK_SORT, sortDownloadTasks } from '@shared/download-task-sort'
import { RollingDownloadThroughput } from '@shared/download-throughput.mjs'
import { registerLocalMedia } from '@main/utils/local-media-registry'
import {
  startFeedArchive,
  executeFeedArchive,
  feedArchiveDirectory,
  setFeedArchiveAuth
} from './feed-archive.mjs'
import {
  AdaptiveDownloadConcurrency,
  AUTO_DOWNLOAD_INITIAL,
  AUTO_DOWNLOAD_MAX,
  isTransientDownloadError,
  normalizeDownloadConcurrency
} from '@shared/download-concurrency.mjs'
// 直接定义必要的默认配置，避免使用外部常量系统
const DEFAULT_CONCURRENCY = 3
const DEFAULT_PAGE_SIZE = 50
const DEFAULT_REPLACE_EXISTING = false
const DEFAULT_WRITE_FEED_DESCRIPTION = true
const DEFAULT_DOWNLOAD_TIME_PREFERENCE = 'shoot'
const MAX_ACTIVE_TASKS_IN_MEMORY = 1000
const DEFAULT_DOWNLOAD_FOLDER = APP_NAME

// 任务状态常量
export const TASK_STATUS = {
  WAITING: 'waiting',
  DOWNLOADING: 'downloading',
  PAUSED: 'paused',
  COMPLETED: 'completed',
  ERROR: 'error',
  CANCELLED: 'cancelled'
}

// 任务优先级
const PRIORITY = {
  HIGH: 1,
  NORMAL: 2,
  LOW: 3
}

export class DownloadService {
  constructor() {
    // 核心配置
    this.concurrency = DEFAULT_CONCURRENCY
    this.downloadPath = path.join(app.getPath('pictures'), DEFAULT_DOWNLOAD_FOLDER)

    // 用户管理
    this.currentUin = null // 当前登录用户的UIN

    // 内存中的活跃任务管理
    this.activeTasks = new Map() // 只存储正在下载、等待、暂停的任务
    this.downloadingTasks = new Set() // 正在下载的任务ID
    this.cancelTokens = new Map() // 取消令牌
    this.downloadThroughput = new RollingDownloadThroughput()
    this.taskThroughputs = new Map()
    this.concurrencyPolicy = new AdaptiveDownloadConcurrency()
    this.transientRetries = new Map()
    this.queueWakeTimer = null

    // 更新触发器
    this.updateTrigger = null

    // 性能优化配置
    this.pageSize = DEFAULT_PAGE_SIZE // 分页大小
    this.maxActiveTasksInMemory = MAX_ACTIVE_TASKS_IN_MEMORY // 内存中最大活跃任务数

    // LowDB数据库相关
    this.db = null
    this.dbPath = null // 动态设置，基于用户ID
    this.dbInitialized = false // 添加初始化标志

    // 服务管理器引用
    this.serviceManager = null

    // 异步初始化（使用默认数据库），保留 promise 以串行化后续调用
    this._initPromise = this.initializeAsync()
  }

  // 获取用户专用的数据库路径
  getUserDbPath(uin = null) {
    const userId = uin || this.currentUin
    const filename = userId ? `download_${userId}.json` : 'download_default.json'
    return path.join(app.getPath('userData'), filename)
  }

  // 设置当前用户并切换数据库
  // 串行化所有调用：避免 IPC 并发触发时 steno 写同一个 .tmp 文件冲突导致 rename ENOENT
  async setCurrentUser(uin) {
    const prev = this._switchPromise || this._initPromise || Promise.resolve()
    let release
    this._switchPromise = new Promise((r) => {
      release = r
    })
    try {
      try {
        await prev
      } catch (e) {
        logger.warn('上一次切换/初始化未成功，继续:', e?.message || e)
      }
      // 如果用户ID没有变化，直接返回
      if (this.currentUin === uin) {
        return
      }

      // 保存当前数据库
      if (this.db && this.dbInitialized) {
        await this.saveDatabase()
      }

      // 取消所有正在进行的下载
      await this.cancelAll()

      // 清空内存数据
      this.clearMemoryData()

      // 更新用户ID和数据库路径
      this.currentUin = uin
      this.dbPath = this.getUserDbPath(uin)

      // 重新初始化数据库和数据
      this.dbInitialized = false
      await this.initializeDatabase()
      await this.initializeDownloadPath()
      this.loadSettings()
      this.loadActiveTasks()
      this.dbInitialized = true

      // 触发全量更新
      this.triggerUpdate([])
    } catch (error) {
      logger.error('切换用户失败:', error)
      throw error
    } finally {
      release()
    }
  }

  // 清空内存数据
  clearMemoryData() {
    this.feedArchiveHeaders = null
    this.activeTasks.clear()
    this.downloadingTasks.clear()
    this.cancelTokens.clear()
    this.downloadThroughput.reset()
    this.taskThroughputs.clear()
    this.resetConcurrencyPolicy()
  }

  // 获取当前用户ID
  getCurrentUser() {
    return this.currentUin
  }

  // 异步初始化方法
  async initializeAsync() {
    // 使用默认数据库路径初始化
    this.dbPath = this.getUserDbPath()

    await this.initializeDatabase()
    await this.initializeDownloadPath()
    this.loadSettings()
    this.loadActiveTasks()
    this.dbInitialized = true

    // 初始化完成后，触发一次更新推送
    this.triggerUpdate([])
  }

  // 初始化LowDB数据库
  async initializeDatabase() {
    try {
      // 确保数据库目录存在
      const dbDir = path.dirname(this.dbPath)
      await fs.promises.mkdir(dbDir, { recursive: true })

      // 初始化数据库
      const adapter = new JSONFile(this.dbPath)
      this.db = new Low(adapter, {
        tasks: [],
        batches: [],
        settings: {},
        version: '1.0.0',
        uin: this.currentUin // 记录数据库归属的用户ID
      })

      // 读取数据库
      await this.db.read()

      // 确保数据结构完整
      this.db.data ||= {
        tasks: [],
        batches: [],
        settings: {},
        version: '1.0.0',
        uin: this.currentUin
      }
      this.db.data.tasks ||= []
      this.db.data.batches ||= []
      this.db.data.settings ||= {}
      this.db.data.uin = this.currentUin // 更新用户ID
      this.db.data.tasks.forEach((task) => {
        delete task.request_headers
      })

      // 写入默认数据
      await this.db.write()

      if (is.dev) {
        // const dbFilename = path.basename(this.dbPath)
        // console.debug(`[DownloadService] LowDB数据库初始化完成: ${dbFilename}`)
      }
    } catch (error) {
      logger.error('初始化数据库失败:', error)
    }
  }

  // 设置主窗口引用
  // eslint-disable-next-line no-unused-vars
  setMainWindow(window) {
    // if (is.dev) console.debug('[DownloadService] 主窗口引用已设置')
  }

  // 设置更新触发器
  setUpdateTrigger(triggerFunction) {
    this.updateTrigger = triggerFunction
  }

  // 触发差量更新
  triggerUpdate(changedTaskIds = []) {
    if (typeof this.updateTrigger === 'function') {
      this.updateTrigger(changedTaskIds)
    }
  }

  async initializeDownloadPath() {
    try {
      const savedPath = this.getSetting('downloadPath')
      if (savedPath && savedPath !== this.downloadPath) {
        this.downloadPath = savedPath
      }
      await fs.promises.mkdir(this.downloadPath, { recursive: true })
    } catch (error) {
      logger.error('创建下载目录失败:', error)
    }
  }

  // 加载设置
  loadSettings() {
    this.getSpeedLimiter().setRate(0)
    try {
      this.getSpeedLimiter().setRate(this.getSetting('speedLimitBps') ?? 0)
    } catch {
      /* invalid legacy setting stays unlimited */
    }
    this.concurrency = DEFAULT_CONCURRENCY
    try {
      const savedConcurrency = this.getSetting('concurrency')
      if (savedConcurrency !== null) {
        this.concurrency = normalizeDownloadConcurrency(savedConcurrency)
      }
    } catch (error) {
      logger.error('加载设置失败:', error)
    }
  }

  // 从数据库加载活跃任务到内存
  loadActiveTasks() {
    try {
      const activeTasks = this.db.data.tasks.filter((task) =>
        ['waiting', 'downloading', 'paused'].includes(task.status)
      )

      activeTasks.forEach((task) => {
        if (task.type === 'contact-backup') {
          task.status = TASK_STATUS.ERROR
          task.speed = 0
          task.error = '上次备份被中断，请重新备份'
          task.backup_detail = task.error
          this.updateTaskInDB(task)
          return
        }
        // 重置下载中的任务状态
        if (task.status === TASK_STATUS.DOWNLOADING) {
          task.status = TASK_STATUS.WAITING
          task.speed = 0
          this.updateTaskInDB(task)
        }
        this.activeTasks.set(task.id, task)
      })

      // if (is.dev) console.debug(`[DownloadService] 加载了 ${activeTasks.length} 个活跃任务`)
    } catch (error) {
      logger.error('加载活跃任务失败:', error)
    }
  }

  // 获取/设置配置
  getSetting(key) {
    try {
      if (!this.db || !this.db.data) {
        return null
      }
      return this.db.data.settings?.[key] ?? null
    } catch (error) {
      logger.error(`获取设置 ${key} 失败:`, error)
      return null
    }
  }

  async setSetting(key, value) {
    try {
      if (!this.db || !this.db.data) {
        return
      }
      this.db.data.settings[key] = value
      await this.db.write()
    } catch (error) {
      logger.error(`设置 ${key} 失败:`, error)
    }
  }

  // 获取默认下载路径
  getDefaultPath() {
    return this.downloadPath
  }

  // 设置默认下载路径
  async setDefaultPath(newPath) {
    this.downloadPath = newPath
    await this.setSetting('downloadPath', newPath)
    return newPath
  }

  // 获取/设置并发数
  getConcurrency() {
    return this.concurrency
  }

  getSpeedLimiter() {
    return (this.speedLimiter ||= new TransferRateLimiter())
  }

  getSpeedLimit() {
    return this.getSpeedLimiter().rate
  }

  async setSpeedLimit(value) {
    const rate = normalizeTransferRate(value)
    if (!this.db?.data) throw new Error('下载设置尚未就绪，请稍后重试')
    const settings = (this.db.data.settings ||= {})
    const previous = settings.speedLimitBps
    settings.speedLimitBps = rate
    try {
      await this.db.write()
    } catch (error) {
      settings.speedLimitBps = previous
      throw error
    }
    this.getSpeedLimiter().setRate(rate)
    return rate
  }

  async setConcurrency(newConcurrency) {
    const validConcurrency = normalizeDownloadConcurrency(newConcurrency)
    this.concurrency = validConcurrency
    await this.setSetting('concurrencyMode', 'manual')
    await this.setSetting('concurrency', validConcurrency)
    // if (is.dev) console.debug(`[DownloadService] 并发数已设置为 ${validConcurrency}`)
    this.processQueue()
    return validConcurrency
  }

  isAutomaticConcurrency() {
    const mode = this.getSetting('concurrencyMode')
    if (mode === 'auto' || mode === 'manual') return mode === 'auto'
    // Existing explicit choices are manual; untouched installations get auto.
    return this.getSetting('concurrency') === null
  }

  getConcurrencySettings() {
    return { automatic: this.isAutomaticConcurrency(), concurrency: this.concurrency }
  }

  async setAutomaticConcurrency(enabled) {
    if (typeof enabled !== 'boolean') throw new TypeError('自动并发设置必须是布尔值')
    if (enabled && !this.isAutomaticConcurrency()) {
      const policy = this.getConcurrencyPolicy()
      policy.limit = AUTO_DOWNLOAD_INITIAL
      policy.successes = 0
      policy.epoch++
    }
    await this.setSetting('concurrencyMode', enabled ? 'auto' : 'manual')
    this.processQueue()
    return this.getConcurrencySettings()
  }

  getConcurrencyPolicy() {
    return (this.concurrencyPolicy ||= new AdaptiveDownloadConcurrency())
  }

  resetConcurrencyPolicy() {
    clearTimeout(this.queueWakeTimer)
    this.queueWakeTimer = null
    this.concurrencyPolicy = new AdaptiveDownloadConcurrency()
    this.transientRetries?.clear()
  }

  // 获取/设置文件替换选项
  getReplaceExistingSetting() {
    const setting = this.getSetting('replaceExisting')
    return setting !== null ? setting : DEFAULT_REPLACE_EXISTING
  }

  async setReplaceExistingSetting(replaceExisting) {
    const boolValue = Boolean(replaceExisting)
    await this.setSetting('replaceExisting', boolValue)
    // if (is.dev)
    //   console.debug(`[DownloadService] 文件替换设置已更新为 ${boolValue ? '替换' : '跳过'}`)
    return boolValue
  }

  getWriteFeedDescriptionSetting() {
    const setting = this.getSetting('writeFeedDescription')
    return setting !== null ? Boolean(setting) : DEFAULT_WRITE_FEED_DESCRIPTION
  }

  async setWriteFeedDescriptionSetting(enabled) {
    const boolValue = Boolean(enabled)
    await this.setSetting('writeFeedDescription', boolValue)
    return boolValue
  }

  getDownloadTimePreference() {
    return normalizeDownloadTimePreference(
      this.getSetting('downloadTimePreference') || DEFAULT_DOWNLOAD_TIME_PREFERENCE
    )
  }

  async setDownloadTimePreference(preference) {
    const normalized = normalizeDownloadTimePreference(preference)
    await this.setSetting('downloadTimePreference', normalized)
    return normalized
  }

  getConfiguredPhotoFileTime(photo) {
    return getPhotoFileTime(photo, this.getDownloadTimePreference())
  }

  // 生成任务ID
  generateTaskId() {
    return `task_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  }

  // 创建任务对象
  createTask(options) {
    const now = Date.now()
    const fileTime = options.fileTime ? new Date(options.fileTime) : null
    // 在任务创建时统一应用开关，避免媒体自带的动态信息绕过设置。
    const writeFeedDescription = this.getWriteFeedDescriptionSetting()
    const batch = normalizeDownloadBatch(options.batch || {})
    const candidates = Array.isArray(options.downloadCandidates)
      ? options.downloadCandidates.filter((candidate) => candidate?.url)
      : []
    const task = {
      id: this.generateTaskId(),
      name: options.filename || path.basename(options.url),
      type: options.type || 'image',
      url: options.url,
      filename: options.filename,
      directory: options.directory || this.downloadPath,
      status:
        options.initialStatus ||
        downloadBatchTaskStatus(batch, TASK_STATUS.WAITING, TASK_STATUS.PAUSED),
      progress: 0,
      downloaded: 0,
      total: options.total || 0,
      speed: 0,
      priority: options.priority || PRIORITY.NORMAL,
      create_time: now,
      update_time: now,
      complete_time: null,
      error: null,
      thumbnail_url: options.thumbnailUrl || (options.type === 'video' ? '' : options.url),
      album_id: options.albumId,
      album_name: options.albumName,
      source_key: options.sourceKey || '',
      referer: options.referer || '',
      file_time: fileTime && !Number.isNaN(fileTime.getTime()) ? fileTime.getTime() : null,
      metadata_description: writeFeedDescription ? options.metadataDescription || '' : '',
      media_metadata: writeFeedDescription ? options.mediaMetadata || null : null,
      batch_id: batch?.id || '',
      batch_label: batch?.label || '',
      batch_source_type: batch?.sourceType || '',
      batch_date_range: batch?.dateRange || null,
      batch_auto_start: batch?.autoStart !== false,
      download_candidates: candidates,
      download_candidate_index: 0,
      download_quality: candidates[0]?.quality || '',
      used_fallback: false,
      download_fallback_reason: ''
    }
    if (options.requestHeaders) {
      Object.defineProperty(task, 'request_headers', {
        value: options.requestHeaders,
        enumerable: false,
        configurable: true,
        writable: true
      })
    }
    return task
  }

  recordDownloadBatch(batch, stats = {}, taskCount = 0) {
    const normalized = normalizeDownloadBatch(batch || {})
    if (!normalized) return null

    this.db.data.batches ||= []
    let record = this.db.data.batches.find((item) => item.id === normalized.id)
    const now = Date.now()
    if (!record) {
      record = {
        id: normalized.id,
        label: normalized.label,
        source_type: normalized.sourceType,
        auto_start: normalized.autoStart,
        date_range: normalized.dateRange,
        date_label: formatDownloadBatchDateRange(normalized),
        scanned: 0,
        matched: 0,
        skipped: 0,
        missing_time: 0,
        task_count: 0,
        state: 'collecting',
        create_time: now,
        update_time: now
      }
      this.db.data.batches.push(record)
    }

    record.scanned += Number(stats.scanned) || 0
    record.matched += Number(stats.matched) || 0
    record.skipped += Number(stats.skipped) || 0
    record.missing_time += Number(stats.missingTime) || 0
    record.task_count += Number(taskCount) || 0
    record.update_time = now
    return record
  }

  getDownloadBatchSummary(record) {
    if (!record) return null
    const tasks = this.db.data.tasks.filter((task) => task.batch_id === record.id)
    const statuses = {
      waiting: 0,
      downloading: 0,
      paused: 0,
      completed: 0,
      error: 0,
      cancelled: 0
    }
    const savedQuality = { original: 0, standard: 0, preview: 0 }
    tasks.forEach((task) => {
      if (Object.hasOwn(statuses, task.status)) statuses[task.status] += 1
      if (task.status === 'completed' && Object.hasOwn(savedQuality, task.download_quality))
        savedQuality[task.download_quality]++
    })
    return { ...record, task_count: tasks.length, statuses, savedQuality }
  }

  getDownloadBatches(limit = 30) {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30))
    return [...(this.db.data.batches || [])]
      .sort((left, right) => Number(right.create_time || 0) - Number(left.create_time || 0))
      .slice(0, safeLimit)
      .map((record) => this.getDownloadBatchSummary(record))
  }

  async finishDownloadBatch({ batchId, cancelled = false } = {}) {
    const record = this.db.data.batches?.find((item) => item.id === batchId)
    if (!record) return null

    record.state = cancelled ? 'cancelled' : 'ready'
    record.update_time = Date.now()
    await this.db.write()
    this.triggerUpdate(
      this.db.data.tasks.filter((task) => task.batch_id === record.id).map((task) => task.id)
    )
    return this.getDownloadBatchSummary(record)
  }

  // 添加单个任务
  async addTask(options) {
    const task = this.createTask(options)

    // 保存到数据库
    this.db.data.tasks.push(task)
    await this.db.write()

    // 添加到内存活跃任务
    this.activeTasks.set(task.id, task)

    // 触发更新
    this.triggerUpdate([task.id])
    reportDownloadUsageTelemetry(this, [task], 'single_task')

    // 处理队列
    this.processQueue()

    return task.id
  }

  async startContactBackupTask({ scope = 'all' } = {}) {
    const normalizedScope = Object.hasOwn(CONTACT_BACKUP_SCOPE_LABELS, scope) ? scope : 'all'
    const now = new Date()
    const timestamp = contactBackupTimestamp(now)
    const scopeLabel = CONTACT_BACKUP_SCOPE_LABELS[normalizedScope]
    const category = CONTACT_BACKUP_SCOPE_CATEGORIES[normalizedScope]
    const directory = path.join(this.downloadPath, downloadFolderUin(this.currentUin), '联系人备份')
    const baseFolderName = `${timestamp}_${scopeLabel}`
    let folderName = baseFolderName
    let suffix = 2
    while (
      fs.existsSync(path.join(directory, folderName)) ||
      this.db.data.tasks.some(
        (item) =>
          item.type === 'contact-backup' && item.directory === directory && item.name === folderName
      )
    ) {
      folderName = `${baseFolderName}_${suffix}`
      suffix += 1
    }
    const task = this.createTask({
      url: '',
      filename: folderName,
      directory,
      total: 100,
      type: 'contact-backup',
      thumbnailUrl: ''
    })
    task.status = TASK_STATUS.DOWNLOADING
    task.backup_scope = normalizedScope
    task.backup_category = category
    task.backup_title = `${scopeLabel}备份`
    task.backup_detail = '正在整理数据'

    this.db.data.tasks.push(task)
    this.activeTasks.set(task.id, task)
    await this.db.write()
    this.triggerUpdate([task.id])
    return { taskId: task.id }
  }

  async startFeedArchive(input, headers) {
    return startFeedArchive(this, input, headers)
  }

  setFeedArchiveAuth(headers) {
    setFeedArchiveAuth(this, headers)
  }

  async openFeedArchive(taskId) {
    const task = this.getTaskFromDB(taskId)
    if (!task || task.type !== 'feed-archive') return { error: '归档任务不存在' }
    const index = path.join(feedArchiveDirectory(task), 'index.html')
    if (!(await fs.promises.stat(index).catch(() => null))?.isFile())
      return { error: '归档页面尚未生成，请稍后重试' }
    const error = await shell.openPath(index)
    return error ? { error: '系统无法打开归档页面' } : { success: true }
  }

  async updateContactBackupTask({ taskId, progress = 0, detail = '' } = {}) {
    const task = this.activeTasks.get(taskId) || this.getTaskFromDB(taskId)
    if (!task || task.type !== 'contact-backup') return { success: false }
    if ([TASK_STATUS.COMPLETED, TASK_STATUS.ERROR, TASK_STATUS.CANCELLED].includes(task.status)) {
      return { success: false }
    }

    task.status = TASK_STATUS.DOWNLOADING
    task.progress = Math.max(0, Math.min(99, Math.round(Number(progress) || 0)))
    task.downloaded = task.progress
    task.total = 100
    task.speed = 0
    task.backup_detail = String(detail || '正在整理数据').slice(0, 80)
    this.activeTasks.set(task.id, task)
    await this.updateTaskInDB(task)
    this.triggerUpdate([task.id])
    return { success: true }
  }

  async finishContactBackupTask({ taskId, snapshot = {} } = {}) {
    this.contactBackupWrites ||= new Map()
    if (this.contactBackupWrites.has(taskId)) return this.contactBackupWrites.get(taskId)
    const write = this.writeContactBackupTask({ taskId, snapshot })
    this.contactBackupWrites.set(taskId, write)
    try {
      return await write
    } finally {
      this.contactBackupWrites.delete(taskId)
    }
  }

  async writeContactBackupTask({ taskId, snapshot = {} } = {}) {
    const task = this.activeTasks.get(taskId) || this.getTaskFromDB(taskId)
    if (!task || task.type !== 'contact-backup' || task.status === TASK_STATUS.CANCELLED) {
      return { cancelled: true }
    }

    try {
      task.progress = 90
      task.backup_detail = '正在写入备份文件'
      await this.updateTaskInDB(task)
      this.triggerUpdate([task.id])

      const outputDirectory = path.join(task.directory, task.filename)
      await fs.promises.mkdir(outputDirectory, { recursive: true })
      const files = buildContactBackupFiles(
        { ...snapshot, scope: task.backup_scope },
        new Date(task.create_time)
      )
      const writes = await Promise.allSettled(
        Object.entries(files).map(async ([name, content]) => {
          const relativeParts = String(name).replace(/\\/g, '/').split('/').filter(Boolean)
          const targetPath = path.resolve(outputDirectory, ...relativeParts)
          const outputRoot = path.resolve(outputDirectory)
          if (targetPath !== outputRoot && !targetPath.startsWith(outputRoot + path.sep)) {
            throw new Error('invalid-contact-backup-path')
          }
          await fs.promises.mkdir(path.dirname(targetPath), { recursive: true })
          await fs.promises.writeFile(targetPath, content, 'utf8')
        })
      )

      if (task.status === TASK_STATUS.CANCELLED) return { cancelled: true }
      const failure = writes.find((write) => write.status === 'rejected')
      if (failure) throw failure.reason

      const fileNames = Object.keys(files)
      const warningCount = Array.isArray(snapshot.warnings) ? snapshot.warnings.length : 0
      const groupCount = Array.isArray(snapshot.groups) ? snapshot.groups.length : 0
      const recordCount =
        (Array.isArray(snapshot.friends) ? snapshot.friends.length : 0) +
        (Array.isArray(snapshot.groupMembers) ? snapshot.groupMembers.length : 0) +
        (Array.isArray(snapshot.care) ? snapshot.care.length : 0) +
        (Array.isArray(snapshot.careBy) ? snapshot.careBy.length : 0)
      task.status = TASK_STATUS.COMPLETED
      task.progress = 100
      task.speed = 0
      task.downloaded = fileNames.length
      task.total = fileNames.length
      task.backup_file_count = fileNames.length
      task.backup_detail = warningCount
        ? `${fileNames.length} 个文件 · ${recordCount} 条记录 · ${warningCount} 项未读取（已保留可用内容）`
        : `${fileNames.length} 个文件 · ${recordCount} 条记录`
      task.output_path = outputDirectory
      this.activeTasks.delete(task.id)
      await this.updateTaskInDB(task)
      await this.saveDatabase()
      this.triggerUpdate([task.id])
      return { directory: outputDirectory, fileNames, warningCount, groupCount, recordCount }
    } catch (error) {
      if (task.status === TASK_STATUS.CANCELLED) return { cancelled: true }
      logger.error('联系人备份写入失败:', error)
      await this.failContactBackupTask({ taskId, message: '联系人备份保存失败' })
      return { error: '联系人备份保存失败' }
    }
  }

  async failContactBackupTask({ taskId, message = '联系人备份失败' } = {}) {
    const task = this.activeTasks.get(taskId) || this.getTaskFromDB(taskId)
    if (!task || task.type !== 'contact-backup' || task.status === TASK_STATUS.CANCELLED)
      return { success: false }
    task.status = TASK_STATUS.ERROR
    task.speed = 0
    task.error = String(message || '联系人备份失败').slice(0, 120)
    task.backup_detail = task.error
    await this.updateTaskInDB(task)
    await this.saveDatabase()
    this.triggerUpdate([task.id])
    return { success: true }
  }

  // 批量添加相册任务 - 优化大批量操作
  async addAlbumTasks(albumData, headers) {
    const { album, photos, uin, friendUin } = albumData
    const downloadBatch = normalizeDownloadBatch(albumData.batch || {})
    const filtered = filterAlbumMediaByDate(photos, downloadBatch?.dateRange)

    // 提取用户信息
    const userInfo = {
      uin: uin || this.currentUin,
      p_skey: headers.p_skey || null,
      hostUin: friendUin || uin || this.currentUin
    }

    // 好友相册放在当前账号目录下：[uin]/好友相册/[friendUin]/[albumName]
    let albumDir
    if (albumData.groupId) {
      albumDir = path.join(
        this.downloadPath,
        downloadFolderUin(userInfo.uin),
        '群相册',
        downloadFolderUin(albumData.groupId),
        this.sanitizeFilename(album.name || '未命名相册')
      )
    } else if (friendUin) {
      albumDir = path.join(
        this.downloadPath,
        downloadFolderUin(userInfo.uin),
        '好友相册',
        downloadFolderUin(friendUin),
        this.sanitizeFilename(album.name || '未命名相册')
      )
    } else {
      albumDir = path.join(
        this.downloadPath,
        downloadFolderUin(userInfo.uin),
        this.sanitizeFilename(album.name || '未命名相册')
      )
    }

    const metadataAlbum = {
      ...album,
      ...(albumData.groupId ? { sourceKey: 'group-album' } : {}),
      feedMetadata:
        !albumData.groupId && this.getWriteFeedDescriptionSetting()
          ? {
              description: '',
              authorName: album.ownerName || album.owner?.nick || album.creatorName || '',
              authorUin: userInfo.hostUin || '',
              publishedAt: 0,
              albumName: album.name || '未命名相册',
              sourceUrl: userInfo.hostUin
                ? `https://user.qzone.qq.com/${String(userInfo.hostUin).replace(/^o/, '')}`
                : ''
            }
          : null
    }

    const taskIds = []
    const batchSize = 1000 // 分批处理，避免内存占用过大

    // 分批处理照片
    for (let i = 0; i < filtered.items.length; i += batchSize) {
      const photoBatch = filtered.items.slice(i, i + batchSize)
      const batchIds = await this.processBatch(
        photoBatch,
        albumDir,
        metadataAlbum,
        userInfo,
        headers,
        downloadBatch
      )
      taskIds.push(...batchIds)

      // 触发批量更新
      this.triggerUpdate(batchIds)

      // 给UI一些时间响应
      if (i + batchSize < filtered.items.length) {
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
    }

    const batchRecord = this.recordDownloadBatch(downloadBatch, filtered, taskIds.length)

    // 保存数据库
    await this.db.write()
    reportDownloadUsageTelemetry(
      this,
      taskIds.map((id) => this.activeTasks.get(id)).filter(Boolean),
      'album_task'
    )

    // 处理队列
    if (!downloadBatch || downloadBatch.autoStart) this.processQueue()

    return downloadBatch ? { taskIds, batch: this.getDownloadBatchSummary(batchRecord) } : taskIds
  }

  // 按动态/说说聚合下载 —— 每条动态独立子目录，文件名带时间前缀
  // feeds: [{ skey, time, desc, albumId, albumName, photos: [...] }, ...]
  async addFeedsTasks(
    { feeds = [], uin, friendUin = null, batch: batchOptions = null },
    headers = {}
  ) {
    const downloadBatch = normalizeDownloadBatch(batchOptions || {})
    const filtered = filterFeedsByDate(feeds, downloadBatch?.dateRange)
    const userInfo = {
      uin: uin || this.currentUin,
      p_skey: headers.p_skey || null,
      hostUin: friendUin || uin || this.currentUin
    }

    // 顶层根目录：[uin]/说说 (好友空间下挂在 好友相册 子树)
    const rootDir = friendUin
      ? path.join(
          this.downloadPath,
          downloadFolderUin(userInfo.uin),
          '好友相册',
          downloadFolderUin(friendUin),
          '说说'
        )
      : path.join(this.downloadPath, downloadFolderUin(userInfo.uin), '说说')

    const allTaskIds = []
    const batchSize = 500

    for (const feed of filtered.items) {
      if (!feed?.photos?.length) continue

      // 子目录名：{YYYYMMDD-HHmm}_{desc 摘要 or skey 短码}
      const ts = parseInt(feed.time, 10)
      const d = ts ? new Date(ts * 1000) : new Date()
      const pad = (n) => String(n).padStart(2, '0')
      const dateTag = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
      const descSnippet = (feed.desc || '')
        .replace(/[\r\n\t]+/g, ' ')
        .replace(/<[^>]+>/g, '')
        .slice(0, 20)
        .trim()
      const skeyShort = (feed.skey || '').slice(-8)
      const dirName = descSnippet
        ? `${dateTag}_${descSnippet}`
        : `${dateTag}_${skeyShort || 'feed'}`

      const feedDir = path.join(rootDir, this.sanitizeFilename(dirName))

      // 复用 processBatch：用虚拟相册装载（albumId = skey）以便和真正相册任务区分
      const authorUin = String(feed.authorUin || '').replace(/^o/, '')
      const virtualAlbum = {
        id: feed.skey || feed.albumId || dirName,
        photoAlbumId: feed.albumId || '',
        name: feed.albumName || '说说',
        sourceKey: feed.sourceKey || '',
        referer: feed.referer || '',
        feedDescription: this.getWriteFeedDescriptionSetting() ? feed.desc || '' : '',
        feedMetadata: this.getWriteFeedDescriptionSetting()
          ? {
              description: feed.desc || '',
              authorName: feed.authorName || '',
              authorUin,
              publishedAt: feed.time || 0,
              albumName: feed.albumName || '说说',
              sourceUrl: authorUin ? `https://user.qzone.qq.com/${authorUin}` : feed.referer || ''
            }
          : null
      }

      // 大动态分批
      for (let i = 0; i < feed.photos.length; i += batchSize) {
        const photoBatch = feed.photos.slice(i, i + batchSize)
        const batchIds = await this.processBatch(
          photoBatch,
          feedDir,
          virtualAlbum,
          userInfo,
          headers,
          downloadBatch
        )
        allTaskIds.push(...batchIds)
        this.triggerUpdate(batchIds)
        if (i + batchSize < feed.photos.length) {
          await new Promise((resolve) => setTimeout(resolve, 5))
        }
      }
    }

    const batchRecord = this.recordDownloadBatch(downloadBatch, filtered, allTaskIds.length)

    await this.db.write()
    reportDownloadUsageTelemetry(
      this,
      allTaskIds.map((id) => this.activeTasks.get(id)).filter(Boolean),
      'feed_task'
    )
    if (!downloadBatch || downloadBatch.autoStart) this.processQueue()

    return downloadBatch
      ? { taskIds: allTaskIds, batch: this.getDownloadBatchSummary(batchRecord) }
      : allTaskIds
  }

  // 处理单批次任务
  async processBatch(photos, albumDir, album, userInfo = null, headers = null, batch = null) {
    const tasks = []
    const taskIds = []
    const requestHeaders = this.buildQzoneImageRequestHeaders(album, userInfo, headers)

    const images = photos.filter((photo) => !isVideoPhoto(photo))
    let enrichedImages = images

    // 好友相册：通过 floatview API 获取 raw 原图 URL
    if (
      userInfo?.hostUin &&
      userInfo.hostUin !== userInfo.uin &&
      album?.id &&
      images.some((photo) => !photo.raw) &&
      images.length > 0
    ) {
      enrichedImages = await this.enrichPhotosWithRaw(images, album, userInfo, headers)
    }

    const orderedPhotos = mergeEnrichedImagesInOriginalOrder(photos, enrichedImages)

    for (const photo of orderedPhotos) {
      if (!isVideoPhoto(photo)) {
        const filename = this.generatePhotoFilename(photo)
        const downloadCandidates = buildImageDownloadCandidates(photo)
        const task = this.createTask({
          url: downloadCandidates[0]?.url || '',
          filename,
          directory: albumDir,
          total: photo.size || 0,
          type: 'image',
          thumbnailUrl: photo.pre || photo.url,
          albumId: album.id || album.name,
          albumName: album.name,
          sourceKey: photo.sourceKey || album.sourceKey || '',
          referer: album.referer || '',
          requestHeaders,
          fileTime: this.getConfiguredPhotoFileTime(photo),
          metadataDescription: photo.metadataDescription || album.feedDescription || '',
          mediaMetadata: photo.mediaMetadata || album.feedMetadata || null,
          priority: PRIORITY.NORMAL,
          batch,
          downloadCandidates
        })
        tasks.push(task)
        taskIds.push(task.id)
        continue
      }

      const video = photo
      const directVideoUrl = resolveVideoDownloadSource(video)
      try {
        if (!userInfo?.uin || !userInfo?.p_skey) {
          const filename = this.generatePhotoFilename(video)
          const task = this.createTask({
            url: directVideoUrl,
            filename,
            directory: albumDir,
            total: video.size || 0,
            type: 'video',
            thumbnailUrl: video.pre || video.url,
            albumId: album.id || album.name,
            albumName: album.name,
            sourceKey: video.sourceKey || album.sourceKey || '',
            referer: album.referer || '',
            requestHeaders,
            fileTime: this.getConfiguredPhotoFileTime(video),
            metadataDescription: video.metadataDescription || album.feedDescription || '',
            mediaMetadata: video.mediaMetadata || album.feedMetadata || null,
            priority: PRIORITY.NORMAL,
            batch
          })
          tasks.push(task)
          taskIds.push(task.id)
        } else {
          // 群相册和视频库有独立的视频地址，不能用它们的 ID 查询个人相册详情。
          const videoInfo =
            (video.sourceKey === 'video' || album.sourceKey === 'group-album') && directVideoUrl
              ? { ...video, video_download_url: directVideoUrl }
              : await this.getVideoDetailInfo(video, userInfo, album, headers)
          if (videoInfo) {
            const filename = this.generatePhotoFilename(videoInfo)
            const task = this.createTask({
              url: resolveVideoDownloadSource(videoInfo) || directVideoUrl,
              filename,
              directory: albumDir,
              total: videoInfo.video_size || videoInfo.size || 0,
              type: 'video',
              thumbnailUrl: videoInfo.cover_url || videoInfo.pre || videoInfo.url,
              albumId: album.id || album.name,
              albumName: album.name,
              sourceKey: video.sourceKey || album.sourceKey || '',
              referer: album.referer || '',
              requestHeaders,
              fileTime:
                this.getConfiguredPhotoFileTime(videoInfo) ||
                this.getConfiguredPhotoFileTime(video),
              metadataDescription: video.metadataDescription || album.feedDescription || '',
              mediaMetadata: video.mediaMetadata || album.feedMetadata || null,
              priority: PRIORITY.NORMAL,
              batch
            })
            tasks.push(task)
            taskIds.push(task.id)
          } else {
            if (!directVideoUrl) console.warn('未获取到视频播放地址')
            const filename = this.generatePhotoFilename(video)
            const task = this.createTask({
              url: directVideoUrl,
              filename,
              directory: albumDir,
              total: video.size || 0,
              type: 'video',
              thumbnailUrl: video.pre || video.url,
              albumId: album.id || album.name,
              albumName: album.name,
              sourceKey: video.sourceKey || album.sourceKey || '',
              referer: album.referer || '',
              requestHeaders,
              fileTime: this.getConfiguredPhotoFileTime(video),
              metadataDescription: video.metadataDescription || album.feedDescription || '',
              mediaMetadata: video.mediaMetadata || album.feedMetadata || null,
              priority: PRIORITY.NORMAL,
              batch
            })
            tasks.push(task)
            taskIds.push(task.id)
          }
        }
      } catch (error) {
        console.error(`处理视频 ${video.name} 失败:`, error)
        const filename = this.generatePhotoFilename(video)
        const task = this.createTask({
          url: directVideoUrl,
          filename,
          directory: albumDir,
          total: video.size || 0,
          type: 'video',
          thumbnailUrl: video.pre || video.url,
          albumId: album.id || album.name,
          albumName: album.name,
          sourceKey: video.sourceKey || album.sourceKey || '',
          referer: album.referer || '',
          requestHeaders,
          fileTime: this.getConfiguredPhotoFileTime(video),
          metadataDescription: video.metadataDescription || album.feedDescription || '',
          mediaMetadata: video.mediaMetadata || album.feedMetadata || null,
          priority: PRIORITY.NORMAL,
          batch
        })
        tasks.push(task)
        taskIds.push(task.id)
      }
    }

    // 批量添加到数据库
    this.db.data.tasks.push(...tasks)

    // 添加到内存（检查内存限制）
    for (const task of tasks) {
      if (this.activeTasks.size < this.maxActiveTasksInMemory) {
        this.activeTasks.set(task.id, task)
      }
    }

    return taskIds
  }

  // 获取任务列表（分页）- 数据库分页优化版本
  getTasks(
    page = 1,
    pageSize = this.pageSize,
    status = null,
    sort = DOWNLOAD_TASK_SORT.STATUS_PRIORITY
  ) {
    try {
      const offset = (page - 1) * pageSize

      // Live progress is newer than the periodically persisted task snapshot.
      let tasks = this.db.data.tasks.map((task) => this.activeTasks.get(task.id) || task)

      // 状态筛选
      if (status && status !== 'all') {
        tasks = tasks.filter((task) => task.status === status)
      }

      tasks = sortDownloadTasks(tasks, sort)

      const totalCount = tasks.length
      const paginatedTasks = tasks.slice(offset, offset + pageSize)
      paginatedTasks.forEach((task) => this.refreshTaskSpeed(task))

      // 调试信息：显示分页任务的状态分布
      if (is.dev && paginatedTasks.length > 0) {
        const statusCounts = {}
        paginatedTasks.forEach((task) => {
          statusCounts[task.status] = (statusCounts[task.status] || 0) + 1
        })
        // console.debug(`[DownloadService] 第${page}页任务状态分布:`, statusCounts)

        // 显示前几个任务的排序信息
        // const topTasks = paginatedTasks.slice(0, 5).map((task) => ({
        //   name: task.name.substring(0, 20) + '...',
        //   status: task.status,
        //   create_time: new Date(task.create_time).toLocaleTimeString()
        // }))
        // console.debug(`[DownloadService] 前5个任务排序:`, topTasks)
      }

      return {
        tasks: paginatedTasks,
        pagination: {
          page,
          pageSize,
          total: totalCount,
          totalPages: Math.ceil(totalCount / pageSize)
        }
      }
    } catch (error) {
      logger.error('获取任务列表失败:', error)
      return {
        tasks: [],
        pagination: { page: 1, pageSize, total: 0, totalPages: 0 }
      }
    }
  }

  // Resolve from the current account's task record, never a renderer-supplied path.
  async getTaskPreview(taskId) {
    const task = this.getTaskFromDB(taskId)
    if (!task || task.status !== TASK_STATUS.COMPLETED || !['image', 'video'].includes(task.type)) {
      return null
    }
    if (!task.directory || !task.filename || path.basename(task.filename) !== task.filename) {
      return null
    }
    const filePath = path.join(task.directory, task.filename)
    const media = await readMediaFileSignature(filePath).catch(() => null)
    if (!isExpectedMediaKind(task.type, media)) return null
    const token = registerLocalMedia(filePath)
    return token ? { src: `qzone-local://local/${token}` } : null
  }

  // 获取活跃任务（用于推送）
  getActiveTasks() {
    return Array.from(this.activeTasks.values(), (task) => {
      this.refreshTaskSpeed(task)
      return task
    })
  }

  refreshTaskSpeed(task) {
    if (task.status === TASK_STATUS.DOWNLOADING && this.taskThroughputs?.has(task.id)) {
      task.speed = this.taskThroughputs.get(task.id).getBytesPerSecond()
    }
  }

  // 获取任务统计信息
  getTaskStats() {
    try {
      const tasks = this.db.data.tasks
      const stats = {
        total: tasks.length,
        waiting: 0,
        downloading: 0,
        completed: 0,
        error: 0,
        paused: 0,
        cancelled: 0,
        active: 0,
        currentSpeed: this.downloadThroughput.getBytesPerSecond()
      }

      tasks.forEach((task) => {
        switch (task.status) {
          case TASK_STATUS.WAITING:
            stats.waiting++
            break
          case TASK_STATUS.DOWNLOADING:
            stats.downloading++
            break
          case TASK_STATUS.COMPLETED:
            stats.completed++
            break
          case TASK_STATUS.ERROR:
            stats.error++
            break
          case TASK_STATUS.PAUSED:
            stats.paused++
            break
          case TASK_STATUS.CANCELLED:
            stats.cancelled++
            break
        }
      })

      stats.active = stats.waiting + stats.downloading + stats.paused
      if (stats.waiting + stats.downloading === 0) {
        this.downloadThroughput.reset()
        stats.currentSpeed = 0
      }

      return stats
    } catch (error) {
      logger.error('获取任务统计失败:', error)
      return {
        total: 0,
        waiting: 0,
        downloading: 0,
        completed: 0,
        error: 0,
        paused: 0,
        cancelled: 0,
        active: 0,
        currentSpeed: 0
      }
    }
  }

  // 更新数据库中的任务
  async updateTaskInDB(task) {
    try {
      task.update_time = Date.now()
      if (task.status === TASK_STATUS.COMPLETED && !task.complete_time) {
        task.complete_time = task.update_time
      }

      // 找到并更新数据库中的任务
      const index = this.db.data.tasks.findIndex((t) => t.id === task.id)
      if (index !== -1) {
        this.db.data.tasks[index] = { ...task }
      }

      // 批量写入优化：避免频繁写入
      if (!this._writeTimeout) {
        this._writeTimeout = setTimeout(async () => {
          await this.db.write()
          this._writeTimeout = null
        }, 500)
      }
    } catch (error) {
      logger.error(`更新任务 ${task.id} 失败:`, error)
    }
  }

  // 立即保存数据库
  async saveDatabase() {
    try {
      await this.db.write()
    } catch (error) {
      logger.error('保存数据库失败:', error)
    }
  }

  // 处理下载队列 - 优化版本
  async processQueue() {
    const policy = this.getConcurrencyPolicy()
    const automatic = this.isAutomaticConcurrency()
    const maximum = automatic ? AUTO_DOWNLOAD_MAX : this.concurrency
    const availableSlots = maximum - this.downloadingTasks.size
    if (availableSlots <= 0) return
    const delay = policy.blockedUntil - Date.now()
    if (delay > 0) {
      if (!this.queueWakeTimer) {
        this.queueWakeTimer = setTimeout(() => {
          this.queueWakeTimer = null
          this.processQueue()
        }, delay)
      }
      return
    }

    // 从内存中获取等待中的任务
    const waitingTasks = Array.from(this.activeTasks.values())
      .filter(
        (task) =>
          task.status === TASK_STATUS.WAITING &&
          task.type !== 'contact-backup' &&
          !this.downloadingTasks.has(task.id)
      )
      .sort((a, b) => {
        // 按优先级和创建时间排序
        if (a.priority !== b.priority) return a.priority - b.priority
        return a.create_time - b.create_time
      })

    // 如果内存中的等待任务不够，从数据库加载更多
    if (
      (waitingTasks.length < availableSlots ||
        (automatic && !waitingTasks.some((task) => task.type === 'image'))) &&
      this.activeTasks.size < this.maxActiveTasksInMemory
    ) {
      try {
        const preferImages =
          automatic &&
          waitingTasks.some((task) => task.type === 'video') &&
          !waitingTasks.some((task) => task.type === 'image')
        const additionalTasks = this.db.data.tasks
          .filter(
            (task) =>
              task.status === TASK_STATUS.WAITING &&
              task.type !== 'contact-backup' &&
              !this.activeTasks.has(task.id)
          )
          .sort((a, b) => {
            // Only prefetch eligible image slots when memory is video-heavy.
            if (preferImages && (a.type === 'image') !== (b.type === 'image')) {
              return a.type === 'image' ? -1 : 1
            }
            if (a.priority !== b.priority) return a.priority - b.priority
            return a.create_time - b.create_time
          })
          .slice(0, Math.min(availableSlots, this.maxActiveTasksInMemory - this.activeTasks.size))

        // 添加到内存
        additionalTasks.forEach((task) => {
          this.activeTasks.set(task.id, task)
          waitingTasks.push(task)
        })
      } catch (error) {
        logger.error('从数据库加载等待任务失败:', error)
      }
    }

    // 执行下载
    const hasImages = waitingTasks.some((task) => task.type === 'image')
    let videos = [...this.downloadingTasks].filter(
      (id) => this.activeTasks.get(id)?.type === 'video'
    ).length
    for (const task of waitingTasks) {
      const limit = automatic
        ? Math.min(
            AUTO_DOWNLOAD_MAX,
            Math.max(
              policy.limit,
              hasImages && videos > 0 && policy.limit >= AUTO_DOWNLOAD_INITIAL
                ? videos + AUTO_DOWNLOAD_INITIAL
                : 0
            )
          )
        : this.concurrency
      if (this.downloadingTasks.size >= limit) break
      if (automatic && task.type === 'video' && videos >= Math.min(policy.limit, 3)) continue
      this.executeDownload(task)
      if (task.type === 'video') videos++
    }
    if (this.downloadingTasks.size === 0 && waitingTasks.length === 0) {
      this.resetConcurrencyPolicy()
    }
  }

  // 执行下载 - 优化版本
  async executeDownload(task) {
    if (task.type === 'feed-archive') return executeFeedArchive(this, task)
    this.transientRetries ||= new Map()
    this.downloadingTasks.add(task.id)
    task.status = TASK_STATUS.DOWNLOADING
    task.speed = 0
    this.taskThroughputs.set(task.id, new RollingDownloadThroughput())
    // Install cancellation before the first await, including directory/file checks.
    const cancelToken = axios.CancelToken.source()
    this.cancelTokens.set(task.id, cancelToken)

    // 更新数据库和触发推送
    await this.updateTaskInDB(task)
    this.triggerUpdate([task.id])

    try {
      await fs.promises.mkdir(task.directory, { recursive: true })
      cancelToken.token.throwIfRequested()
      if (task.type === 'video' && !task.url) {
        throw new Error('QQ 空间未返回可用的视频地址，请刷新来源页面后重试')
      }
      let filePath = path.join(task.directory, task.filename)

      // 检查文件是否已存在
      const fileExists = await fs.promises
        .access(filePath)
        .then(() => true)
        .catch(() => false)
      if (fileExists) {
        cancelToken.token.throwIfRequested()
        const replaceExisting = this.getReplaceExistingSetting()
        if (!replaceExisting) {
          const existingMedia = await readMediaFileSignature(filePath).catch(() => null)
          if (!isExpectedMediaKind(task.type, existingMedia)) {
            const fileSize = await fs.promises
              .stat(filePath)
              .then((stat) => stat.size)
              .catch(() => 0)
            if (fileSize === 0) {
              await fs.promises.unlink(filePath).catch(() => {})
            } else {
              throw new Error('同名文件已存在，但内容不是有效的图片或视频，请移走后重试')
            }
          } else {
            filePath = await this.correctDownloadedMediaExtension(task, filePath, existingMedia)
            const existingSize = await fs.promises.stat(filePath).then((stat) => stat.size)
            // 设置为不替换，跳过下载
            task.status = TASK_STATUS.COMPLETED
            task.progress = 100
            task.speed = 0
            task.total = existingSize
            task.downloaded = existingSize

            await this.applyTaskMediaMetadata(filePath, task)
            await this.applyTaskFileTime(filePath, task)

            // 完成的任务从内存中移除
            this.activeTasks.delete(task.id)
            this.transientRetries.delete(task.id)
            await this.updateTaskInDB(task)
            this.triggerUpdate([task.id])
            return
          }
        } else {
          // 设置为替换，删除现有文件
          await fs.promises.unlink(filePath).catch(() => {})
        }
      }

      const responseMeta = await this.downloadTaskWithFallback(task, filePath, cancelToken)

      if (task.status === TASK_STATUS.DOWNLOADING) {
        filePath = await this.correctDownloadedMediaExtension(task, filePath, responseMeta.media)
        const downloadedSize = await fs.promises.stat(filePath).then((stat) => stat.size)
        task.total = downloadedSize
        task.downloaded = downloadedSize
        await this.applyTaskMediaMetadata(filePath, task)
        await this.applyTaskFileTime(filePath, task)
        cancelToken.token.throwIfRequested()
        task.status = TASK_STATUS.COMPLETED
        task.progress = 100
        task.speed = 0

        // 完成的任务从内存中移除（节省内存）
        this.activeTasks.delete(task.id)
        this.transientRetries.delete(task.id)
      }
    } catch (error) {
      if (
        cancelToken.token.reason &&
        [TASK_STATUS.PAUSED, TASK_STATUS.WAITING].includes(task.status)
      ) {
        // The cancelled stream must not turn a user-initiated pause into "cancelled".
      } else if (axios.isCancel(error)) {
        task.status = TASK_STATUS.CANCELLED
      } else if (
        task.type === 'image' &&
        isTransientDownloadError(error) &&
        (this.transientRetries.get(task.id) || 0) < 2
      ) {
        this.transientRetries.set(task.id, (this.transientRetries.get(task.id) || 0) + 1)
        task.status = TASK_STATUS.WAITING
        task.error = null
        task.downloaded = 0
        task.progress = 0
      } else {
        task.status = TASK_STATUS.ERROR
        task.error = error.message
      }
      task.speed = 0
      if ([TASK_STATUS.ERROR, TASK_STATUS.CANCELLED].includes(task.status)) {
        this.transientRetries.delete(task.id)
      }
    } finally {
      this.downloadingTasks.delete(task.id)
      this.cancelTokens.delete(task.id)
      this.taskThroughputs.delete(task.id)

      // 更新数据库
      await this.updateTaskInDB(task)
      this.triggerUpdate([task.id])

      // 继续处理队列
      // Refill each free slot on the next event-loop turn, not in delayed batches.
      setImmediate(() => this.processQueue())
    }
  }

  shouldTryDownloadFallback(error, task, candidateIndex, candidates) {
    const status = Number(error?.response?.status || 0)
    return shouldFallbackDownload({
      type: task.type,
      candidateIndex,
      candidateCount: candidates.length,
      httpStatus: status,
      networkError:
        (isTransientDownloadError(error) && !error?.response) ||
        Boolean(error?.request && !error?.response) ||
        error?.code === 'INVALID_MEDIA_CONTENT',
      cancelled: axios.isCancel(error)
    })
  }

  async downloadTaskWithFallback(task, filePath, cancelToken) {
    const candidates =
      Array.isArray(task.download_candidates) && task.download_candidates.length
        ? task.download_candidates
        : [{ url: task.url, quality: task.download_quality || '' }]
    const startIndex = Math.max(0, Number(task.download_candidate_index) || 0)

    for (let index = startIndex; index < candidates.length; index += 1) {
      const candidate = candidates[index]
      task.url = candidate.url
      task.download_candidate_index = index
      task.download_quality = candidate.quality || ''
      task.downloaded = 0
      task.progress = 0
      task.speed = 0
      this.taskThroughputs.get(task.id)?.reset()

      try {
        const policy = this.getConcurrencyPolicy()
        const epoch = policy.epoch
        const startedAt = Date.now()
        const responseMeta = await this.downloadFile(task, filePath, cancelToken)
        const media = await readMediaFileSignature(filePath, responseMeta.contentType)
        if (!isExpectedMediaKind(task.type, media)) {
          await fs.promises.unlink(filePath).catch(() => {})
          const error = new Error(
            task.type === 'video'
              ? '视频地址返回的内容不是有效视频'
              : '图片地址返回的内容不是有效图片'
          )
          error.code = 'INVALID_MEDIA_CONTENT'
          throw error
        }
        task.used_fallback = index > 0
        if (index > 0 && !task.download_fallback_reason) {
          task.download_fallback_reason = '原图不可用，已自动使用可下载版本'
        }
        policy.observeSuccess({
          type: task.type,
          bytes: task.downloaded,
          elapsedMs: Math.max(0, Date.now() - startedAt - (responseMeta.rateLimitWaitMs || 0)),
          epoch
        })
        return { ...responseMeta, media }
      } catch (error) {
        if (!this.shouldTryDownloadFallback(error, task, index, candidates)) throw error

        const status = Number(error?.response?.status || 0)
        task.used_fallback = true
        const sourceLabel = candidate.quality === 'original' ? '原图' : '当前图片地址'
        task.download_fallback_reason = status
          ? `${sourceLabel}不可用（HTTP ${status}），已自动切换`
          : `${sourceLabel}连接失败，已自动切换`
        if (isTransientDownloadError(error)) task.download_candidate_index = index + 1
        await this.updateTaskInDB(task)
        this.triggerUpdate([task.id])
        // A fallback must observe the same backoff as the rest of the queue.
        if (isTransientDownloadError(error)) throw error
      }
    }
  }

  buildQzoneImageRequestHeaders(album = {}, userInfo = {}, headers = {}) {
    const rawUin = String(userInfo?.uin || this.currentUin || '').replace(/^o/, '')
    const p_skey = headers?.p_skey || userInfo?.p_skey || ''
    const referer =
      album?.referer ||
      (album?.sourceKey === 'fav' && rawUin
        ? `https://user.qzone.qq.com/${rawUin}/myhome/favorite`
        : rawUin
          ? `https://user.qzone.qq.com/${rawUin}`
          : 'https://user.qzone.qq.com/')
    const requestHeaders = {
      Referer: referer,
      Origin: 'https://user.qzone.qq.com'
    }
    if (userInfo?.uin && p_skey) {
      requestHeaders.Cookie = [
        `uin=${userInfo.uin}`,
        `p_uin=${userInfo.uin}`,
        `skey=${p_skey}`,
        `p_skey=${p_skey}`
      ].join('; ')
    }
    return requestHeaders
  }

  buildDownloadRequestHeaders(task, downloadUrl = task.url) {
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      ...(task.request_headers || {})
    }

    // QQ 图片凭据不能随接口返回的任意下载地址一起发送。
    try {
      const url = new URL(downloadUrl)
      const isQzoneMedia =
        ['http:', 'https:'].includes(url.protocol) &&
        ['qq.com', 'qpic.cn'].some(
          (domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`)
        )
      if (!isQzoneMedia) {
        for (const name of Object.keys(headers)) {
          if (name.toLowerCase() === 'cookie') delete headers[name]
        }
      } else {
        const qq_photo_key = this.serviceManager?.get(ServiceNames.PHOTO)?.qq_photo_key
        if (qq_photo_key) {
          headers['Cookie'] = headers['Cookie']
            ? `${headers['Cookie']}; qq_photo_key=${qq_photo_key}`
            : `qq_photo_key=${qq_photo_key}`
        }
      }
    } catch {
      // ignore: 服务未就绪或缺少 key 时不附加 cookie
    }
    return headers
  }

  // 下载文件 - 保持直链流式下载，HLS 分段复用同一限速与取消逻辑。
  async downloadFile(task, filePath, cancelToken) {
    const policy = this.getConcurrencyPolicy()
    let response = null
    let writer = null
    let transfer = null
    let lastProgressUpdate = Date.now()
    const abort = (reason) => {
      // A small response may already be fully buffered, so cancelling Axios
      // alone cannot interrupt the remaining rate-limit wait or file write.
      transfer?.destroy(reason)
      response?.data?.destroy()
      writer?.destroy()
    }
    cancelToken.token?.subscribe(abort)
    const onData = (chunk) => {
      task.downloaded += chunk.length
      const now = Date.now()
      this.downloadThroughput.record(chunk.length, now)
      this.taskThroughputs.get(task.id)?.record(chunk.length, now)
      this.refreshTaskSpeed(task)

      if (now - lastProgressUpdate >= 100) {
        task.progress =
          task.total > 0 ? Math.min(99, Math.floor((task.downloaded / task.total) * 100)) : 0
        lastProgressUpdate = now
        this.triggerUpdate([task.id])
      }
    }

    try {
      const request = () =>
        axios({
          method: 'get',
          url: task.url,
          responseType: 'stream',
          cancelToken: cancelToken.token,
          // Axios' socket/response timeout, not a total-duration cap for large videos.
          ...(task.type === 'image' && { timeout: this.imageRequestTimeout || 30000 }),
          headers: this.buildDownloadRequestHeaders(task)
        })
      response = isHlsDownload(task.url)
        ? await requestHlsResource(request, cancelToken.token)
        : await request()

      const contentType = String(response.headers['content-type'] || '')
      if (task.type === 'video' && isHlsDownload(task.url, contentType)) {
        task.total = 0 // Playlist bytes are not the video size.
        return await downloadHlsVideo({
          url: task.url,
          filePath,
          response,
          fetchResource: (url, range, signal) =>
            axios({
              method: 'get',
              url,
              responseType: 'stream',
              cancelToken: cancelToken.token,
              signal,
              headers: {
                ...this.buildDownloadRequestHeaders(task, url),
                ...(range && { Range: range })
              }
            }),
          limiter: this.getSpeedLimiter(),
          cancelToken,
          onData
        })
      }
      if (/^(?:text\/|application\/(?:json|xml|javascript|xhtml\+xml))/i.test(contentType)) {
        response.data.destroy()
        const error = new Error(`下载地址返回了非媒体内容（${contentType.split(';')[0]}）`)
        error.code = 'INVALID_MEDIA_CONTENT'
        throw error
      }

      writer = fs.createWriteStream(filePath)
      const timeout = task.type === 'image' ? this.imageRequestTimeout || 30000 : 0
      transfer = this.getSpeedLimiter().createStream((waiting) => {
        // Headers still use the original timeout. Intentional backpressure is not a stalled socket.
        if (timeout && response.request && !response.request.destroyed) {
          response.request.setTimeout?.(waiting ? 0 : timeout)
        }
      })

      const totalBytes = parseInt(response.headers['content-length'], 10) || 0
      // API estimates may describe a different quality. Only use this response's
      // length for progress, otherwise display an indeterminate transfer.
      task.total = Math.max(0, totalBytes)

      transfer.on('data', onData)

      await pipeline(response.data, transfer, writer)
      return { contentType, rateLimitWaitMs: transfer.waitMs }
    } catch (error) {
      if (!cancelToken.token?.reason) policy.observeFailure(error)
      response?.data?.destroy()
      error?.response?.data?.destroy?.()
      writer?.destroy()
      await fs.promises.unlink(filePath).catch(() => {})
      throw error
    } finally {
      cancelToken.token?.unsubscribe(abort)
    }
  }

  async correctDownloadedMediaExtension(task, filePath, media) {
    const correctedFilename = replaceMediaFilenameExtension(task.filename, media.extension)
    if (correctedFilename === task.filename) return filePath

    const correctedPath = path.join(task.directory, correctedFilename)
    const correctedExists = await fs.promises
      .access(correctedPath)
      .then(() => true)
      .catch(() => false)

    if (correctedExists) {
      const existingMedia = await readMediaFileSignature(correctedPath).catch(() => null)
      if (!isExpectedMediaKind(task.type, existingMedia)) {
        throw new Error(`正确后缀的同名文件已存在且内容无效：${correctedFilename}`)
      }
      await fs.promises.unlink(filePath).catch(() => {})
    } else {
      await fs.promises.rename(filePath, correctedPath)
    }

    task.filename = correctedFilename
    task.name = correctedFilename
    return correctedPath
  }

  async applyTaskFileTime(filePath, task) {
    const fileTime = Number(task.file_time || 0)
    if (!Number.isFinite(fileTime) || fileTime <= 0) return

    const date = new Date(fileTime)
    if (Number.isNaN(date.getTime())) return

    try {
      await fs.promises.utimes(filePath, date, date)
    } catch (error) {
      logger.warn('设置文件时间失败', error?.code)
    }
  }

  async applyTaskMediaMetadata(filePath, task) {
    if (
      !['image', 'video'].includes(task.type) ||
      (!task.metadata_description &&
        !task.media_metadata &&
        !(task.type === 'image' && task.file_time))
    )
      return

    try {
      const result = await writeTaskMediaMetadata(filePath, task)
      if (!result.written && result.reason !== 'empty-description') {
        logger.warn(`未写入媒体信息: ${result.reason}`)
      } else if (result.fallback) {
        logger.warn(`媒体信息已使用兼容说明文件保存: ${result.reason || 'fallback'}`)
      }
    } catch (error) {
      // 元数据是下载的附加能力，失败不应让已经成功的原图下载变成失败任务。
      logger.warn('写入媒体信息失败', error?.code)
    }
  }

  // 获取单个任务（从数据库）
  getTaskFromDB(taskId) {
    try {
      return this.db.data.tasks.find((task) => task.id === taskId) || null
    } catch (error) {
      logger.error(`获取任务 ${taskId} 失败:`, error)
      return null
    }
  }

  // 任务操作方法
  async pauseTask(taskId) {
    const task = this.activeTasks.get(taskId) || this.getTaskFromDB(taskId)
    if (task && [TASK_STATUS.DOWNLOADING, TASK_STATUS.WAITING].includes(task.status)) {
      if (task.status === TASK_STATUS.DOWNLOADING) {
        const cancelToken = this.cancelTokens.get(taskId)
        if (cancelToken) {
          cancelToken.cancel('任务已暂停')
        }
      }
      task.status = TASK_STATUS.PAUSED
      task.speed = 0

      // 确保在内存中
      this.activeTasks.set(taskId, task)
      await this.updateTaskInDB(task)
      this.triggerUpdate([taskId])
    }
  }

  async resumeTask(taskId) {
    const task = this.activeTasks.get(taskId) || this.getTaskFromDB(taskId)
    if (task && task.status === TASK_STATUS.PAUSED) {
      // 检查是否为"假暂停"的已完成任务（在替换模式下不应该重新下载）
      if (task.progress === 100 && task.downloaded > 0) {
        const filePath = path.join(task.directory, task.filename)
        const fileExists = await fs.promises
          .access(filePath)
          .then(() => true)
          .catch(() => false)

        if (fileExists) {
          // 文件存在且任务已完成，直接标记为完成，不重新下载
          task.status = TASK_STATUS.COMPLETED
          task.speed = 0
          task.error = null

          // 从内存中移除，避免重复处理
          this.activeTasks.delete(task.id)
          await this.updateTaskInDB(task)
          this.triggerUpdate([taskId])
          return
        }
      }

      // 对于真正需要重新下载的任务
      task.status = TASK_STATUS.WAITING
      task.downloaded = 0
      task.progress = 0
      task.speed = 0

      this.activeTasks.set(taskId, task)
      await this.updateTaskInDB(task)
      this.triggerUpdate([taskId])
      this.processQueue()
    }
  }

  async resumeAll() {
    const changedTaskIds = []

    // 从数据库获取所有暂停的任务
    const pausedTasks = this.db.data.tasks.filter((task) => task.status === TASK_STATUS.PAUSED)

    for (const savedTask of pausedTasks) {
      // Reuse the in-flight object while its cancelled stream is settling; a DB
      // clone could otherwise overwrite a quick resume with the old paused state.
      const task = this.activeTasks.get(savedTask.id) || savedTask
      // 检查是否为"假暂停"的已完成任务（在替换模式下不应该重新下载）
      if (task.progress === 100 && task.downloaded > 0) {
        const filePath = path.join(task.directory, task.filename)
        const fileExists = await fs.promises
          .access(filePath)
          .then(() => true)
          .catch(() => false)

        if (fileExists) {
          // 文件存在且任务已完成，直接标记为完成，不重新下载
          task.status = TASK_STATUS.COMPLETED
          task.speed = 0
          task.error = null

          // 从内存中移除，避免重复处理
          this.activeTasks.delete(task.id)
          await this.updateTaskInDB(task)
          changedTaskIds.push(task.id)
          continue
        }
      }

      // 对于真正需要重新下载的任务
      task.status = TASK_STATUS.WAITING
      task.downloaded = 0
      task.progress = 0
      task.speed = 0
      task.error = null

      // 确保在内存中
      this.activeTasks.set(task.id, task)
      await this.updateTaskInDB(task)
      changedTaskIds.push(task.id)
    }

    await this.saveDatabase()
    this.triggerUpdate(changedTaskIds)

    // 开始处理队列
    this.processQueue()
  }

  async retryTask(taskId) {
    const task = this.activeTasks.get(taskId) || this.getTaskFromDB(taskId)
    if (task && (task.status === TASK_STATUS.ERROR || task.status === TASK_STATUS.CANCELLED)) {
      task.status = TASK_STATUS.WAITING
      task.downloaded = 0
      task.progress = 0
      task.error = null
      task.speed = 0
      task.download_candidate_index = 0
      task.used_fallback = false
      task.download_fallback_reason = ''

      this.activeTasks.set(taskId, task)
      await this.updateTaskInDB(task)
      this.triggerUpdate([taskId])
      this.processQueue()
    }
  }

  async deleteTask(taskId, deleteFile = false) {
    const task = this.activeTasks.get(taskId) || this.getTaskFromDB(taskId)
    if (task) {
      if (task.type === 'contact-backup') {
        task.status = TASK_STATUS.CANCELLED
        await this.contactBackupWrites?.get(taskId)
        if (deleteFile)
          await fs.promises.rm(feedArchiveDirectory(task), { recursive: true, force: true })
        this.activeTasks.delete(taskId)
        const index = this.db.data.tasks.findIndex((item) => item.id === taskId)
        if (index !== -1) this.db.data.tasks.splice(index, 1)
        await this.saveDatabase()
        this.triggerUpdate([{ id: taskId, deleted: true }])
        return
      }
      if (task.type === 'feed-archive') {
        const run = this.cancelTokens.get(taskId)
        run?.cancel('归档任务已删除')
        this.activeTasks.delete(taskId)
        const index = this.db.data.tasks.findIndex((item) => item.id === taskId)
        if (index !== -1) this.db.data.tasks.splice(index, 1)
        await run?.archiveDone
        if (deleteFile)
          await fs.promises.rm(feedArchiveDirectory(task), { recursive: true, force: true })
        await this.saveDatabase()
        this.triggerUpdate([{ id: taskId, deleted: true }])
        return
      }
      // 取消正在下载的任务
      if (task.status === TASK_STATUS.DOWNLOADING) {
        const cancelToken = this.cancelTokens.get(taskId)
        if (cancelToken) {
          cancelToken.cancel('任务已删除')
        }
      }

      // 删除文件
      if (deleteFile && task.status === TASK_STATUS.COMPLETED) {
        const filePath = path.join(task.directory, task.filename)
        if (task.type === 'contact-backup') {
          fs.promises.rm(filePath, { recursive: true, force: true }).catch(() => {})
        } else {
          fs.promises.unlink(filePath).catch(() => {})
        }
      }

      // 从内存和数据库中删除
      this.activeTasks.delete(taskId)
      this.downloadingTasks.delete(taskId)
      this.cancelTokens.delete(taskId)
      this.transientRetries?.delete(taskId)

      // 从数据库中删除
      const index = this.db.data.tasks.findIndex((t) => t.id === taskId)
      if (index !== -1) {
        this.db.data.tasks.splice(index, 1)
        await this.db.write()
      }

      this.triggerUpdate([taskId])
    }
  }

  // 批量操作
  async cancelAll() {
    clearTimeout(this.queueWakeTimer)
    this.queueWakeTimer = null
    const changedTaskIds = []

    for (const [taskId, task] of this.activeTasks) {
      if ([TASK_STATUS.WAITING, TASK_STATUS.DOWNLOADING].includes(task.status)) {
        const cancelToken = this.cancelTokens.get(taskId)
        if (cancelToken) {
          cancelToken.cancel('批量暂停')
        }
        task.status = TASK_STATUS.PAUSED
        task.speed = 0
        await this.updateTaskInDB(task)
        changedTaskIds.push(taskId)
      }
    }

    // In-flight streams release their own slots in finally. Keeping the slot until
    // cancellation settles prevents an immediate resume from starting a duplicate.
    await this.saveDatabase()
    this.triggerUpdate(changedTaskIds)
    await Promise.all([...this.cancelTokens.values()].map((run) => run.archiveDone))
  }

  async clearTasks() {
    // 先记录需要清空的任务ID（用于事件推送）
    const allTaskIds = Array.from(this.activeTasks.keys())
    const dbTaskIds = this.db.data.tasks.map((task) => task.id)
    const allIds = [...new Set([...allTaskIds, ...dbTaskIds])]

    // 取消所有活跃任务
    await this.cancelAll()

    // 清空数据库
    this.db.data.tasks = []
    this.db.data.batches = []
    await this.db.write()

    // 清空内存及近期流量，避免清空后短暂显示过期下载速度
    this.activeTasks.clear()
    this.downloadingTasks.clear()
    this.cancelTokens.clear()
    this.downloadThroughput.reset()
    this.taskThroughputs.clear()
    this.resetConcurrencyPolicy()

    // 触发事件推送，传递所有被删除的任务ID
    this.triggerUpdate(allIds.map((id) => ({ id, deleted: true })))
  }

  // 选择下载目录
  async selectDirectory() {
    try {
      const defaultPath =
        typeof this.downloadPath === 'string' ? this.downloadPath : app.getPath('downloads')
      const result = await dialog.showOpenDialog({
        properties: ['openDirectory'],
        defaultPath: defaultPath
      })

      if (!result.canceled && result.filePaths.length > 0) {
        this.downloadPath = result.filePaths[0]
        await this.setSetting('downloadPath', this.downloadPath)
        return this.downloadPath
      }
      return null
    } catch (error) {
      logger.error('选择目录失败:', error)
      return null
    }
  }

  // 打开文件夹
  async openFolder(folderPath) {
    try {
      let targetPath = folderPath || this.downloadPath
      if (typeof targetPath !== 'string') {
        targetPath = app.getPath('downloads')
      }
      await fs.promises.mkdir(targetPath, { recursive: true })
      return shell.openPath(targetPath)
    } catch (error) {
      logger.error('打开文件夹失败:', error)
      try {
        const fallbackPath = app.getPath('downloads')
        return shell.openPath(fallbackPath)
      } catch (fallbackError) {
        logger.error('打开默认下载目录也失败:', fallbackError)
        throw fallbackError
      }
    }
  }

  async openContactBackupOverview(taskId) {
    try {
      const task = this.getTaskFromDB(taskId)
      if (!task || task.type !== 'contact-backup' || task.status !== TASK_STATUS.COMPLETED) {
        return { error: '备份尚未完成' }
      }
      const expectedDirectory = path.resolve(task.directory, task.filename)
      const outputDirectory = path.resolve(task.output_path || expectedDirectory)
      if (outputDirectory !== expectedDirectory) {
        return { error: '备份位置无效' }
      }
      const entries = await fs.promises.readdir(outputDirectory, { withFileTypes: true })
      const htmlNames = entries
        .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.html'))
        .map((entry) => entry.name)
        .sort((left, right) => {
          const leftPriority = left.startsWith('联系人总览_') ? 0 : 1
          const rightPriority = right.startsWith('联系人总览_') ? 0 : 1
          return leftPriority - rightPriority || left.localeCompare(right, 'zh-CN')
        })
      if (!htmlNames.length) return { error: '没有找到可查看的备份页面' }
      const result = await shell.openPath(path.join(outputDirectory, htmlNames[0]))
      return result ? { error: '系统无法打开备份页面' } : { success: true }
    } catch (error) {
      logger.error('打开联系人备份总览失败:', error)
      return { error: '备份页面暂时无法打开' }
    }
  }

  // 工具方法
  sanitizeFilename(filename) {
    if (typeof filename !== 'string') {
      filename = String(filename || 'unnamed')
    }
    return (
      filename
        .replace(/[<>:"/\\|?*]/g, '_')
        // eslint-disable-next-line no-control-regex
        .replace(/[\x00-\x1f\x80-\x9f]/g, '')
        .replace(/^\.+/, '')
        .replace(/\.+$/, '')
        .replace(/\s+/g, ' ')
        .trim()
        .substring(0, 255) || 'unnamed'
    )
  }

  generatePhotoFilename(photo) {
    // 获取真正的唯一标识符 - lloc 是最可靠的唯一标识符
    const uniqueId = photo.lloc || photo.id || Date.now()

    // 文件名和下载后的文件时间共用同一偏好，避免两者显示不同日期。
    let dateStr = ''
    let timeStr = ''
    const selectedTime = this.getConfiguredPhotoFileTime(photo)
    if (selectedTime) {
      const pad = (value) => String(value).padStart(2, '0')
      dateStr = `${selectedTime.getFullYear()}${pad(selectedTime.getMonth() + 1)}${pad(selectedTime.getDate())}`
      timeStr = `${pad(selectedTime.getHours())}${pad(selectedTime.getMinutes())}${pad(selectedTime.getSeconds())}`
    }

    // 最后兜底：使用照片名称中的日期信息
    if (!dateStr && photo.name && photo.name.match(/^\d{4}-\d{2}-\d{2}$/)) {
      dateStr = photo.name.replace(/-/g, '')
      timeStr = '000000' // 默认时间
    }

    // 如果还是没有时间信息，使用当前时间作为兜底
    if (!dateStr) {
      const now = new Date()
      dateStr = now.toISOString().split('T')[0].replace(/-/g, '')
      timeStr = now.toTimeString().split(' ')[0].replace(/:/g, '')
    }

    // 文件扩展名
    const extension = isVideoPhoto(photo) ? '.mp4' : '.jpg'

    // 基础文件名
    const baseName = photo.name || `photo_${uniqueId}`

    // 生成文件名格式：日期_时间_名称_唯一ID.扩展名
    const sanitizedBaseName = this.sanitizeFilename(baseName)
    const sanitizedUniqueId = this.sanitizeFilename(uniqueId)

    return replaceMediaFilenameExtension(
      `${dateStr}_${timeStr}_${sanitizedBaseName}_${sanitizedUniqueId}${extension}`,
      extension
    )
  }

  // 获取当前用户信息（从相册数据中提取）
  getCurrentUserInfo() {
    // 返回当前用户的 UIN，p_skey 需要从前端传递
    return {
      uin: this.currentUin
    }
  }

  // 从相册数据中提取用户信息
  extractUserInfoFromAlbum(albumData) {
    // 从相册数据中提取用户信息
    const userInfo = {
      uin: albumData.uin || this.currentUin,
      p_skey: albumData.p_skey || null
    }
    return userInfo
  }

  // 通过 floatview API 批量获取照片的 raw 原图 URL
  async enrichPhotosWithRaw(photos, album, userInfo, headers) {
    const photoService = this.serviceManager?.get(ServiceNames.PHOTO)
    if (!photoService) return photos

    const topicId = album.id
    const hostUin = userInfo.hostUin || userInfo.uin
    const enrichedMap = new Map()
    const batchSize = 18

    for (let i = 0; i < photos.length; i += batchSize) {
      const picKey = photos[i].picKey || photos[i].lloc
      if (!picKey) continue

      try {
        const result = await photoService.getPhotoFloatviewList(
          { hostUin, topicId, picKey, cmtNum: 0, isFirst: i === 0 ? 1 : 0, postNum: batchSize },
          headers
        )
        if (result?.data?.photos) {
          for (const p of result.data.photos) {
            enrichedMap.set(p.picKey, p)
          }
        }
      } catch (e) {
        console.error('enrichPhotosWithRaw 失败:', e)
      }
    }

    return photos.map((photo) => {
      const enriched = enrichedMap.get(photo.picKey || photo.lloc)
      if (enriched?.raw) {
        return { ...photo, raw: enriched.raw }
      }
      return photo
    })
  }

  // 获取视频详细信息
  async getVideoDetailInfo(video, userInfo, albumInfo = null, headers = null) {
    try {
      const topicId = video.albumId || video.topicId || (albumInfo?.photoAlbumId ?? albumInfo?.id)
      const picKey = video.picKey || video.lloc
      const hostUin = video.ownerUin || userInfo.hostUin || userInfo.uin
      // Feed/video-library IDs are not photo-album references. Direct sources
      // need no floatview lookup and must not generate a failed API request.
      if (!topicId || !picKey) return null

      // 从服务管理器获取照片服务
      const photoService = this.serviceManager?.get(ServiceNames.PHOTO)
      if (!photoService) {
        console.error('无法获取照片服务')
        return null
      }

      // 准备API参数
      const params = {
        hostUin,
        topicId,
        picKey
      }

      // 调用视频信息API
      const videoInfo = await photoService.getVideoInfo(params, headers)
      return videoInfo
    } catch (error) {
      console.error('获取视频详细信息失败:', error)
      return null
    }
  }

  // 设置服务管理器引用
  setServiceManager(serviceManager) {
    this.serviceManager = serviceManager
  }

  // 清理资源
  async destroy() {
    await this.cancelAll()
    this.resetConcurrencyPolicy()
    this.updateTrigger = null

    // 确保所有数据已保存
    if (this._writeTimeout) {
      clearTimeout(this._writeTimeout)
      await this.saveDatabase()
    }
  }
}

function reportDownloadUsageTelemetry(service, tasks = [], source = 'unknown') {
  try {
    const validTasks = tasks.filter(Boolean)
    if (!validTasks.length) return
    const totalBytes = validTasks.reduce(
      (sum, task) => sum + Number(task.total || task.downloaded || 0),
      0
    )
    void reportHealthEvent({
      event: 'download_used',
      page: 'main:download',
      properties: {
        module: 'download',
        source,
        mediaType: inferMediaType(validTasks),
        countBucket: telemetryBuckets.count(validTasks.length),
        sizeBucket: telemetryBuckets.size(totalBytes),
        concurrency: service.concurrency,
        activeCount: service.activeTasks?.size || 0
      }
    }).catch(() => {})
  } catch {
    // telemetry is best-effort only
  }
}

function inferMediaType(items = []) {
  let hasImage = false
  let hasVideo = false
  for (const item of items) {
    const type = String(item?.type || '').toLowerCase()
    if (item?.is_video || type === 'video') hasVideo = true
    else hasImage = true
    if (hasImage && hasVideo) return 'mixed'
  }
  if (hasVideo) return 'video'
  if (hasImage) return 'photo'
  return 'unknown'
}
