import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import axios from 'axios'
import { app } from 'electron'
import { getAppApiConfig } from '@main/config/app-api'
import logger from '@main/core/logger'
import { readDiagnosticLogTail } from '../utils/bounded-log.mjs'
import {
  classifyTelemetryError,
  sanitizeDiagnosticLog,
  sanitizeTelemetryProperties,
  toCountBucket,
  toDurationBucket,
  toSizeBucket,
  toSpeedBucket
} from './telemetry-safety.mjs'

const INSTALL_ID_FILENAME = 'analytics-install-id'
const FEEDBACK_REPLY_TOKEN_FILENAME = 'feedback-reply-access-token'
const REQUEST_TIMEOUT_MS = 4500
const LOG_UPLOAD_REUSE_WINDOW_MS = 5 * 60 * 1000
const SESSION_ID = `${Date.now()}-${process.pid}`
let installIdCache = ''
let feedbackReplyTokenCache = ''
let launchReported = false
let pendingLogUpload = null
let recentLogUpload = null

export async function submitFeedback(payload = {}) {
  const config = await getAppApiConfig()
  const baseUrls = getBaseUrls(config)
  if (!baseUrls.length) throw new Error('快捷反馈服务未配置')

  const body = {
    ...payload,
    replyAccessToken: await ensureFeedbackReplyToken(),
    env: {
      ...buildRuntimeEnv(payload.env?.page),
      ...(payload.env || {}),
      installId: await ensureInstallId(),
      sessionId: SESSION_ID
    },
    createdAt: payload.createdAt || new Date().toISOString()
  }

  const response = await requestWithFallback(baseUrls, '/api/feedback', {
    method: 'post',
    data: body
  })
  return parseFeedbackResponse(response)
}

export async function fetchFeedbackReplies() {
  const config = await getAppApiConfig()
  const baseUrls = getBaseUrls(config)
  if (!baseUrls.length) return { replies: [] }

  const token = await ensureFeedbackReplyToken()
  const response = await requestWithFallback(baseUrls, '/api/feedback/replies', {
    method: 'get',
    headers: { Authorization: `Bearer ${token}` }
  })
  const data = response?.data || {}
  if (response.status === 429) throw new Error('查询太频繁了，请稍后再试')
  if (response.status >= 500) throw new Error('反馈回复暂时无法读取，请稍后再试')
  if (response.status >= 400 || data?.ok === false) {
    throw new Error(data?.message || '反馈回复读取失败')
  }
  return {
    replies: Array.isArray(data.data?.replies) ? data.data.replies : []
  }
}

export async function fetchFeedbackThreads() {
  const config = await getAppApiConfig()
  const baseUrls = getBaseUrls(config)
  if (!baseUrls.length) return { threads: [] }

  const token = await ensureFeedbackReplyToken()
  const response = await requestWithFallback(baseUrls, '/api/feedback/threads', {
    method: 'get',
    headers: { Authorization: `Bearer ${token}` }
  })
  const data = response?.data || {}
  if (response.status === 404) {
    const legacy = await fetchFeedbackReplies()
    return {
      threads: (legacy.replies || []).map((reply) => ({
        feedbackId: reply.feedbackId,
        type: reply.type,
        title: reply.title,
        state: 'replied',
        submittedAt: reply.submittedAt,
        updatedAt: reply.repliedAt || reply.submittedAt,
        messages: [
          {
            // The legacy endpoint has no stable message id. Keep it neutral so it
            // cannot accidentally mark future conversation replies as already read.
            id: 0,
            sender: 'admin',
            kind: 'reply',
            content: reply.reply,
            createdAt: reply.repliedAt
          }
        ]
      }))
    }
  }
  if (response.status === 429) throw new Error('查询太频繁了，请稍后再试')
  if (response.status >= 500) throw new Error('反馈消息暂时无法读取，请稍后再试')
  if (response.status >= 400 || data?.ok === false) {
    throw new Error(data?.message || '反馈消息读取失败')
  }
  if (!Array.isArray(data.data?.threads)) throw new Error('反馈消息暂时无法读取')
  return {
    threads: Array.isArray(data.data?.threads) ? data.data.threads : []
  }
}

export async function submitFeedbackMessage(feedbackId, payload = {}) {
  const safeFeedbackId = Number(feedbackId)
  if (!Number.isInteger(safeFeedbackId) || safeFeedbackId <= 0) {
    throw new Error('反馈编号无效')
  }
  const config = await getAppApiConfig()
  const baseUrls = getBaseUrls(config)
  if (!baseUrls.length) throw new Error('快捷反馈服务未配置')

  const token = await ensureFeedbackReplyToken()
  const response = await requestWithFallback(baseUrls, `/api/feedback/${safeFeedbackId}/messages`, {
    method: 'post',
    headers: { Authorization: `Bearer ${token}` },
    data: {
      content: String(payload.content || ''),
      eventId: String(payload.eventId || ''),
      createdAt: payload.createdAt || new Date().toISOString()
    }
  })
  const data = response?.data || {}
  if (response.status === 429) throw new Error('发送太频繁了，请稍后再试')
  if (response.status >= 500) throw new Error('消息暂时无法发送，请稍后再试')
  if (response.status >= 400 || data?.ok === false) {
    throw new Error(data?.message || '消息发送失败')
  }
  return data.data || {}
}

export async function uploadDiagnosticLogs(options = {}) {
  const config = await getAppApiConfig()
  const baseUrls = getBaseUrls(config)
  if (!baseUrls.length) throw new Error('日志上传服务未配置')

  const logContent = await readLocalDiagnosticLog(options)
  const sanitized = sanitizeDiagnosticLog(logContent)
  if (!sanitized.trim()) throw new Error('没有可上传的诊断日志')

  const installId = await ensureInstallId()
  const body = {
    ...buildRuntimeEnv(options.page),
    installId,
    sessionId: SESSION_ID,
    reason: options.reason || 'manual_feedback',
    content: sanitized
  }

  const fingerprint = createLogUploadFingerprint({
    content: sanitized,
    installId,
    reason: body.reason
  })
  const now = Date.now()
  if (
    recentLogUpload?.fingerprint === fingerprint &&
    now - recentLogUpload.createdAt < LOG_UPLOAD_REUSE_WINDOW_MS
  ) {
    return { ...recentLogUpload.result, reused: true }
  }
  if (pendingLogUpload?.fingerprint === fingerprint) {
    return await pendingLogUpload.promise
  }

  const promise = sendDiagnosticLogUpload(baseUrls, body).then((result) => {
    recentLogUpload = {
      fingerprint,
      createdAt: Date.now(),
      result
    }
    return result
  })
  pendingLogUpload = { fingerprint, promise }
  try {
    return await promise
  } finally {
    if (pendingLogUpload?.fingerprint === fingerprint) {
      pendingLogUpload = null
    }
  }
}

export async function fetchNotices(options = {}) {
  const config = await getAppApiConfig({ forceRefresh: Boolean(options.forceRefresh) })
  const baseUrls = getBaseUrls(config)
  if (!baseUrls.length) {
    return { notice: null, notices: [], health: { ok: false, code: 'API_DISABLED' } }
  }

  const shouldReportHealth = !launchReported
  const body = shouldReportHealth
    ? {
        health: await buildHealthPayload({
          event: 'app_launch',
          page: options.page || 'unknown',
          success: true
        })
      }
    : null

  if (shouldReportHealth) launchReported = true

  try {
    const response = await requestWithFallback(baseUrls, '/api/notice', {
      method: shouldReportHealth ? 'post' : 'get',
      data: body
    })
    if (response.status >= 400 || response.data?.ok === false) {
      throw new Error('公告暂时无法读取')
    }
    const data = response?.data?.data || response?.data || {}
    if (
      typeof data !== 'object' ||
      (!Object.hasOwn(data, 'notice') && !Array.isArray(data.notices))
    ) {
      throw new Error('公告返回数据不完整')
    }
    return {
      notice: data.notice || null,
      notices: Array.isArray(data.notices) ? data.notices : data.notice ? [data.notice] : [],
      health: data.health || null
    }
  } catch (error) {
    if (shouldReportHealth) launchReported = false
    logger.debug(`[Telemetry] 公告拉取失败: ${error?.message || error}`)
    throw error
  }
}

export async function reportHealthEvent(payload = {}) {
  const config = await getAppApiConfig()
  const baseUrls = getBaseUrls(config)
  if (!baseUrls.length) return { stored: false, skipped: true }

  const body = await buildHealthPayload(payload)
  const response = await requestWithFallback(baseUrls, '/api/health', {
    method: 'post',
    data: body
  })
  if (response.status >= 400 || response.data?.ok === false) {
    throw new Error('后台状态上报暂时不可用')
  }
  return response?.data?.data || response?.data || { stored: true }
}

function getBaseUrls(config = {}) {
  return [config.apiBaseUrl, ...(config.fallbackBaseUrls || [])]
    .map((url) => String(url || '').replace(/\/+$/, ''))
    .filter(Boolean)
}

async function requestWithFallback(baseUrls, endpoint, options) {
  let lastError = null
  for (const baseUrl of baseUrls) {
    try {
      const headers = {
        ...buildTelemetryHeaders(),
        ...(options?.headers || {})
      }
      return await axios({
        ...options,
        url: `${baseUrl}${endpoint}`,
        timeout: REQUEST_TIMEOUT_MS,
        headers,
        validateStatus: () => true
      })
    } catch (error) {
      lastError = error
      logger.debug(`[Telemetry] ${endpoint} 请求失败 ${baseUrl}: ${error?.message || error}`)
    }
  }
  throw lastError || new Error('遥测服务不可用')
}

function buildTelemetryHeaders() {
  const userAgent = buildTelemetryUserAgent()
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'User-Agent': userAgent,
    'X-Qzone-Client': userAgent
  }
}

function buildTelemetryUserAgent() {
  const version = normalizeHeaderToken(app.getVersion() || 'unknown', 40)
  const platform = normalizeHeaderToken(platformName(), 32)
  const arch = normalizeHeaderToken(os.arch(), 24)
  const mode = app.isPackaged ? 'packaged' : 'dev'
  return `QzonePhoto/${version} (${platform}; ${arch}; ${mode})`
}

async function sendDiagnosticLogUpload(baseUrls, body) {
  const response = await requestWithFallback(baseUrls, '/api/logs', {
    method: 'post',
    data: body
  })
  const data = response?.data || {}
  if (response.status >= 400 || data?.ok === false) {
    throw new Error(data?.message || '日志上传失败')
  }
  return data.data || data
}

function parseFeedbackResponse(response) {
  const data = response?.data || {}
  if (response.status === 429) return { ok: false, message: '提交太频繁了，请稍后再试' }
  if (response.status >= 500) return { ok: false, message: '反馈服务暂时不可用，请稍后再试' }
  if (data?.ok === false)
    return { ok: false, message: data.message || '提交失败，请检查内容后再试' }
  return {
    ok: response.status >= 200 && response.status < 300,
    message: data.message || '反馈已提交',
    issue: data.data?.issue,
    issueUrl: data.data?.issueUrl,
    delivery: data.data?.delivery,
    feedbackId: data.data?.feedbackId
  }
}

function buildRuntimeEnv(page = 'unknown') {
  return {
    appVersion: app.getVersion() || 'unknown',
    system: [platformName(), os.arch()].filter(Boolean).join(' / ') || 'unknown',
    installMode: app.isPackaged ? '安装包' : '开发模式',
    page: page || 'unknown'
  }
}

async function buildHealthPayload(payload = {}) {
  return {
    eventId: ['holiday_usage', 'client_feature_action'].includes(payload.event)
      ? crypto.randomUUID()
      : undefined,
    event: payload.event || payload.eventName || 'app_launch',
    eventName: payload.eventName || payload.event || 'app_launch',
    ...buildRuntimeEnv(payload.page),
    installId: payload.installId || (await ensureInstallId()),
    sessionId: payload.sessionId || SESSION_ID,
    success: typeof payload.success === 'boolean' ? payload.success : undefined,
    errorCode: normalizeText(payload.errorCode, 80),
    properties: normalizeProperties(payload.properties)
  }
}

function platformName() {
  const platform = os.platform()
  if (platform === 'darwin') return 'macOS'
  if (platform === 'win32') return 'Windows'
  if (platform === 'linux') return 'Linux'
  return platform
}

export async function ensureInstallId() {
  if (installIdCache) return installIdCache
  const filePath = path.join(app.getPath('userData'), INSTALL_ID_FILENAME)
  try {
    const cached = (await fs.readFile(filePath, 'utf8')).trim()
    if (cached) {
      installIdCache = cached
      return installIdCache
    }
  } catch {
    // create below
  }

  installIdCache =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `install_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`
  try {
    await fs.writeFile(filePath, installIdCache, 'utf8')
  } catch (error) {
    logger.debug(`[Telemetry] 安装 ID 写入失败: ${error?.message || error}`)
  }
  return installIdCache
}

async function ensureFeedbackReplyToken() {
  if (feedbackReplyTokenCache) return feedbackReplyTokenCache
  const filePath = path.join(app.getPath('userData'), FEEDBACK_REPLY_TOKEN_FILENAME)
  try {
    const cached = (await fs.readFile(filePath, 'utf8')).trim()
    if (/^[A-Za-z0-9_-]{43}$/.test(cached)) {
      feedbackReplyTokenCache = cached
      return feedbackReplyTokenCache
    }
  } catch {
    // create below
  }

  feedbackReplyTokenCache = crypto.randomBytes(32).toString('base64url')
  try {
    await fs.writeFile(filePath, feedbackReplyTokenCache, { encoding: 'utf8', mode: 0o600 })
  } catch (error) {
    logger.debug(`[Telemetry] 反馈回复凭证写入失败: ${error?.message || error}`)
  }
  return feedbackReplyTokenCache
}

function normalizeText(value, maxLength = 120) {
  return stripControlChars(String(value || ''))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}

function normalizeProperties(value) {
  return sanitizeTelemetryProperties(value)
}

function normalizeHeaderToken(value, maxLength = 80) {
  return (
    String(value || 'unknown')
      .replace(/[\r\n;()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLength) || 'unknown'
  )
}

function createLogUploadFingerprint(value) {
  return crypto
    .createHash('sha256')
    .update([value.installId || '', value.reason || '', value.content || ''].join('\n'))
    .digest('hex')
}

async function readLocalDiagnosticLog(options = {}) {
  const logPath = path.join(app.getPath('userData'), 'qzone-helper-dev.log')
  const extraLines = Array.isArray(options.extraLines) ? options.extraLines : []
  let content = ''
  try {
    content = await readDiagnosticLogTail(logPath)
  } catch (error) {
    logger.debug(`[Telemetry] 本地日志读取失败: ${error?.message || error}`)
  }
  const extra = extraLines
    .map((line) => (typeof line === 'string' ? line : JSON.stringify(line)))
    .filter(Boolean)
    .join('\n')
  return [content, extra].filter(Boolean).join('\n')
}

function stripControlChars(value) {
  return Array.from(value, (char) => {
    const code = char.charCodeAt(0)
    return code < 32 || code === 127 ? ' ' : char
  }).join('')
}

export const telemetryBuckets = {
  classifyError: classifyTelemetryError,
  count: toCountBucket,
  duration: toDurationBucket,
  size: toSizeBucket,
  speed: toSpeedBucket
}
