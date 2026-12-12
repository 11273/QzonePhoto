<template>
  <div
    ref="titleBarRef"
    class="custom-title-bar drag-region"
    :class="{ 'is-mac': isMac, 'is-compact-actions': compactActions }"
  >
    <!-- 左侧工具区域 -->
    <div ref="titleLeftRef" class="title-bar-left">
      <!-- Mac系统留出红绿灯按钮的空间 -->
      <div v-if="isMac" class="mac-traffic-lights-space"></div>

      <el-tooltip v-if="!isMac && appHomepage" content="GitHub 项目" placement="bottom">
        <button
          class="title-github-btn no-drag"
          type="button"
          aria-label="打开 GitHub 项目"
          @click="openGitHub"
        >
          <Icon icon="github" size="small" class="github-action-icon" />
        </button>
      </el-tooltip>

      <div v-if="!isMac && apiBaseUrl" class="title-side-actions">
        <el-tooltip :content="feedbackTooltip" placement="bottom">
          <button
            class="title-feedback-btn no-drag"
            type="button"
            :aria-label="feedbackTooltip"
            @click="openFeedback"
          >
            <span class="feedback-text">反馈</span>
            <span
              v-if="feedbackUnreadCount"
              class="feedback-unread-badge"
              aria-hidden="true"
            ></span>
          </button>
        </el-tooltip>
      </div>

      <div v-if="appVersion" class="version-download-group">
        <button
          class="version-container no-drag"
          :class="versionStateClass"
          type="button"
          :aria-label="getVersionTooltip()"
          :title="getVersionTooltip()"
          @click="handleVersionClick(false)"
          @contextmenu.prevent="copyToClipboard(appVersion, '版本号')"
        >
          <template v-if="showUpdateStatusBlock">
            <div class="version-update-block">
              <div class="version-update-row">
                <div class="version-update-title-wrap">
                  <span class="version-update-title">{{ versionStatusTitle }}</span>
                  <span
                    v-if="updateState.checking"
                    class="checking-indicator"
                    title="正在检查更新..."
                  >
                    <span class="checking-spinner"></span>
                  </span>
                </div>
                <div class="version-update-actions">
                  <span class="version-update-detail">{{ versionStatusDetail }}</span>
                  <button
                    v-if="updateState.downloading && updateState.canCancel"
                    class="version-progress-cancel"
                    type="button"
                    aria-label="取消更新"
                    title="取消更新"
                    @click.stop="cancelUpdate"
                  >
                    <el-icon><Close /></el-icon>
                  </button>
                </div>
              </div>
              <ProgressBar
                v-if="updateState.downloading"
                :percentage="Math.min(100, Math.max(0, updateState.progress || 0))"
                :transferred="updateState.transferred"
                :total="updateState.total"
                :speed="updateState.bytesPerSecond"
                size="small"
                variant="compact"
                :show-text="false"
                class="version-progress-track"
              />
            </div>
          </template>
          <template v-else>
            <transition name="version-feedback" mode="out-in">
              <span
                v-if="versionCheckFeedback"
                class="version-check-feedback"
                :class="`is-${versionCheckFeedback.tone}`"
                aria-live="polite"
              >
                <svg
                  v-if="versionCheckFeedback.tone === 'success'"
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                >
                  <path d="m3.5 8.2 2.7 2.7 6.2-6.1" />
                </svg>
                <svg
                  v-else-if="versionCheckFeedback.tone === 'error'"
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                >
                  <path d="m4.2 4.2 7.6 7.6m0-7.6-7.6 7.6" />
                </svg>
                <svg v-else viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M8 3.2v4.9l3.1 1.9M13 8A5 5 0 1 1 3 8a5 5 0 0 1 10 0Z" />
                </svg>
                <span>{{ versionCheckFeedback.text }}</span>
              </span>
              <span v-else class="app-version-content" :class="{ checking: updateState.checking }">
                <span
                  class="app-version"
                  :class="{
                    'has-update': showUpdateBadge,
                    checking: updateState.checking
                  }"
                >
                  {{ versionChipText }}
                </span>
                <span
                  v-if="updateState.checking"
                  class="checking-indicator inline-checking-indicator"
                  title="正在检查更新..."
                >
                  <span class="checking-spinner"></span>
                </span>
                <span v-if="showUpdateBadge" class="update-dot" aria-hidden="true"></span>
              </span>
            </transition>
          </template>
        </button>
      </div>
    </div>

    <!-- 中间标题区域 -->
    <div ref="titleCenterRef" class="title-bar-center">
      <button
        class="title-content title-home-link no-drag"
        type="button"
        title="打开企鹅相册官网"
        aria-label="打开企鹅相册官网"
        @click="openOfficialWebsite"
      >
        <div class="app-logo">
          <Icon icon="qzone" size="large" color="var(--brand-logo-color)" />
        </div>
        <span v-if="appDescription" class="app-title">{{ appDescription }}</span>
      </button>
      <SpringFestivalSeal v-if="activeThemeId === 'spring-festival-dark'" />
    </div>

    <!-- 右侧区域 -->
    <div ref="titleRightRef" class="title-bar-right">
      <!-- 全局控制按钮组 -->
      <div ref="globalControlsRef" class="global-controls">
        <!-- 全局隐私模式切换 -->
        <el-tooltip v-if="isLoggedIn" :content="privacyTooltip" placement="bottom">
          <el-button
            class="global-privacy-btn no-drag"
            size="small"
            text
            :aria-pressed="privacyStore.privacyMode"
            :aria-label="privacyStore.privacyMode ? '关闭隐私模式' : '开启隐私模式'"
            :type="privacyStore.privacyMode ? 'warning' : undefined"
            @pointerdown="privacyPress.start"
            @pointermove="privacyPress.move"
            @pointerup="privacyPress.cancel"
            @pointerleave="privacyPress.cancel"
            @pointercancel="privacyPress.cancel"
            @blur="privacyPress.cancel"
            @click="privacyPress.click"
            @contextmenu.prevent
          >
            <el-icon class="privacy-icon">
              <Hide v-if="privacyStore.privacyMode" />
              <View v-else />
            </el-icon>
            <span class="privacy-text">{{ privacyStore.privacyMode ? '隐私' : '公开' }}</span>
          </el-button>
        </el-tooltip>

        <!-- 系统刷新按钮 -->
        <el-tooltip content="刷新当前页面" placement="bottom">
          <el-button
            class="global-refresh-btn no-drag"
            size="small"
            text
            aria-label="刷新当前页面"
            @click="refreshSystem"
          >
            <el-icon class="refresh-icon">
              <Refresh />
            </el-icon>
            <span class="privacy-text">刷新</span>
          </el-button>
        </el-tooltip>

        <el-tooltip v-if="isMac" :content="feedbackTooltip" placement="bottom">
          <el-button
            class="global-feedback-btn no-drag"
            size="small"
            text
            :aria-label="feedbackTooltip"
            @click="openFeedback"
          >
            <el-icon class="feedback-icon">
              <ChatDotRound />
            </el-icon>
            <span class="privacy-text">反馈</span>
            <span
              v-if="feedbackUnreadCount"
              class="feedback-unread-badge"
              aria-hidden="true"
            ></span>
          </el-button>
        </el-tooltip>

        <el-tooltip v-if="showNoticeEntry" content="公告" placement="bottom">
          <el-button
            class="global-notice-btn no-drag"
            size="small"
            text
            aria-label="打开公告中心"
            @click="openNoticeCenter"
          >
            <span class="notice-icon-wrap">
              <Bell :size="14" class="notice-icon" />
              <span v-if="hasUnreadNotice" class="notice-dot"></span>
            </span>
            <span class="privacy-text">公告</span>
          </el-button>
        </el-tooltip>

        <el-tooltip v-if="isMac && appHomepage" content="GitHub 项目" placement="bottom">
          <el-button
            class="global-github-btn no-drag"
            size="small"
            text
            aria-label="打开 GitHub 项目"
            @click="openGitHub"
          >
            <Icon icon="github" size="small" class="github-action-icon" />
          </el-button>
        </el-tooltip>
      </div>

      <div
        ref="globalControlsMeasureRef"
        class="global-controls global-controls-measure"
        aria-hidden="true"
      >
        <span v-if="isLoggedIn" class="measure-action">
          <span class="measure-icon"></span>
          <span>{{ privacyStore.privacyMode ? '隐私' : '公开' }}</span>
        </span>
        <span class="measure-action">
          <span class="measure-icon"></span>
          <span>刷新</span>
        </span>
        <span v-if="isMac" class="measure-action">
          <span class="measure-icon"></span>
          <span>反馈</span>
        </span>
        <span v-if="showNoticeEntry" class="measure-action">
          <span class="measure-icon"></span>
          <span>公告</span>
        </span>
        <span v-if="isMac && appHomepage" class="measure-action">
          <span class="measure-icon"></span>
        </span>
      </div>

      <!-- Windows/Linux窗口控制按钮 -->
      <div v-if="!isMac" ref="windowControlsRef" class="window-controls">
        <button
          class="title-bar-button minimize no-drag"
          title="最小化"
          type="button"
          aria-label="最小化窗口"
          @click="minimizeWindow"
        >
          <el-icon><SemiSelect /></el-icon>
        </button>

        <button
          class="title-bar-button maximize no-drag"
          :title="isMaximized ? '还原' : '最大化'"
          type="button"
          :aria-label="isMaximized ? '还原窗口' : '最大化窗口'"
          @click="maximizeWindow"
        >
          <el-icon v-if="isMaximized"><ArrowDownBold /></el-icon>
          <el-icon v-else><ArrowUpBold /></el-icon>
        </button>

        <button
          class="title-bar-button close no-drag"
          title="关闭"
          type="button"
          aria-label="关闭窗口"
          @click="closeWindow"
        >
          <el-icon><CloseBold /></el-icon>
        </button>
      </div>
    </div>

    <!-- 更新对话框 -->
    <UpdateDialog
      v-model:visible="dialogVisible"
      :update-state="dialogState"
      :update-info="updateInfo"
      :download-progress="downloadProgress"
      :error-info="errorInfo"
      @background-download="handleBackgroundDownload"
      @download="handleDownloadUpdate"
      @install="handleInstallUpdate"
      @cancel="handleCancelUpdate"
      @retry="handleRetryUpdate"
      @dismiss="handleDismissDialog"
    />

    <FeedbackDialog
      v-if="apiBaseUrl"
      v-model:visible="feedbackVisible"
      :app-version="appVersion"
      :app-homepage="appHomepage"
      :runtime-info="runtimeInfo"
      :api-base-url="apiBaseUrl"
      @unread-count="feedbackUnreadCount = $event"
    />

    <NoticeCenter
      v-if="apiBaseUrl"
      v-model:visible="noticeVisible"
      :notices="notices"
      :active-notice="activeNotice"
      @dismiss="dismissNotice"
    />
  </div>
</template>

<script setup>
import {
  ref,
  reactive,
  computed,
  defineAsyncComponent,
  inject,
  nextTick,
  watch,
  onMounted,
  onUnmounted
} from 'vue'
import {
  Close,
  CloseBold,
  SemiSelect,
  ArrowDownBold,
  ArrowUpBold,
  View,
  Hide,
  Refresh,
  ChatDotRound
} from '@element-plus/icons-vue'
import { isMac as isMacPlatform } from '@renderer/utils/platform'
import { IPC_APP, IPC_SHELL, IPC_WINDOW } from '@shared/ipc-channels'
import { APP_DESCRIPTION, APP_HOMEPAGE, APP_WEBSITE } from '@shared/const'
import { createBackgroundRefresh } from '@shared/background-refresh.mjs'
import { createPressGesture } from '@shared/press-gesture.mjs'
import { ElMessage } from 'element-plus'
import { Bell } from '@lucide/vue'
import UpdateDialog from '@renderer/components/UpdateManager/UpdateDialog.vue'
import FeedbackDialog from '@renderer/components/FeedbackDialog/index.vue'
import { countUnreadFeedbackThreads } from '@renderer/components/FeedbackDialog/feedback-read-state'
import NoticeCenter from '@renderer/components/NoticeCenter/index.vue'
import { usePrivacyStore } from '@renderer/store/privacy.store'
import { useUserStore } from '@renderer/store/user.store'
import Icon from '@renderer/components/Icon/index.vue'
import ProgressBar from '@renderer/components/ProgressBar/index.vue'
import { formatBytes } from '@renderer/utils/formatters'
import { copyToClipboard } from '@renderer/utils'
import { getUpdateCheckFeedback } from './update-check-feedback'
import { reportFeatureAction } from '@renderer/utils/feature-telemetry'

// 主进程最多依次等待 R2、GitHub 各 4 秒；多留一点事件派发余量，避免
// 正常的双源失败结果刚返回时标题栏先误报“检查较慢”。
const UPDATE_CHECK_UI_TIMEOUT_MS = 9000

// 简单的版本号格式化函数
const formatVersion = (version) => {
  if (!version) return ''
  return version.startsWith('v') ? version : `v${version}`
}

// 应用状态
const isMac = ref(isMacPlatform())
const appVersion = ref('')
const SpringFestivalSeal = defineAsyncComponent(() => import('./SpringFestivalSeal.vue'))
const activeThemeId = inject('activeThemeId', null)
const appHomepage = ref(APP_HOMEPAGE)
const appDescription = ref(APP_DESCRIPTION)
const runtimeInfo = ref({})
const apiConfig = ref({
  apiBaseUrl: '',
  fallbackBaseUrls: [],
  version: '',
  ttlSeconds: 86400,
  fetchedAt: '',
  remoteConfigUrl: '',
  source: 'disabled'
})
const apiBaseUrl = computed(() => apiConfig.value?.apiBaseUrl || '')
const titleBarRef = ref(null)
const titleLeftRef = ref(null)
const titleCenterRef = ref(null)
const titleRightRef = ref(null)
const globalControlsRef = ref(null)
const globalControlsMeasureRef = ref(null)
const windowControlsRef = ref(null)
const compactActions = ref(false)
// 窗口状态
const isMaximized = ref(false)

// Store
const privacyStore = usePrivacyStore()
const privacyTooltip = computed(() =>
  privacyStore.rememberPrivacyMode
    ? `已记住${privacyStore.privacyMode ? '隐私' : '公开'}模式；单击切换，长按取消记住`
    : '单击切换隐私模式；长按记住当前状态'
)
const privacyPress = createPressGesture({
  click: () => privacyStore.togglePrivacyMode(),
  hold: () => {
    try {
      privacyStore.toggleRememberPrivacyMode()
      reportFeatureAction('privacy_remember_toggle')
      ElMessage.success(
        privacyStore.rememberPrivacyMode
          ? `已记住${privacyStore.privacyMode ? '隐私' : '公开'}模式，下次启动保持此状态`
          : '已取消记住，下次启动默认开启隐私模式'
      )
    } catch {
      ElMessage.error('偏好未能保存，请重试')
    }
  }
})
const userStore = useUserStore()

// 判断用户是否已登录
const isLoggedIn = computed(() => userStore.isLoggedIn)

// 更新状态
const updateState = reactive({
  checking: false,
  downloading: false,
  downloaded: false,
  progress: 0,
  bytesPerSecond: 0,
  transferred: 0,
  total: 0,
  remainingTime: '',
  usingFallbackDownload: false,
  canCancel: true,
  hasUpdate: false
})

// 对话框状态
const dialogVisible = ref(false)
const dialogState = ref('idle')
const updateInfo = ref({})
const errorInfo = ref({})
const feedbackVisible = ref(false)
const feedbackUnreadCount = ref(0)
const noticeVisible = ref(false)
const notices = ref([])
const activeNotice = ref(null)
const noticeReadVersion = ref(0)
let lastAutoOpenedNotice = ''
let feedbackUnreadTimer = null
const silentChecking = ref(false)
const pendingNoticeAutoOpen = ref(false)
const pendingUpdateDialogOpen = ref(false)
const versionCheckFeedback = ref(null)
const isUpdateCheckRequestPending = ref(false)
let versionCheckFeedbackTimer = null
let updateCheckUiTimer = null

// 计算属性
const showUpdateBadge = computed(() => {
  return updateState.hasUpdate && !updateState.downloading && !updateState.downloaded
})

const showInlineDownloadProgress = computed(() => {
  return updateState.downloading && !dialogVisible.value
})

const showUpdateStatusBlock = computed(() => {
  return updateState.downloading || updateState.downloaded
})

const versionChipText = computed(() => {
  if (updateState.downloading) return appVersion.value || '更新'
  if (updateState.downloaded) return '已就绪'
  if (showUpdateBadge.value) return '新版本'
  return appVersion.value
})

const versionStatusTitle = computed(() => {
  if (updateState.checking) return '检查更新'
  const targetVersion = updateInfo.value?.version || appVersion.value || ''
  if (updateState.downloading) return `下载 ${targetVersion}`.trim()
  if (updateState.downloaded) return `已就绪 ${targetVersion}`.trim()
  return appVersion.value
})

const versionStateClass = computed(() => ({
  checking: updateState.checking,
  downloading: updateState.downloading,
  downloaded: updateState.downloaded,
  feedback: Boolean(versionCheckFeedback.value),
  'has-update': showUpdateBadge.value
}))

const downloadProgress = computed(() => ({
  percent: updateState.progress,
  downloaded: Math.round((updateState.transferred / 1024 / 1024) * 100) / 100,
  total: Math.round((updateState.total / 1024 / 1024) * 100) / 100,
  speed: Math.round(updateState.bytesPerSecond / 1024),
  remainingTime: updateState.remainingTime,
  sourceHint: updateState.usingFallbackDownload ? '正在尝试其他下载方式' : ''
}))

const progressText = computed(() => {
  if (updateState.total > 0 && updateState.transferred > 0) {
    const transferred = formatBytes(updateState.transferred)
    const total = formatBytes(updateState.total)
    const speed = updateState.bytesPerSecond > 0 ? formatBytes(updateState.bytesPerSecond) : '0 B'
    return `${transferred} / ${total} (${speed}/s)`
  }
  return `${updateState.progress?.toFixed(1) || 0}%`
})

const progressDetailText = computed(() => {
  if (updateState.total > 0 && updateState.transferred > 0) {
    const transferredMb = updateState.transferred / 1024 / 1024
    const totalMb = updateState.total / 1024 / 1024
    if (totalMb >= 1) {
      return `${transferredMb.toFixed(1)} / ${totalMb.toFixed(1)} MB`
    }

    const transferredKb = updateState.transferred / 1024
    const totalKb = updateState.total / 1024
    return `${transferredKb.toFixed(0)} / ${totalKb.toFixed(0)} KB`
  }
  if (updateState.bytesPerSecond > 0) {
    return `${formatBytes(updateState.bytesPerSecond)}/s`
  }
  return `${Math.round(updateState.progress || 0)}%`
})

const versionStatusDetail = computed(() => {
  if (updateState.checking) return '正在获取最新版本信息'
  if (updateState.downloading) return progressDetailText.value
  if (updateState.downloaded) return '点击查看并完成安装'
  return appVersion.value
})

const feedbackTooltip = computed(() => {
  if (feedbackUnreadCount.value) return `有 ${feedbackUnreadCount.value} 条反馈收到新回复`
  return apiBaseUrl.value ? '快捷反馈问题或建议' : '打开 GitHub 反馈页'
})

const hasUnreadNotice = computed(() =>
  notices.value.some((notice) => notice.dismissible !== false && !isNoticeDismissed(notice))
)
const showNoticeEntry = computed(() => !!apiBaseUrl.value && notices.value.length > 0)

// 版本号提示文本
const getVersionTooltip = () => {
  const suffix = '\n右键复制版本号'
  if (versionCheckFeedback.value?.tone === 'success') {
    return '已是最新版本，点击可再次检查' + suffix
  }
  if (versionCheckFeedback.value?.tone === 'info') {
    return '检查仍在后台进行，请稍后再试' + suffix
  }
  if (versionCheckFeedback.value?.tone === 'error') {
    return '检查失败，点击重试' + suffix
  }
  if (updateState.checking) {
    return '正在检查更新...' + suffix
  } else if (updateState.hasUpdate) {
    return '发现新版本，点击查看详情' + suffix
  } else {
    return '点击检查更新' + suffix
  }
}

const clearVersionCheckFeedback = () => {
  if (versionCheckFeedbackTimer) {
    clearTimeout(versionCheckFeedbackTimer)
    versionCheckFeedbackTimer = null
  }
  versionCheckFeedback.value = null
}

const showVersionCheckFeedback = (type) => {
  const feedback = getUpdateCheckFeedback(type)
  if (!feedback) return

  clearVersionCheckFeedback()
  versionCheckFeedback.value = feedback
  versionCheckFeedbackTimer = setTimeout(() => {
    versionCheckFeedback.value = null
    versionCheckFeedbackTimer = null
  }, feedback.duration)
}

const clearUpdateCheckUiTimer = () => {
  if (updateCheckUiTimer) {
    clearTimeout(updateCheckUiTimer)
    updateCheckUiTimer = null
  }
}

const beginUpdateCheckRequest = (background) => {
  isUpdateCheckRequestPending.value = true
  silentChecking.value = background
  updateState.checking = true
  clearVersionCheckFeedback()
  clearUpdateCheckUiTimer()
  updateCheckUiTimer = setTimeout(() => {
    if (!isUpdateCheckRequestPending.value || !updateState.checking) return
    // 网络请求尚未结束时，不再让标题栏永久保持“检查中”，并允许稍后重新检查。
    isUpdateCheckRequestPending.value = false
    updateState.checking = false
    if (!background) showVersionCheckFeedback('slow')
  }, UPDATE_CHECK_UI_TIMEOUT_MS)
}

const finishUpdateCheckRequest = () => {
  isUpdateCheckRequestPending.value = false
  clearUpdateCheckUiTimer()
}

const resetUpdatePreviewState = () => {
  clearUpdateCheckUiTimer()
  clearVersionCheckFeedback()
  Object.assign(updateState, {
    checking: false,
    downloading: false,
    downloaded: false,
    progress: 0,
    bytesPerSecond: 0,
    transferred: 0,
    total: 0,
    remainingTime: '',
    usingFallbackDownload: false,
    canCancel: true,
    hasUpdate: false
  })
  updateInfo.value = {}
  errorInfo.value = {}
  dialogState.value = 'idle'
  dialogVisible.value = false
  silentChecking.value = false
  isUpdateCheckRequestPending.value = false
}

// 仅用于本地开发时做状态回归截图，不会进入生产构建。
const applyDevUpdatePreview = (state = 'idle') => {
  resetUpdatePreviewState()
  const previewInfo = {
    version: '2.7.1',
    releaseDate: '2026-07-26T12:00:00.000Z',
    releaseNotes: '优化更新检查与下载体验',
    files: [{ size: 126_038_016 }],
    updateSize: 126_038_016
  }

  if (state === 'checking') {
    updateState.checking = true
    dialogState.value = 'checking'
    dialogVisible.value = true
  } else if (state === 'available') {
    updateState.hasUpdate = true
    updateInfo.value = previewInfo
    dialogState.value = 'available'
    dialogVisible.value = true
  } else if (state === 'downloading') {
    updateState.downloading = true
    updateState.progress = 73.4
    updateState.transferred = 92_516_352
    updateState.total = previewInfo.updateSize
    updateState.bytesPerSecond = 2_725_000
    updateState.remainingTime = '约 12 秒'
    updateInfo.value = previewInfo
    dialogState.value = 'downloading'
    dialogVisible.value = true
  } else if (state === 'downloaded') {
    updateState.downloaded = true
    updateState.progress = 100
    updateInfo.value = previewInfo
    dialogState.value = 'downloaded'
    dialogVisible.value = true
  } else if (state === 'error') {
    updateInfo.value = previewInfo
    errorInfo.value = {
      message: '更新服务暂时不可用',
      detail: '请稍后重试，或前往官网下载。',
      canRetry: true
    }
    dialogState.value = 'error'
    dialogVisible.value = true
  } else if (state === 'latest') {
    showVersionCheckFeedback('latest')
  }

  return state
}

// 窗口控制方法
const minimizeWindow = async () => {
  await window.api.invoke(IPC_WINDOW.MINIMIZE)
}

const maximizeWindow = async () => {
  const newState = await window.api.invoke(IPC_WINDOW.MAXIMIZE)
  isMaximized.value = newState
}

const closeWindow = async () => {
  await window.api.invoke(IPC_WINDOW.CLOSE)
}

// GitHub项目链接
const openGitHub = () => {
  if (appHomepage.value) {
    window.api.invoke(IPC_SHELL.OPEN_EXTERNAL, appHomepage.value)
  }
}

const openOfficialWebsite = () => {
  window.api.invoke(IPC_SHELL.OPEN_EXTERNAL, APP_WEBSITE)
}

const buildFallbackFeedbackIssue = () => {
  const appInfo = runtimeInfo.value || {}
  const homepage = (appHomepage.value || 'https://github.com/11273/QzonePhoto').replace(/\/$/, '')
  const version = appVersion.value || formatVersion(appInfo.version) || 'unknown'
  const platform = appInfo.platform || (isMac.value ? 'darwin' : 'unknown')
  const title = `[反馈][${version}][${platform}] 用户反馈`
  const body = [
    '### 反馈内容',
    '',
    '请在这里描述遇到的问题，或者想建议优化的地方。',
    '',
    '### 附带信息',
    '',
    `- 版本：${version}`,
    `- 系统：${platform}${appInfo.arch ? ` / ${appInfo.arch}` : ''}`,
    `- 安装：${appInfo.isPackaged ? '安装包' : '开发模式'}`,
    `- 页面：${window.location.hash || '#/index'}`
  ].join('\n')

  return `${homepage}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`
}

const openFeedback = async () => {
  if (!apiBaseUrl.value) {
    await window.api.invoke(IPC_SHELL.OPEN_EXTERNAL, buildFallbackFeedbackIssue())
    return
  }
  feedbackVisible.value = true
}

const refreshFeedbackUnread = createBackgroundRefresh(async () => {
  if (!apiBaseUrl.value || !window.QzoneAPI?.app?.fetchFeedbackThreads) return
  const result = await window.QzoneAPI.app.fetchFeedbackThreads({ background: true })
  feedbackUnreadCount.value = countUnreadFeedbackThreads(result?.threads || [])
})

const getNoticeStorageKey = (notice) =>
  notice?.id ? `qzone.notice.dismissed.${notice.id}.${notice.updatedAt || ''}` : ''

const isNoticeDismissed = (notice) => {
  noticeReadVersion.value
  const key = getNoticeStorageKey(notice)
  return !!key && localStorage.getItem(key) === '1'
}

const dismissNotice = (notice) => {
  if (!notice || notice.dismissible === false) return
  const key = getNoticeStorageKey(notice)
  if (key) localStorage.setItem(key, '1')
  noticeReadVersion.value += 1
}

const openNoticeCenter = async () => {
  pendingNoticeAutoOpen.value = false
  noticeVisible.value = true
  if (activeNotice.value) {
    reportAppEvent('notice_shown', { source: 'manual', target: activeNotice.value.id || '' })
  }
  await fetchAppNotice({ force: true, openWhenUnread: false })
  lastAutoOpenedNotice = getNoticeStorageKey(activeNotice.value)
}

// 系统刷新
const refreshSystem = () => {
  window.location.reload()
}

// 版本号点击事件
const handleVersionClick = async (background = false) => {
  // 如果正在下载或已下载完成，直接显示对话框
  if (updateState.downloading || updateState.downloaded) {
    if (!background) {
      showUpdateDialog()
    }
    return
  }

  if (updateState.hasUpdate) {
    silentChecking.value = false
    if (!background) {
      showUpdateDialog()
    }
  } else if (isUpdateCheckRequestPending.value || updateState.checking) {
    return
  } else {
    if (window.QzoneAPI?.update) {
      try {
        console.log(background ? '后台检查更新...' : '手动检查更新...')
        beginUpdateCheckRequest(background)
        const result = await window.QzoneAPI.update.checkForUpdates()

        // 主进程可能因开发环境跳过检查，或正在处理另一轮检查而没有发送完成事件。
        // 此时不能让标题栏保留“检查中”状态。
        if (result?.skipped || result === null) {
          updateState.checking = false
          silentChecking.value = false
          if (!background && result?.reason === 'checking') {
            showVersionCheckFeedback('slow')
          }
        }
      } catch (error) {
        console.error('检查更新失败:', error)
        updateState.checking = false
        silentChecking.value = false
        if (!background) showVersionCheckFeedback('error')
      } finally {
        finishUpdateCheckRequest()
      }
    } else {
      console.warn('更新API不可用')
      if (!background) showVersionCheckFeedback('error')
    }
  }
}

// 更新对话框方法
const showUpdateDialog = () => {
  // 根据当前状态设置对话框状态
  if (updateState.downloaded) {
    dialogState.value = 'downloaded'
  } else if (updateState.downloading) {
    dialogState.value = 'downloading'
  } else if (updateState.hasUpdate) {
    dialogState.value = 'available'
  } else if (updateState.checking) {
    dialogState.value = 'checking'
  }

  dialogVisible.value = true
}

const tryOpenPendingOverlay = () => {
  if (dialogVisible.value || noticeVisible.value) return

  if (pendingUpdateDialogOpen.value) {
    pendingUpdateDialogOpen.value = false
    showUpdateDialog()
    return
  }

  if (pendingNoticeAutoOpen.value && activeNotice.value && !isNoticeDismissed(activeNotice.value)) {
    pendingNoticeAutoOpen.value = false
    noticeVisible.value = true
  }
}

const handleBackgroundDownload = async () => {
  console.log('用户点击后台下载，开始下载更新...')
  // 隐藏对话框
  dialogVisible.value = false
}

const handleDownloadUpdate = async () => {
  try {
    console.log('用户点击立即下载，开始下载更新...')
    // 重置状态
    updateState.downloaded = false
    updateState.downloading = true
    updateState.progress = 0
    updateState.remainingTime = ''
    updateState.usingFallbackDownload = false
    dialogState.value = 'downloading'
    const result = await window.QzoneAPI.update.downloadUpdate()
    if (result?.manualDownload) {
      updateState.downloading = false
      dialogVisible.value = false
      dialogState.value = 'idle'
    }
    console.log('下载更新API调用完成')
  } catch (error) {
    console.error('下载更新失败:', error)
    updateState.downloading = false
    updateState.remainingTime = ''
    updateState.usingFallbackDownload = false
    dialogState.value = 'error'
    errorInfo.value = {
      message: error.message || '下载更新失败',
      detail: '请稍后重试，或选择其他下载方式。',
      canRetry: true
    }
  }
}

const handleInstallUpdate = async () => {
  try {
    console.log('用户点击立即重启，开始安装更新...')
    await window.QzoneAPI.update.installUpdate()
  } catch (error) {
    console.error('安装更新失败:', error)
    dialogState.value = 'error'
    errorInfo.value = {
      message: error.message || '安装更新失败',
      canRetry: false
    }
  }
}

const handleCancelUpdate = async () => {
  dialogVisible.value = false
  await cancelUpdate()
}

const handleRetryUpdate = async () => {
  if (errorInfo.value.canRetry) {
    await handleDownloadUpdate()
  }
}

const handleDismissDialog = () => {
  dialogVisible.value = false
}

// 取消更新下载
const cancelUpdate = async () => {
  try {
    await window.QzoneAPI.update.cancelDownload()
    updateState.downloading = false
    updateState.downloaded = false // 确保重置已下载状态
    updateState.progress = 0
    dialogState.value = 'available'
    updateState.progress = 0
    updateState.bytesPerSecond = 0
    updateState.transferred = 0
    updateState.total = 0
    updateState.remainingTime = ''
    updateState.usingFallbackDownload = false
  } catch (error) {
    console.error('取消更新失败:', error)
  }
}

// 监听窗口状态变化
const handleWindowMaximized = (maximized) => {
  isMaximized.value = maximized
}

// 更新事件处理
const handleUpdateChecking = () => {
  updateState.checking = true
  clearVersionCheckFeedback()
}

const handleUpdateAvailable = (info) => {
  clearUpdateCheckUiTimer()
  updateState.checking = false
  silentChecking.value = false
  clearVersionCheckFeedback()
  updateState.hasUpdate = true
  updateState.usingFallbackDownload = false
  updateInfo.value = info
  dialogState.value = 'available'

  // 自动弹出更新对话框，但避免与公告叠在一起
  if (noticeVisible.value) {
    pendingUpdateDialogOpen.value = true
  } else {
    pendingUpdateDialogOpen.value = false
    dialogVisible.value = true
  }

  console.log('发现新版本:', info)
}

const handleUpdateNotAvailable = (info) => {
  console.log('没有更新:', info)
  clearUpdateCheckUiTimer()
  const wasSilent = silentChecking.value
  updateState.checking = false
  silentChecking.value = false
  updateState.hasUpdate = false

  if (!wasSilent) showVersionCheckFeedback('latest')
  if (!dialogVisible.value) dialogState.value = 'idle'
}

const handleDownloadProgress = (progressObj) => {
  updateState.downloading = true
  updateState.downloaded = false // 重置已下载状态
  updateState.progress = progressObj.percent || 0
  updateState.bytesPerSecond = progressObj.bytesPerSecond || 0
  updateState.transferred = progressObj.transferred || 0
  updateState.total = progressObj.total || 0
  updateState.remainingTime = progressObj.remainingTime || ''
  dialogState.value = 'downloading'
}

const handleUpdateDownloadFallback = () => {
  updateState.downloading = true
  updateState.usingFallbackDownload = true
  updateState.remainingTime = ''
  dialogState.value = 'downloading'
}

const handleUpdateDownloaded = () => {
  updateState.downloading = false
  updateState.downloaded = true
  updateState.progress = 100
  updateState.hasUpdate = false
  updateState.remainingTime = ''
  updateState.usingFallbackDownload = false
  dialogState.value = 'downloaded'
  console.log('更新下载完成，等待用户确认安装')
}

const handleUpdateError = (error) => {
  clearUpdateCheckUiTimer()
  const wasChecking = updateState.checking
  const wasSilent = silentChecking.value
  updateState.checking = false
  updateState.downloading = false
  silentChecking.value = false
  updateState.progress = 0
  updateState.remainingTime = ''
  updateState.usingFallbackDownload = false
  if (wasChecking) {
    if (!wasSilent) showVersionCheckFeedback('error')
    if (!dialogVisible.value) dialogState.value = 'idle'
  } else {
    dialogState.value = 'error'
    errorInfo.value = error
  }
  console.error('更新错误:', error)
}

// 获取应用信息
const loadAppInfo = async () => {
  try {
    const response = await window.api.invoke(IPC_APP.GET_INFO)
    const appInfo = response?.data || response
    if (appInfo) {
      runtimeInfo.value = appInfo
      appDescription.value =
        appInfo.description || appInfo.appDescription || appInfo.displayName || APP_DESCRIPTION
      appVersion.value = formatVersion(appInfo.version || appInfo.appVersion)
      if (typeof appInfo.isMac === 'boolean') {
        isMac.value = appInfo.isMac
      }
      appHomepage.value = appInfo.homepage || APP_HOMEPAGE
    }
  } catch (error) {
    console.warn('获取应用信息失败:', error)
    appDescription.value = APP_DESCRIPTION
    appHomepage.value = APP_HOMEPAGE
  }
}

const loadApiConfig = async (forceRefresh = false) => {
  try {
    const result = await window.api.invoke(IPC_APP.GET_API_CONFIG, { forceRefresh })
    apiConfig.value = {
      apiBaseUrl: String(result?.apiBaseUrl || '').replace(/\/$/, ''),
      fallbackBaseUrls: Array.isArray(result?.fallbackBaseUrls) ? result.fallbackBaseUrls : [],
      version: result?.version || '',
      ttlSeconds: Number(result?.ttlSeconds || 86400),
      fetchedAt: result?.fetchedAt || '',
      remoteConfigUrl: result?.remoteConfigUrl || '',
      source: result?.source || 'unknown'
    }
  } catch (error) {
    console.warn('获取动态 API 配置失败:', error)
    apiConfig.value = {
      apiBaseUrl: '',
      fallbackBaseUrls: [],
      version: '',
      ttlSeconds: 86400,
      fetchedAt: '',
      remoteConfigUrl: '',
      source: 'error'
    }
  }
}

const fetchAppNotice = createBackgroundRefresh(
  async ({ force = false, openWhenUnread = true } = {}) => {
    if (!apiBaseUrl.value) return
    const payload = await window.QzoneAPI.app.fetchNotices({
      background: true,
      forceRefresh: force,
      page: window.location.hash || '#/index'
    })
    const nextNotices = Array.isArray(payload?.notices)
      ? payload.notices.filter((notice) => notice?.id && notice.title && notice.content)
      : []
    const currentNotice = payload?.notice

    notices.value = nextNotices.length ? nextNotices : currentNotice?.id ? [currentNotice] : []
    activeNotice.value = currentNotice?.id ? currentNotice : notices.value[0] || null

    const noticeKey = getNoticeStorageKey(activeNotice.value)
    if (
      openWhenUnread &&
      activeNotice.value &&
      !isNoticeDismissed(activeNotice.value) &&
      noticeKey !== lastAutoOpenedNotice
    ) {
      lastAutoOpenedNotice = noticeKey
      reportAppEvent('notice_shown', { source: 'auto', target: activeNotice.value.id || '' })
      if (dialogVisible.value || pendingUpdateDialogOpen.value) {
        pendingNoticeAutoOpen.value = true
      } else {
        pendingNoticeAutoOpen.value = false
        noticeVisible.value = true
      }
    }
  },
  { minIntervalMs: 5 * 60000, maxBackoffMs: 30 * 60000 }
)

const reportAppEvent = (event, properties = {}) => {
  if (!window.QzoneAPI?.app?.reportHealth) return
  window.QzoneAPI.app
    .reportHealth({
      event,
      page: window.location.hash || '#/index',
      success: true,
      properties
    })
    .catch(() => {})
}

// 清理监听器
let removeListeners = []
let resizeObserver = null
let densityFrame = 0

const measureActionDensity = () => {
  const bar = titleBarRef.value
  const left = titleLeftRef.value
  const center = titleCenterRef.value
  const right = titleRightRef.value
  if (!bar || !left || !right) return

  const sumChildrenWidth = (el) =>
    Array.from(el.children).reduce((sum, child) => {
      const style = window.getComputedStyle(child)
      if (style.display === 'none') return sum
      if (child === globalControlsMeasureRef.value) return sum
      if (child === globalControlsRef.value && globalControlsMeasureRef.value) {
        const rect = globalControlsMeasureRef.value.getBoundingClientRect()
        return (
          sum + rect.width + parseFloat(style.marginLeft || 0) + parseFloat(style.marginRight || 0)
        )
      }
      const rect = child.getBoundingClientRect()
      return (
        sum + rect.width + parseFloat(style.marginLeft || 0) + parseFloat(style.marginRight || 0)
      )
    }, 0)

  const barWidth = bar.clientWidth
  const centerWidth = center?.getBoundingClientRect().width || 0
  const leftWidth = sumChildrenWidth(left)
  const rightWidth = sumChildrenWidth(right)
  const sideLimit = Math.max(isMac.value ? 220 : 240, (barWidth - centerWidth - 64) / 2)
  compactActions.value = rightWidth > sideLimit || leftWidth > sideLimit
}

const scheduleActionDensity = async () => {
  if (densityFrame) cancelAnimationFrame(densityFrame)
  await nextTick()
  densityFrame = requestAnimationFrame(() => {
    densityFrame = 0
    measureActionDensity()
  })
}

const clearInitialTitlebarFocus = async () => {
  await nextTick()
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || !titleBarRef.value?.contains(active)) return
  if (active.matches('button, [role="button"]')) {
    active.blur()
  }
}

onMounted(async () => {
  // 获取应用信息
  await Promise.all([loadAppInfo(), loadApiConfig()])
  fetchAppNotice()
  refreshFeedbackUnread()
  feedbackUnreadTimer = window.setInterval(
    () => {
      refreshFeedbackUnread()
      fetchAppNotice()
    },
    5 * 60 * 1000
  )
  scheduleActionDensity()
  clearInitialTitlebarFocus()
  // 获取初始窗口状态
  try {
    isMaximized.value = await window.api.invoke(IPC_WINDOW.IS_MAXIMIZED)
  } catch (error) {
    console.warn('获取窗口状态失败:', error)
  }
  // 监听窗口状态变化
  removeListeners.push(window.api.on(IPC_WINDOW.MAXIMIZED, handleWindowMaximized))
  const handleWindowFocus = () => {
    refreshFeedbackUnread()
    fetchAppNotice()
  }
  window.addEventListener('focus', handleWindowFocus)
  removeListeners.push(() => window.removeEventListener('focus', handleWindowFocus))
  resizeObserver = new ResizeObserver(() => scheduleActionDensity())
  if (titleBarRef.value) resizeObserver.observe(titleBarRef.value)
  // 监听更新相关事件
  if (window.QzoneAPI?.update) {
    removeListeners.push(
      window.QzoneAPI.update.onUpdateChecking(handleUpdateChecking),
      window.QzoneAPI.update.onUpdateAvailable(handleUpdateAvailable),
      window.QzoneAPI.update.onUpdateNotAvailable(handleUpdateNotAvailable),
      window.QzoneAPI.update.onDownloadProgress(handleDownloadProgress),
      window.QzoneAPI.update.onUpdateDownloadFallback?.(handleUpdateDownloadFallback),
      window.QzoneAPI.update.onUpdateDownloaded(handleUpdateDownloaded),
      window.QzoneAPI.update.onUpdateError(handleUpdateError)
    )
  }

  if (import.meta.env.DEV) {
    window.__QZONEPHOTO_UPDATE_PREVIEW__ = applyDevUpdatePreview
    const previewState = String(import.meta.env.VITE_QZONEPHOTO_UPDATE_PREVIEW || '').trim()
    if (previewState) applyDevUpdatePreview(previewState)
  }

  handleVersionClick(true)
})

onUnmounted(() => {
  privacyPress.cancel()
  if (feedbackUnreadTimer) {
    window.clearInterval(feedbackUnreadTimer)
    feedbackUnreadTimer = null
  }
  clearVersionCheckFeedback()
  clearUpdateCheckUiTimer()
  if (densityFrame) cancelAnimationFrame(densityFrame)
  resizeObserver?.disconnect?.()
  // 移除所有监听器
  removeListeners.forEach((remove) => remove && remove())

  if (import.meta.env.DEV && window.__QZONEPHOTO_UPDATE_PREVIEW__ === applyDevUpdatePreview) {
    delete window.__QZONEPHOTO_UPDATE_PREVIEW__
  }
})

watch(
  [
    isLoggedIn,
    showNoticeEntry,
    appVersion,
    appDescription,
    appHomepage,
    versionChipText,
    showInlineDownloadProgress,
    progressText
  ],
  () => {
    scheduleActionDensity()
  },
  { flush: 'post' }
)

watch([dialogVisible, noticeVisible], () => {
  if (!dialogVisible.value && !noticeVisible.value) {
    tryOpenPendingOverlay()
  }
})
</script>

<style scoped>
.custom-title-bar {
  display: grid;
  /*
   * 两侧命令区以自身内容作为最小宽度，再平分其余空间。
   * 这样版本检查等短暂状态可以自然向右展开，不会因左右列被压缩而截断；
   * 同时中间标题仍维持在窗口的视觉中心。
   */
  grid-template-columns: minmax(max-content, 1fr) auto minmax(max-content, 1fr);
  column-gap: 10px;
  align-items: center;
  height: 36px;
  color: var(--theme-text-primary);
  font-size: 13px;
  user-select: none;
  position: relative;
  flex-shrink: 0;
}

.drag-region {
  -webkit-app-region: drag;
}

.no-drag {
  -webkit-app-region: no-drag;
}

/* 左侧区域 */
.title-bar-left {
  grid-column: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 12px;
  flex: 1;
  flex-shrink: 0;
  min-width: 0;
  z-index: 2;
  /* 更新状态应优先完整显示；中间标题在空间不足时可以让位。 */
  overflow: visible;
}

.is-mac .title-bar-left {
  padding-left: 0;
}

.mac-traffic-lights-space {
  width: 78px; /* 精确匹配Mac系统按钮区域 */
  height: 100%;
  flex-shrink: 0;
  display: flex;
  align-items: center;
}

.title-github-btn {
  appearance: none;
  border: 1px solid transparent;
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 28px;
  color: var(--theme-text-secondary);
  background: transparent;
  cursor: pointer;
  transition:
    background-color 0.18s var(--ds-ease-soft),
    border-color 0.18s var(--ds-ease-soft),
    color 0.18s var(--ds-ease-soft);
}

.title-github-btn:hover {
  color: var(--theme-text-primary);
  background: var(--theme-surface-hover);
  border-color: var(--theme-border-subtle);
}

.title-github-btn :deep(.github-action-icon) {
  transition: transform 0.18s var(--ds-ease-soft);
}

.title-github-btn:hover :deep(.github-action-icon) {
  transform: translateY(-1px);
}

.title-github-btn:focus,
.title-feedback-btn:focus,
.title-bar-button:focus {
  outline: none;
}

.title-github-btn:focus-visible,
.title-feedback-btn:focus-visible,
.title-bar-button:focus-visible {
  outline: none;
  border-color: var(--theme-brand-border);
  box-shadow: 0 0 0 2px var(--theme-focus-ring);
}

.version-container:focus-visible,
.global-controls :deep(.el-button:focus-visible) {
  outline: 2px solid var(--theme-focus);
  outline-offset: 2px;
}

.title-side-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}

.version-download-group {
  display: flex;
  align-items: center;
  min-width: max-content;
  flex: 0 0 auto;
}

.title-feedback-btn {
  position: relative;
  appearance: none;
  border: 1px solid transparent;
  height: 24px;
  padding: 0 6px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  color: var(--theme-text-muted);
  background: transparent;
  cursor: pointer;
  transition:
    background-color 0.18s var(--ds-ease-soft),
    border-color 0.18s var(--ds-ease-soft),
    color 0.18s var(--ds-ease-soft);
}

.title-feedback-btn:hover {
  color: var(--theme-text-primary);
  background: var(--theme-surface-hover);
  border-color: var(--theme-border-subtle);
}

.feedback-text {
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0;
}

.feedback-unread-badge {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 7px;
  height: 7px;
  background: var(--theme-danger);
  border-radius: 50%;
  box-shadow: 0 0 0 2px var(--theme-surface-overlay);
  pointer-events: none;
}

.app-logo {
  display: flex;
  align-items: center;
  justify-content: center;
  /* 品牌 Logo 是不可主题化资产：保持官方颜色，不跟随节日主题或状态色。 */
  color: var(--brand-logo-color);
  filter: var(--brand-logo-shadow);
}

/* 中间标题区域：不抢占左右命令区空间 */
.title-bar-center {
  grid-column: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-width: 0;
  max-width: min(360px, 34vw);
  pointer-events: none;
}

.title-content {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: center;
  max-width: 100%;
  min-width: 0;
  pointer-events: auto;
}

.title-home-link {
  appearance: none;
  position: relative;
  min-width: 0;
  margin: 0;
  padding: 3px 5px;
  border: 0;
  border-radius: 0;
  color: inherit;
  background: transparent;
  font: inherit;
  cursor: pointer;
}

.title-home-link::after {
  content: '';
  position: absolute;
  left: 50%;
  bottom: 0;
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: var(--theme-focus);
  opacity: 0;
  transform: translate(-50%, 2px) scale(0.6);
  transition:
    opacity var(--theme-duration-fast) var(--theme-ease),
    transform var(--theme-duration-fast) var(--theme-ease);
}

.title-home-link:hover::after {
  opacity: 0.32;
}

.title-home-link:focus,
.title-home-link:focus-visible {
  outline: none;
  box-shadow: none;
  background: transparent;
}

.title-home-link:focus-visible::after {
  opacity: 1;
  transform: translate(-50%, 2px) scale(1);
}

.app-title {
  font-weight: 600;
  font-size: 14px;
  color: var(--theme-text-primary);
  text-shadow: 0 1px 3px color-mix(in srgb, var(--theme-canvas) 75%, transparent);
  max-width: min(320px, 28vw);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 右侧区域 */
.title-bar-right {
  grid-column: 3;
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  flex-shrink: 0;
  justify-content: flex-end;
  min-width: 0;
  z-index: 2;
}

.global-controls {
  display: flex;
  align-items: center;
  height: 32px;
  padding: 0;
  gap: 4px;
  margin-right: 8px;
  border: none;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.global-controls-measure {
  position: absolute;
  right: 0;
  top: 0;
  z-index: -1;
  margin: 0;
  visibility: hidden;
  opacity: 0;
  pointer-events: none;
}

.measure-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 26px;
  padding: 0 8px;
  border-radius: 8px;
  color: var(--theme-text-secondary);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
}

.measure-icon {
  width: 14px;
  height: 14px;
  flex: 0 0 14px;
}

.global-controls :deep(.el-button > span) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  line-height: 1;
}

.global-controls :deep(.el-button + .el-button) {
  margin-left: 0;
}

.global-privacy-btn,
.global-refresh-btn,
.global-feedback-btn,
.global-notice-btn,
.global-github-btn {
  color: var(--theme-text-secondary);
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  transition:
    color var(--theme-duration-fast) var(--theme-ease),
    background-color var(--theme-duration-fast) var(--theme-ease),
    border-color var(--theme-duration-fast) var(--theme-ease),
    box-shadow var(--theme-duration-fast) var(--theme-ease);
  height: 28px;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  line-height: 1;

  &.global-feedback-btn {
    position: relative;
  }

  &:deep(.el-icon) {
    width: 14px;
    height: 14px;
    margin: 0;
    flex: 0 0 14px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  &:deep(.refresh-icon) {
    font-size: 14px;
    color: var(--theme-text-muted);
    transition: color var(--theme-duration-fast) var(--theme-ease);
  }

  &:deep(.feedback-icon) {
    font-size: 14px;
    color: var(--theme-text-muted);
    transition: color var(--theme-duration-fast) var(--theme-ease);
  }

  &:deep(.github-action-icon) {
    color: var(--theme-text-secondary);
    transition: color var(--theme-duration-fast) var(--theme-ease);
  }

  .notice-icon-wrap {
    position: relative;
    display: inline-flex;
    width: 14px;
    height: 14px;
    flex: 0 0 14px;
    align-items: center;
    justify-content: center;
    color: var(--theme-text-muted);
    transition: color var(--theme-duration-fast) var(--theme-ease);
  }

  .notice-icon {
    width: 14px;
    height: 14px;
    display: block;
  }

  .notice-dot {
    position: absolute;
    right: -1px;
    top: -1px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--theme-danger);
    box-shadow: 0 0 0 2px var(--theme-surface-overlay);
  }

  &:hover {
    background: var(--theme-surface-hover);
    border-color: var(--theme-border-subtle);
    color: var(--theme-text-primary);
    transform: none;
    box-shadow: inset 0 1px 0 var(--theme-border-subtle);

    &:deep(.refresh-icon) {
      color: var(--theme-text-primary);
    }

    &:deep(.feedback-icon) {
      color: var(--theme-info-text);
    }

    .notice-icon-wrap {
      color: var(--theme-warning);
    }

    &:deep(.github-action-icon) {
      color: var(--theme-text-primary);
      transform: translateY(-1px);
    }
  }

  &:active {
    transform: translateY(0);
  }
}

.global-github-btn {
  width: 30px;
  padding: 0;
}

.global-privacy-btn {
  cursor: pointer;

  &:deep(.privacy-icon) {
    font-size: 14px;
    cursor: pointer;
  }

  &:not(.el-button--warning) {
    color: var(--theme-text-secondary);
    background: transparent;
    border-color: transparent;

    &:deep(.privacy-icon) {
      color: var(--theme-text-muted);
    }

    &:hover {
      background: var(--theme-surface-hover);
      border-color: var(--theme-border-subtle);
      color: var(--theme-text-primary);

      &:deep(.privacy-icon) {
        color: var(--theme-text-primary);
      }
    }
  }

  &.el-button--warning {
    color: var(--theme-warning-text);
    background: transparent;
    border-color: transparent;

    &:deep(.privacy-icon) {
      color: var(--theme-warning);
    }

    &:hover {
      background: var(--theme-warning-soft);
      border-color: var(--theme-warning-border);
      color: var(--theme-text-primary);

      &:deep(.privacy-icon) {
        color: var(--theme-warning-text);
      }
    }
  }
}

.global-controls .global-privacy-btn:not(.el-button--warning).el-button.is-text,
.global-controls .global-privacy-btn:not(.el-button--warning) .privacy-text {
  color: var(--theme-text-secondary);
}

.global-controls :deep(.privacy-text) {
  margin: 0;
  max-width: 66px;
  overflow: hidden;
  font-size: 12px;
  font-weight: 500;
  line-height: 15px;
  white-space: nowrap;
  cursor: pointer;
  opacity: 1;
  transition:
    max-width 0.22s ease,
    opacity 0.18s ease,
    margin 0.22s ease;
}

.window-controls {
  display: flex;
  align-items: center;
  gap: 1px;
  position: relative;
  margin-left: 4px;
  padding-left: 10px;
}

.window-controls::before {
  content: '';
  position: absolute;
  left: 1px;
  top: 8px;
  bottom: 8px;
  width: 1px;
  background: var(--theme-border-subtle);
}

.custom-title-bar:not(.is-mac) {
  .title-bar-left {
    padding-left: 8px;
    gap: 4px;
  }

  .title-bar-right {
    grid-column: 3;
    gap: 6px;
  }

  .title-github-btn {
    width: 24px;
    height: 24px;
    flex-basis: 24px;
    border-radius: 8px;
  }

  .version-container {
    width: auto;
    min-width: 0;
    flex-basis: auto;
    justify-content: flex-start;
    padding: 0 5px 0 2px;
  }

  .version-container.downloading,
  .version-container.downloaded {
    width: clamp(160px, 21vw, 214px);
    min-width: clamp(160px, 21vw, 214px);
    flex-basis: clamp(160px, 21vw, 214px);
    padding: 3px 7px 3px 8px;
  }

  .app-version {
    justify-content: flex-start;
    min-width: 0;
    font-size: 10.5px;
  }
}

.custom-title-bar.is-compact-actions {
  .global-controls {
    margin-right: 6px;
  }

  .global-privacy-btn,
  .global-refresh-btn,
  .global-feedback-btn,
  .global-notice-btn,
  .global-github-btn {
    width: 26px;
    padding: 0;

    &:hover {
      transform: none;
    }
  }

  .global-controls :deep(.privacy-text) {
    max-width: 0;
    margin-left: -4px;
    opacity: 0;
  }
}

@media (max-width: 1360px) {
  .custom-title-bar:not(.is-mac) {
    .title-bar-center {
      max-width: min(320px, 30vw);
    }
  }
}

@media (max-width: 980px) {
  .custom-title-bar:not(.is-mac) {
    .global-controls {
      margin-right: 6px;
    }

    .global-privacy-btn,
    .global-refresh-btn,
    .global-feedback-btn,
    .global-notice-btn,
    .global-github-btn {
      width: 26px;
      padding: 0;
    }

    .global-controls :deep(.privacy-text) {
      max-width: 0;
      margin-left: -4px;
      opacity: 0;
    }
  }
}

@media (max-width: 1160px) {
  .custom-title-bar.is-mac {
    .title-bar-center {
      max-width: min(300px, 30vw);
    }
  }
}

@media (max-width: 980px) {
  .custom-title-bar.is-mac {
    .global-controls {
      margin-right: 6px;
    }

    .global-privacy-btn,
    .global-refresh-btn,
    .global-feedback-btn,
    .global-notice-btn,
    .global-github-btn {
      width: 26px;
      padding: 0;
    }

    .global-controls :deep(.privacy-text) {
      max-width: 0;
      margin-left: -4px;
      opacity: 0;
    }
  }
}

@media (max-width: 1040px) {
  .custom-title-bar:not(.is-mac) {
    .title-bar-center {
      max-width: min(260px, 28vw);
    }
  }
}

.title-bar-button {
  width: 46px;
  height: 32px; /* 匹配新的标题栏高度 */
  border: none;
  background: transparent;
  color: var(--theme-text-secondary);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
  border-radius: 4px;
}

.title-bar-button:hover {
  background-color: var(--theme-surface-hover);
  color: var(--theme-text-primary);
}

.title-bar-button.close:hover {
  background-color: var(--theme-danger);
  color: var(--theme-text-inverse);
}

.title-bar-button svg {
  opacity: 0.8;
}

.title-bar-button:hover svg {
  opacity: 1;
}

/* 版本号更新提示样式 */
.version-container {
  appearance: none;
  border: 1px solid transparent;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0;
  height: 20px;
  width: auto;
  min-width: 0;
  flex: 0 0 auto;
  position: relative;
  cursor: pointer;
  transition:
    background-color 0.18s var(--ds-ease-soft),
    border-color 0.18s var(--ds-ease-soft);
  padding: 0 6px;
  border-radius: 7px;
  background: transparent;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  color: var(--ds-text-secondary);
  font: inherit;
  overflow: visible;
  box-shadow: none;
}

.version-container.downloading,
.version-container.downloaded {
  min-width: clamp(166px, 19vw, 222px);
  width: clamp(166px, 19vw, 222px);
  flex-basis: clamp(166px, 19vw, 222px);
  height: 26px;
  justify-content: flex-start;
  padding: 3px 8px 3px 9px;
  border-radius: 10px;
  background: var(--theme-surface-soft);
  border-color: var(--theme-border-subtle);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  box-shadow: inset 0 1px 0 var(--theme-border-subtle);
}

.app-version-content {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: max-content;
  flex: 0 0 auto;
}

.app-version-content.checking {
  gap: 5px;
}

.version-check-feedback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: max-content;
  flex: 0 0 auto;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.version-check-feedback svg {
  width: 12px;
  height: 12px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}

.version-check-feedback.is-success {
  color: var(--ds-state-success);
  text-shadow: 0 0 8px var(--theme-success-soft);
}

.version-check-feedback.is-info {
  color: var(--theme-info-text);
}

.version-check-feedback.is-error {
  color: var(--ds-state-error);
}

.version-container:hover {
  background: transparent;
  border-color: transparent;
}

.version-container.checking {
  background: transparent;
  border-color: transparent;
}

.version-container.has-update {
  border-color: transparent;
  background: transparent;
}

.version-container.downloading {
  background: var(--theme-surface-hover);
  border-color: var(--theme-border-subtle);
}

.version-container.downloaded {
  background: var(--theme-success-soft);
  border-color: var(--theme-success-border);
}

.version-update-block {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 3px;
  width: 100%;
  min-width: 0;
}

.version-update-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 7px;
  width: 100%;
  min-width: 0;
}

.version-update-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  flex: 1;
}

.version-update-title {
  min-width: 0;
  font-size: 10px;
  font-weight: 600;
  color: var(--theme-text-primary);
  line-height: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.version-update-actions {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  flex: 0 0 auto;
}

.version-update-detail {
  min-width: 0;
  max-width: 84px;
  font-size: 9px;
  font-weight: 400;
  color: var(--theme-text-muted);
  line-height: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.version-progress-track {
  width: 100%;
  min-width: 0;
}

.version-progress-track:deep(.progress-container) {
  gap: 0;
  width: 100%;
}

.version-progress-track:deep(.progress-bar) {
  height: 2px !important;
  border-radius: 999px;
  background: var(--theme-border);
}

.version-progress-track:deep(.progress-fill) {
  border-radius: 999px;
  background: linear-gradient(90deg, var(--theme-brand), var(--theme-brand-accent)) !important;
  box-shadow: 0 0 6px var(--theme-brand-border);
  transition: width 0.2s linear !important;
}

.version-progress-cancel {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--theme-text-subtle);
  cursor: pointer;
  flex: 0 0 14px;
  transition:
    color 0.18s var(--ds-ease-soft),
    transform 0.18s var(--ds-ease-soft);
}

.version-progress-cancel:hover {
  color: var(--theme-text-secondary);
  transform: scale(1.02);
}

.version-progress-cancel :deep(svg) {
  width: 9px;
  height: 9px;
}

.app-version {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  font-size: 11px;
  color: var(--theme-text-muted);
  font-weight: 600;
  transition:
    color 0.18s var(--ds-ease-soft),
    text-shadow 0.18s var(--ds-ease-soft),
    opacity 0.18s var(--ds-ease-soft);
  letter-spacing: 0;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  text-align: center;
  white-space: nowrap;
}

.app-version.has-update {
  color: var(--ds-state-success);
  text-shadow: 0 0 8px var(--theme-success-soft);
}

.app-version.checking {
  color: var(--ds-state-info);
  text-shadow: 0 0 8px var(--theme-info-soft);
}

.checking-indicator {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 12px;
  height: 12px;
  pointer-events: none;
  flex: 0 0 12px;
}

.inline-checking-indicator {
  width: 11px;
  height: 11px;
  flex-basis: 11px;
}

@media (max-width: 760px) {
  .title-bar-center {
    display: none;
  }

  .title-bar-left {
    grid-column: 1 / 3;
  }
}

.checking-spinner {
  width: 9px;
  height: 9px;
  border: 1.5px solid var(--theme-info-border);
  border-top: 1.5px solid var(--ds-state-info);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

.update-dot {
  display: inline-flex;
  flex: 0 0 6px;
  width: 6px;
  height: 6px;
  margin-left: 1px;
  background: var(--theme-success);
  border-radius: 50%;
  box-shadow:
    0 0 0 2px var(--theme-success-soft),
    0 0 6px var(--theme-success-border);
  animation: pulse-dot 2s ease-in-out infinite;
}

@keyframes pulse-dot {
  0%,
  100% {
    transform: scale(1);
    opacity: 1;
  }
  50% {
    transform: scale(1.14);
    opacity: 0.8;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

/* 过渡动画 */
.version-feedback-enter-active,
.version-feedback-leave-active {
  transition:
    opacity 160ms var(--ds-ease-soft),
    transform 160ms var(--ds-ease-soft);
}

.version-feedback-enter-from,
.version-feedback-leave-to {
  opacity: 0;
  transform: translateY(2px);
}

.fade-enter-active,
.fade-leave-active {
  transition: all 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: scale(0.8);
}

.version-progress-expand-enter-active,
.version-progress-expand-leave-active {
  transition:
    opacity 0.22s var(--ds-ease-soft),
    transform 0.22s var(--ds-ease-soft),
    max-width 0.22s var(--ds-ease-soft);
  transform-origin: left center;
  overflow: hidden;
}

.version-progress-expand-enter-from,
.version-progress-expand-leave-to {
  opacity: 0;
  transform: translateX(-8px) scaleX(0.96);
  max-width: 0;
}

.version-progress-expand-enter-to,
.version-progress-expand-leave-from {
  opacity: 1;
  transform: translateX(0) scaleX(1);
  max-width: 260px;
}

.fade-enter-active,
.fade-leave-active {
  transition: all 0.3s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateX(10px);
}
</style>
