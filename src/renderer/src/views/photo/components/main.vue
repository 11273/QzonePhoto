<template>
  <div class="photo-main" :class="{ 'is-marquee-selecting': marquee.active }">
    <Top
      ref="topRef"
      :dialog-mode="props.dialogMode"
      :group-mode="!!groupAlbum"
      @enter-friend="emit('enter-friend', $event)"
    />

    <div v-if="currentAlbum && filterOpen" class="album-filters">
      <select v-if="groupAlbum" v-model="uploadOwner" aria-label="按上传人筛选">
        <option value="">全部上传人</option>
        <option :value="groupAccount">
          {{ uploadOwner === groupAccount ? '仅我的上传' : '只看我上传的' }}
        </option>
        <option v-for="[id, name] in uploaders" :key="id" :value="id">
          {{ qzoneLabel(name) }}
        </option>
      </select>
      <select
        v-if="groupAlbum && (uploadBatchId || availableBatches.size)"
        v-model="uploadBatchId"
        aria-label="上传批次"
      >
        <option value="">全部批次</option>
        <option
          v-if="groupAlbum.filterBatch && !availableBatches.has(groupAlbum.filterBatch)"
          :value="groupAlbum.filterBatch"
        >
          这次上传
        </option>
        <option v-for="[id, label] in availableBatches" :key="id" :value="id">{{ label }}</option>
      </select>
      <select v-if="!groupAlbum" v-model="byShot" aria-label="时间依据" @change="albumDate = ''">
        <option :value="false">上传时间</option>
        <option :value="true">拍摄时间</option>
      </select>
      <select v-model="albumDate" aria-label="按年月筛选">
        <option value="">全部日期</option>
        <option v-if="groupAlbum?.filterDay" :value="groupAlbum.filterDay">
          {{ groupAlbum.filterDay }}
        </option>
        <option v-for="d in albumMonths" :key="d" :value="d">
          {{ d === 'unknown' ? '时间未知' : d }}
        </option>
      </select>
      <span
        >{{ photoList.length }} 项{{
          hasMore
            ? ' · ' + ((filterActive || byShot) && !photoPartialState ? '整理中' : '已加载')
            : ''
        }}</span
      >
      <button type="button" @click="resetAlbumFilters">
        {{
          groupAlbum && uploadOwner === groupAccount && !albumDate && !uploadBatchId
            ? '显示全部上传人'
            : '清除筛选'
        }}
      </button>
    </div>
    <!-- 照片网格区域 -->
    <div ref="photoContainerRef" class="photo-container">
      <LoadingState v-if="loading" text="正在加载照片..." />

      <template v-else-if="!currentAlbum">
        <LoadingState
          v-if="albumPlaceholderState.status === ALBUM_LOAD_STATUS.LOADING"
          text="正在读取相册..."
        />
        <EmptyState
          v-else
          class="album-collection-state"
          :class="`is-${albumPlaceholderState.status}`"
          :icon="albumStateIcon"
          :title="albumPlaceholderState.title"
          :description="albumPlaceholderState.description"
          :semantic-role="albumStateIsError ? 'alert' : 'status'"
          :aria-live="albumStateIsError ? 'assertive' : 'polite'"
        >
          <el-button
            v-if="albumPlaceholderState.retryable"
            type="primary"
            plain
            @click="emit('retry-albums')"
          >
            重新加载
          </el-button>
        </EmptyState>
      </template>

      <EmptyState
        v-else-if="photoLoadState && photoGroups.length === 0"
        class="album-collection-state"
        :class="`is-${photoLoadState.status}`"
        :icon="photoLoadStateIcon"
        :title="photoLoadState.title"
        :description="photoLoadState.description"
        :semantic-role="photoStateIsError ? 'alert' : 'status'"
        :aria-live="photoStateIsError ? 'assertive' : 'polite'"
      >
        <el-button
          v-if="photoLoadState.retryable"
          type="primary"
          plain
          @click="refreshCurrentAlbum"
        >
          重新加载
        </el-button>
      </EmptyState>
      <EmptyState
        v-else-if="photoGroups.length === 0 && !hasMore && total === 0"
        :icon="Inbox"
        :title="isFriendContext ? '没有可见照片' : '相册为空'"
        :description="
          isFriendContext
            ? '当前账号没有读取到可见照片；相册可能为空，也可能受 QQ 空间可见范围限制。'
            : '这个相册还没有照片。'
        "
      />
      <el-scrollbar v-else ref="scrollbarRef" class="h-full" @scroll="handleScroll">
        <EmptyState
          v-if="filterActive && !photoList.length && !hasMore && !photoPartialState"
          title="没有匹配的照片"
          :description="groupAlbum ? '可切换上传人或清除筛选' : '请更换日期或清除筛选'"
        />
        <!-- 按日期分组的照片 -->
        <div ref="photoTimelineRef" class="photo-timeline" @pointerdown="handleMarqueePointerDown">
          <SpringGridSnow
            v-if="activeThemeId === 'spring-festival-dark'"
            :count="photoList.length"
            :size="photoSize"
            grouped
          />
          <div v-for="group in photoGroups" :key="group.date" class="date-group">
            <!-- 日期标题 -->
            <div class="date-header">
              <div class="date-info">
                <h3 class="date-title">{{ group.dateDisplay }}</h3>
                <span class="photo-count">{{ group.photos.length }} 张照片</span>
              </div>
              <div class="date-actions">
                <el-button
                  size="small"
                  :type="isDateSelected(group) ? 'primary' : 'default'"
                  @click="toggleDateSelection(group)"
                >
                  {{ isDateSelected(group) ? '取消全选' : '全选日期' }}
                </el-button>
              </div>
            </div>

            <!-- 照片网格 -->
            <div class="photo-grid" :class="`size-${photoSize}`">
              <div
                v-for="(photo, index) in group.photos"
                :key="photo.lloc || index"
                class="photo-item"
                :data-photo-key="photoSelectionKey(photo)"
                :class="{
                  selected: selectedPhotos.has(photoSelectionKey(photo)),
                  'privacy-mode': privacyStore.privacyMode,
                  'is-previewing': hoverPreviewKey === photoMediaKey(photo),
                  'is-preview-ready': hoverPreviewReady && hoverPreviewKey === photoMediaKey(photo)
                }"
                @mouseenter="schedulePhotoHoverPreview(photo)"
                @mouseleave="stopPhotoHoverPreview(photo)"
              >
                <button
                  type="button"
                  class="photo-preview-trigger"
                  aria-keyshortcuts="Space"
                  :aria-label="`${isVideoPhoto(photo) ? '播放视频' : '查看图片'}${photo.name ? `：${photo.name}` : ''}；按空格${
                    selectedPhotos.has(photoSelectionKey(photo)) ? '取消选择' : '选择'
                  }`"
                  @click="handlePhotoClick(photo, $event, index)"
                  @keydown.space.prevent.stop="selectPhoto(photo)"
                >
                  <div class="photo-wrapper">
                    <el-image
                      :src="photoCoverSource(photo)"
                      fit="cover"
                      class="photo-image"
                      lazy
                      alt=""
                      aria-hidden="true"
                    >
                      <template #error>
                        <div class="image-error" title="图片地址可能已失效，或当前账号没有查看权限">
                          <el-icon><Picture /></el-icon>
                          <span>图片不可用</span>
                        </div>
                      </template>
                      <template #placeholder>
                        <div class="image-loading">
                          <el-icon class="loading-icon"><Loading /></el-icon>
                        </div>
                      </template>
                    </el-image>

                    <video
                      v-if="hoverPreviewKey === photoMediaKey(photo)"
                      :ref="setPhotoHoverVideoRef"
                      class="photo-hover-preview"
                      :class="{ 'is-ready': hoverPreviewReady }"
                      muted
                      loop
                      playsinline
                      preload="none"
                      aria-hidden="true"
                    ></video>

                    <div
                      v-if="hoverPreviewKey === photoMediaKey(photo) && hoverPreviewLoading"
                      class="photo-preview-loading"
                      aria-hidden="true"
                    >
                      <el-icon class="is-loading"><Loading /></el-icon>
                    </div>

                    <div
                      v-if="hoverPreviewKey === photoMediaKey(photo) && hoverPreviewReady"
                      class="photo-preview-status"
                      role="status"
                      aria-label="正在静音预览"
                    >
                      <VolumeX :size="12" />
                    </div>

                    <div
                      v-if="hoverPreviewKey === photoMediaKey(photo) && hoverPreviewReady"
                      class="photo-preview-progress"
                      aria-hidden="true"
                    >
                      <span :style="{ width: `${hoverPreviewProgress}%` }"></span>
                    </div>

                    <!-- 隐私模式遮罩 -->
                    <div v-if="privacyStore.privacyMode" class="privacy-overlay">
                      <el-icon class="privacy-icon"><Hide /></el-icon>
                      <div class="privacy-text">隐私保护</div>
                    </div>

                    <!-- 视频图标 -->
                    <span
                      v-if="isVideoPhoto(photo) && hoverPreviewKey !== photoMediaKey(photo)"
                      class="video-badge"
                    >
                      <el-icon><VideoPlay /></el-icon>
                    </span>

                    <!-- 照片信息覆盖层 -->
                    <div class="photo-overlay">
                      <div class="photo-info">
                        <span class="photo-time">{{ formatTime(photo.modifytime) }}</span>
                      </div>
                    </div>
                  </div>
                </button>

                <GroupIdentity
                  v-if="groupAlbum && photo.owner && !privacyStore.privacyMode"
                  class="photo-uploader"
                  :uin="photo.owner"
                  :name="photo.ownername"
                  :size="18"
                  @enter="emit('enter-friend', $event)"
                />
                <button
                  type="button"
                  class="selection-checkbox"
                  tabindex="-1"
                  :class="{
                    checked: selectedPhotos.has(photoSelectionKey(photo))
                  }"
                  :aria-pressed="selectedPhotos.has(photoSelectionKey(photo))"
                  :aria-label="
                    selectedPhotos.has(photoSelectionKey(photo))
                      ? '取消选择当前媒体'
                      : '选择当前媒体'
                  "
                  :title="selectedPhotos.has(photoSelectionKey(photo)) ? '取消选择' : '选择'"
                  @click.stop="selectPhoto(photo)"
                >
                  <el-icon
                    v-if="selectedPhotos.has(photoSelectionKey(photo))"
                    class="selected-icon"
                  >
                    <Check />
                  </el-icon>
                </button>
              </div>
            </div>
          </div>

          <!-- 加载更多指示器 -->
          <div v-if="loadingMore" class="loading-more">
            <el-icon class="loading-icon"><Loading /></el-icon>
            <span>正在加载更多...</span>
          </div>

          <ContentPartialNotice
            v-else-if="photoPartialState && photoList.length > 0"
            :state="photoPartialState"
            title="这个相册只显示了已经读取的照片"
            @retry="loadMorePhotos"
          />

          <!-- 没有更多数据提示 -->
          <div v-else-if="!hasMore && (photoList.length > 0 || total > 0)" class="no-more">
            <span>
              已加载 {{ photoList.length }} / {{ total || photoList.length }} 张照片
              <template v-if="photoRestrictionMessage && total && photoList.length < total">
                （{{ photoRestrictionMessage }}）
              </template>
              <template v-else-if="skippedPhotoCount > 0">
                （其中 {{ skippedPhotoCount }} 张未返回可用地址或仅返回占位图，已跳过）
              </template>
              <template v-else-if="total && photoList.length < total">
                （其余照片当前不可读取）
              </template>
            </span>
          </div>

          <!-- 加载触发器 -->
          <div v-if="hasMore && !loading" ref="loadMoreTrigger" class="load-more-trigger">
            <div class="trigger-content">{{ hasMore ? '继续滚动加载更多...' : '' }}</div>
          </div>
        </div>
      </el-scrollbar>

      <div
        v-if="marquee.active"
        class="selection-marquee"
        :style="marqueeStyle"
        aria-hidden="true"
      ></div>
    </div>

    <!-- 底部悬浮工具栏 -->
    <Transition name="toolbar" appear>
      <div v-if="selectedPhotos.size > 0" class="floating-toolbar">
        <div class="toolbar-content">
          <span class="selected-count">已选择 {{ selectedPhotos.size }} 张照片</span>
          <div class="toolbar-actions">
            <el-button size="small" @click="clearSelection">取消选择</el-button>
            <el-tooltip
              content="仅复制图片链接，不会下载图片。链接是否可在网页中打开取决于 QQ 空间权限和链接有效期。"
              placement="top"
            >
              <el-button
                size="small"
                :disabled="selectedImageLinks.length === 0"
                @click="copySelectedImageLinks"
              >
                复制链接
              </el-button>
            </el-tooltip>
            <el-button
              v-if="!isFriendContext && !groupAlbum"
              size="small"
              type="danger"
              @click="deleteSelected"
              >删除选中</el-button
            >
            <el-button size="small" type="primary" @click="downloadSelected">下载选中</el-button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 媒体预览（图片+视频混合，沉浸式） -->
    <MediaPreview
      :visible="previewVisible"
      :items="previewItems"
      :initial-index="previewIndex"
      :has-more="hasMore"
      :load-more="handlePreviewLoadMore"
      :resolve-item="resolvePreviewItem"
      :download-item="downloadPreviewItem"
      :selectable="true"
      :is-item-selected="isPreviewItemSelected"
      @update:visible="previewVisible = $event"
      @toggle-select="handlePreviewToggleSelect"
    />

    <!-- 相册访问验证弹窗 -->
    <el-dialog
      v-model="accessDialogVisible"
      :show-close="false"
      :close-on-click-modal="false"
      :close-on-press-escape="true"
      width="380px"
      class="album-access-dialog ds-dialog"
      modal-class="ds-dialog-overlay"
      align-center
      @close="handleAccessCancel"
    >
      <div class="access-dialog-content">
        <div class="access-icon">
          <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect
              x="8"
              y="20"
              width="32"
              height="24"
              rx="4"
              stroke="currentColor"
              stroke-width="2.5"
              fill="none"
            />
            <path
              d="M16 20V14a8 8 0 1 1 16 0v6"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              fill="none"
            />
            <circle cx="24" cy="32" r="3" fill="currentColor" />
            <path d="M24 35v3" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
          </svg>
        </div>
        <h3 class="access-title">
          {{ accessDialogData.isQuestion ? '请回答问题' : '请输入密码' }}
        </h3>
        <p v-if="accessDialogData.isQuestion" class="access-desc">
          主人提问：<strong>{{ accessDialogData.question }}</strong>
        </p>
        <p v-else class="access-desc">该相册需要输入密码才能访问</p>
        <el-input
          ref="accessInputRef"
          v-model="accessDialogData.inputValue"
          :placeholder="accessDialogData.isQuestion ? '请输入答案' : '请输入密码'"
          :type="accessDialogData.isQuestion ? 'text' : 'password'"
          :show-password="!accessDialogData.isQuestion"
          size="large"
          class="access-input"
          @keyup.enter="handleAccessConfirm"
        />
        <p v-if="accessDialogData.error" class="access-error">{{ accessDialogData.error }}</p>
        <div class="access-actions">
          <el-button class="access-btn cancel-btn" @click="handleAccessCancel">取消</el-button>
          <el-button
            type="primary"
            :loading="accessDialogData.loading"
            class="access-btn confirm-btn"
            @click="handleAccessConfirm"
            >确定</el-button
          >
        </div>
      </div>
    </el-dialog>

    <!-- 视频预览已整合到 MediaPreview 中 -->
  </div>
</template>

<script setup>
import { qzoneLabel } from '@shared/qzone-text.mjs'
import { photoDay, photoTimestamp, matchesPhoto } from '@shared/album-filters.mjs'
import GroupIdentity from './group-identity.vue'
import { createGroupPhotoReader } from '@shared/group-space'
import { resolveVideoDownloadSource } from '@shared/video-download-source.mjs'
import { ref, computed, provide, inject, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useUserStore } from '@renderer/store/user.store'
import { useDownloadStore } from '@renderer/store/download.store'
import { usePrivacyStore } from '@renderer/store/privacy.store'
import { Loading, Picture, VideoPlay, Check, Hide } from '@element-plus/icons-vue'
import { ImageOff, Inbox, ShieldX, TriangleAlert, VolumeX } from '@lucide/vue'
import { ElLoading, ElMessage, ElMessageBox, ElNotification } from 'element-plus'
import LoadingState from '@renderer/components/LoadingState/index.vue'
import EmptyState from '@renderer/components/EmptyState/index.vue'
import MediaPreview from '@renderer/components/MediaPreview/index.vue'
import ContentPartialNotice from '@renderer/components/ContentPartialNotice/index.vue'
import Top from './top.vue'
import { generateUniqueAlbumName } from '@renderer/utils'
import {
  createPaginationGuard,
  isNearScrollEnd,
  retryPageRequest
} from '@renderer/utils/paginationGuard'
import { findCachedFeedMetadata } from '@renderer/utils/feed-description-cache'
import { resolveQzoneHostUin, resolveSelfQzoneUin } from '@renderer/utils/qzone-identity'
import {
  batchSummaryText,
  batchTaskIds,
  finishDownloadBatch,
  openDownloadBatchOptions
} from '@renderer/utils/downloadBatch'
import { ALBUM_LOAD_STATUS, createAlbumLoadState } from '@shared/album-load-state'
import { CONTENT_LOAD_STATUS, classifyContentLoadFailure } from '@shared/content-load-state'
import { toIpcSafeValue } from '@shared/ipc-payload'
import { normalizeAlbumPrivacy, normalizePhotoDeleteItem } from '@shared/photo-delete'
import {
  isHlsVideoSource,
  resolveVideoCoverSource,
  resolveVideoPlaybackSource
} from '@renderer/utils/video-playback.mjs'
import { buildMediaDetailRows } from '@renderer/utils/mediaDetails'
import Hls from 'hls.js'

const props = defineProps({
  groupAlbum: { type: Object, default: null },
  albumLoadState: {
    type: Object,
    default: () => createAlbumLoadState()
  },
  dialogMode: {
    type: Boolean,
    default: false
  }
})
const emit = defineEmits(['retry-albums', 'group-info', 'enter-friend'])

const userStore = useUserStore()
const downloadStore = useDownloadStore()

const activeThemeId = inject('activeThemeId', null)
// 支持好友相册查看：通过 inject 接收外部 hostUin 覆盖
const hostUinOverride = inject('hostUinOverride', null)
const effectiveHostUin = computed(() => resolveQzoneHostUin(hostUinOverride?.value, userStore))
// 好友上下文时跳过鉴权检查（避免好友相册权限码被误判为登录过期）
const isFriendContext = computed(() => !props.groupAlbum && !!hostUinOverride?.value)
const friendMeta = computed(() => (isFriendContext.value ? { skipAuthCheck: true } : {}))
const albumLoadState = computed(() => props.albumLoadState || createAlbumLoadState())
const albumPlaceholderState = computed(() =>
  albumLoadState.value.status === ALBUM_LOAD_STATUS.READY
    ? createAlbumLoadState()
    : albumLoadState.value
)
const albumStateIsError = computed(
  () => albumPlaceholderState.value.status === ALBUM_LOAD_STATUS.ERROR
)
const albumStateIcon = computed(() => {
  if (albumPlaceholderState.value.status === ALBUM_LOAD_STATUS.FORBIDDEN) return ShieldX
  if (albumPlaceholderState.value.status === ALBUM_LOAD_STATUS.ERROR) return TriangleAlert
  if (albumPlaceholderState.value.status === ALBUM_LOAD_STATUS.EMPTY) return ImageOff
  return Picture
})
const photoLoadState = ref(null)
const photoPartialState = ref(null)
const photoRestrictionMessage = ref('')
const skippedPhotoCount = ref(0)
const photoLoadStateIcon = computed(() =>
  photoLoadState.value?.status === CONTENT_LOAD_STATUS.FORBIDDEN ? ShieldX : TriangleAlert
)
const photoStateIsError = computed(() => photoLoadState.value?.status === CONTENT_LOAD_STATUS.ERROR)
const privacyStore = usePrivacyStore()
const loading = ref(false)
const loadingMore = ref(false)
const isScrollLoading = ref(false) // 简单布尔锁

// 引用Top组件
const topRef = ref(null)

// 滚动容器引用
const scrollbarRef = ref(null)
const photoContainerRef = ref(null)
const photoTimelineRef = ref(null)
const loadMoreTrigger = ref(null)
let observer = null

// 滚动状态
const lastScrollTop = ref(0)
const scrollThreshold = 50 // 滚动阈值，超过这个值才触发收缩
const isCollapsing = ref(false) // 是否正在收缩/展开动画中
let scrollTimer = null // 滚动防抖定时器

// 相册和照片数据
const currentAlbum = ref(null)
const syncCurrentAlbumTotal = (value) => {
  const parsed = Number(value)
  if (currentAlbum.value && Number.isFinite(parsed) && parsed >= 0) {
    currentAlbum.value.total = parsed
  }
}
const hasMore = ref(true)
const albumRows = ref([])
const uploadOwner = ref('')
const uploadBatchId = ref(props.groupAlbum?.filterBatch || '')
const albumDate = ref(props.groupAlbum?.filterDay || '')
const byShot = ref(false)
const filterOpen = ref(!!(uploadBatchId.value || albumDate.value))
const filterActive = computed(() =>
  Boolean(uploadOwner.value || uploadBatchId.value || albumDate.value)
)
const resetAlbumFilters = () => {
  uploadOwner.value = ''
  uploadBatchId.value = ''
  albumDate.value = ''
  byShot.value = false
}
provide('toggleAlbumFilter', () => {
  filterOpen.value = !filterOpen.value
  if (!filterOpen.value) resetAlbumFilters()
})
const uploaders = computed(() => {
  const map = new Map()
  for (const p of albumRows.value)
    if (p.owner && p.owner !== groupAccount && !map.has(p.owner))
      map.set(p.owner, (!privacyStore.privacyMode && p.ownername) || '成员 ' + (map.size + 1))
  return map
})
const availableBatches = computed(() => {
  const map = new Map()
  for (const p of albumRows.value) {
    if (!p.batchId || p.batchId === '0' || map.has(p.batchId)) continue
    map.set(
      p.batchId,
      (p.batchId === props.groupAlbum?.filterBatch ? '这次上传' : '批次 ' + (map.size + 1)) +
        ' · ' +
        (photoDay(photoTimestamp(p)) || '时间未知')
    )
  }
  return map
})
const albumMonths = computed(() => {
  const months = new Set()
  for (const p of albumRows.value) {
    const day = photoDay(photoTimestamp(p, byShot.value))
    months.add(day ? day.slice(0, 7) : 'unknown')
    if (day) months.add(day.slice(0, 4))
  }
  return [...months].sort().reverse()
})
const photoList = computed(() => {
  const options = {
    owner: uploadOwner.value,
    batch: uploadBatchId.value,
    date: albumDate.value,
    shot: byShot.value
  }
  const photos = filterActive.value
    ? albumRows.value.filter((p) => matchesPhoto(p, options))
    : albumRows.value
  if (byShot.value)
    return [...photos].sort((a, b) => photoTimestamp(b, true) - photoTimestamp(a, true))
  return photos
})
provide('photoFilterActive', filterActive)
watch([albumDate, byShot, uploadOwner, uploadBatchId], () => {
  selectedPhotos.value.clear()
  scrollbarRef.value?.setScrollTop(0)
})
watch(
  () => currentAlbum.value?.id,
  (id, old) => {
    if (old && id !== old) {
      resetAlbumFilters()
      filterOpen.value = false
    }
  }
)
watch(
  [
    () => filterActive.value || byShot.value,
    loading,
    isScrollLoading,
    hasMore,
    photoPartialState,
    () => albumRows.value.length
  ],
  ([active, busy, scrolling, more, partial, count]) => {
    if (active && !busy && !scrolling && more && !partial && count) void loadMorePhotos()
  },
  { flush: 'post' }
)

// 选择状态
const selectedPhotos = ref(new Set())
const photoSelectionKey = (photo) =>
  String(photo?.lloc || `${photo?.id}_${photo?.name}_${photo?.modifytime}`)

const isVideoPhoto = (photo) =>
  photo?.is_video === true || photo?.is_video === 1 || photo?.is_video === '1'

const isCopyableImageUrl = (value) => {
  if (typeof value !== 'string' || !value.trim()) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

const selectedImageLinks = computed(() => {
  const links = new Set()
  photoList.value.forEach((photo) => {
    const photoKey = photoSelectionKey(photo)
    const isVideo = isVideoPhoto(photo)
    const url = photo.raw || photo.url || ''
    if (selectedPhotos.value.has(photoKey) && !isVideo && isCopyableImageUrl(url)) {
      links.add(url)
    }
  })
  return [...links]
})

// 照片尺寸配置
const photoSize = ref('mini')

// 分页状态
const currentPageStart = ref(0)
const pageSize = ref(100)
const total = ref(0)

const pageGuard = createPaginationGuard({ cooldownMs: 1500, maxFailures: 3 })

// 媒体预览（图片+视频混合）
const previewVisible = ref(false)
const previewIndex = ref(0)
const previewItems = ref([])
// 视频播放信息缓存：picKey -> 已验证的播放地址与封面（避免悬停、点开重复请求）
const videoUrlCache = ref(new Map())
const hoverPreviewKey = ref('')
const hoverPreviewReady = ref(false)
const hoverPreviewLoading = ref(false)
const hoverPreviewProgress = ref(0)
const photoHoverVideoRef = ref(null)
let photoHoverPreviewTimer = null
let photoHoverRequestId = 0
let photoPreviewHls = null

// 取消标志 - 添加到组件顶部
const cancelFlags = ref(new Map()) // 存储每个相册的取消标志

// 简易 MD5 实现（相册问题/密码验证使用）
const simpleMD5 = (string) => {
  function md5cycle(x, k) {
    let a = x[0],
      b = x[1],
      c = x[2],
      d = x[3]
    a = ff(a, b, c, d, k[0], 7, -680876936)
    d = ff(d, a, b, c, k[1], 12, -389564586)
    c = ff(c, d, a, b, k[2], 17, 606105819)
    b = ff(b, c, d, a, k[3], 22, -1044525330)
    a = ff(a, b, c, d, k[4], 7, -176418897)
    d = ff(d, a, b, c, k[5], 12, 1200080426)
    c = ff(c, d, a, b, k[6], 17, -1473231341)
    b = ff(b, c, d, a, k[7], 22, -45705983)
    a = ff(a, b, c, d, k[8], 7, 1770035416)
    d = ff(d, a, b, c, k[9], 12, -1958414417)
    c = ff(c, d, a, b, k[10], 17, -42063)
    b = ff(b, c, d, a, k[11], 22, -1990404162)
    a = ff(a, b, c, d, k[12], 7, 1804603682)
    d = ff(d, a, b, c, k[13], 12, -40341101)
    c = ff(c, d, a, b, k[14], 17, -1502002290)
    b = ff(b, c, d, a, k[15], 22, 1236535329)
    a = gg(a, b, c, d, k[1], 5, -165796510)
    d = gg(d, a, b, c, k[6], 9, -1069501632)
    c = gg(c, d, a, b, k[11], 14, 643717713)
    b = gg(b, c, d, a, k[0], 20, -373897302)
    a = gg(a, b, c, d, k[5], 5, -701558691)
    d = gg(d, a, b, c, k[10], 9, 38016083)
    c = gg(c, d, a, b, k[15], 14, -660478335)
    b = gg(b, c, d, a, k[4], 20, -405537848)
    a = gg(a, b, c, d, k[9], 5, 568446438)
    d = gg(d, a, b, c, k[14], 9, -1019803690)
    c = gg(c, d, a, b, k[3], 14, -187363961)
    b = gg(b, c, d, a, k[8], 20, 1163531501)
    a = gg(a, b, c, d, k[13], 5, -1444681467)
    d = gg(d, a, b, c, k[2], 9, -51403784)
    c = gg(c, d, a, b, k[7], 14, 1735328473)
    b = gg(b, c, d, a, k[12], 20, -1926607734)
    a = hh(a, b, c, d, k[5], 4, -378558)
    d = hh(d, a, b, c, k[8], 11, -2022574463)
    c = hh(c, d, a, b, k[11], 16, 1839030562)
    b = hh(b, c, d, a, k[14], 23, -35309556)
    a = hh(a, b, c, d, k[1], 4, -1530992060)
    d = hh(d, a, b, c, k[4], 11, 1272893353)
    c = hh(c, d, a, b, k[7], 16, -155497632)
    b = hh(b, c, d, a, k[10], 23, -1094730640)
    a = hh(a, b, c, d, k[13], 4, 681279174)
    d = hh(d, a, b, c, k[0], 11, -358537222)
    c = hh(c, d, a, b, k[3], 16, -722521979)
    b = hh(b, c, d, a, k[6], 23, 76029189)
    a = hh(a, b, c, d, k[9], 4, -640364487)
    d = hh(d, a, b, c, k[12], 11, -421815835)
    c = hh(c, d, a, b, k[15], 16, 530742520)
    b = hh(b, c, d, a, k[2], 23, -995338651)
    a = ii(a, b, c, d, k[0], 6, -198630844)
    d = ii(d, a, b, c, k[7], 10, 1126891415)
    c = ii(c, d, a, b, k[14], 15, -1416354905)
    b = ii(b, c, d, a, k[5], 21, -57434055)
    a = ii(a, b, c, d, k[12], 6, 1700485571)
    d = ii(d, a, b, c, k[3], 10, -1894986606)
    c = ii(c, d, a, b, k[10], 15, -1051523)
    b = ii(b, c, d, a, k[1], 21, -2054922799)
    a = ii(a, b, c, d, k[8], 6, 1873313359)
    d = ii(d, a, b, c, k[15], 10, -30611744)
    c = ii(c, d, a, b, k[6], 15, -1560198380)
    b = ii(b, c, d, a, k[13], 21, 1309151649)
    a = ii(a, b, c, d, k[4], 6, -145523070)
    d = ii(d, a, b, c, k[11], 10, -1120210379)
    c = ii(c, d, a, b, k[2], 15, 718787259)
    b = ii(b, c, d, a, k[9], 21, -343485551)
    x[0] = add32(a, x[0])
    x[1] = add32(b, x[1])
    x[2] = add32(c, x[2])
    x[3] = add32(d, x[3])
  }
  function cmn(q, a, b, x, s, t) {
    a = add32(add32(a, q), add32(x, t))
    return add32((a << s) | (a >>> (32 - s)), b)
  }
  function ff(a, b, c, d, x, s, t) {
    return cmn((b & c) | (~b & d), a, b, x, s, t)
  }
  function gg(a, b, c, d, x, s, t) {
    return cmn((b & d) | (c & ~d), a, b, x, s, t)
  }
  function hh(a, b, c, d, x, s, t) {
    return cmn(b ^ c ^ d, a, b, x, s, t)
  }
  function ii(a, b, c, d, x, s, t) {
    return cmn(c ^ (b | ~d), a, b, x, s, t)
  }
  function md5blk(s) {
    const md5blks = []
    for (let i = 0; i < 64; i += 4)
      md5blks[i >> 2] =
        s.charCodeAt(i) +
        (s.charCodeAt(i + 1) << 8) +
        (s.charCodeAt(i + 2) << 16) +
        (s.charCodeAt(i + 3) << 24)
    return md5blks
  }
  function add32(a, b) {
    return (a + b) & 0xffffffff
  }
  function rhex(n) {
    let s = ''
    for (let j = 0; j < 4; j++)
      s +=
        ('0' + ((n >> (j * 8 + 4)) & 0x0f).toString(16)).slice(-1) +
        ('0' + ((n >> (j * 8)) & 0x0f).toString(16)).slice(-1)
    return s
  }
  function hex(x) {
    for (let i = 0; i < x.length; i++) x[i] = rhex(x[i])
    return x.join('')
  }
  function md5str(s) {
    let n = s.length
    const state = [1732584193, -271733879, -1732584194, 271733878]
    let i
    for (i = 64; i <= n; i += 64) md5cycle(state, md5blk(s.substring(i - 64, i)))
    s = s.substring(i - 64)
    const tail = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    for (i = 0; i < s.length; i++) tail[i >> 2] |= s.charCodeAt(i) << ((i % 4) << 3)
    tail[i >> 2] |= 0x80 << ((i % 4) << 3)
    if (i > 55) {
      md5cycle(state, tail)
      for (i = 0; i < 16; i++) tail[i] = 0
    }
    tail[14] = n * 8
    md5cycle(state, tail)
    return hex(state)
  }
  return md5str(string)
}

// 当前相册的访问凭证（答案/密码）
const albumAccessToken = ref(null) // { question, answer }

const groupAccount = props.groupAlbum && resolveSelfQzoneUin(userStore)
const checkGroupAccount = () => {
  if (!groupAccount || resolveSelfQzoneUin(userStore) !== groupAccount)
    throw new Error('账号已切换，请重新打开群相册')
}
const makeGroupReader = () =>
  props.groupAlbum &&
  createGroupPhotoReader(props.groupAlbum, (page) => {
    checkGroupAccount()
    return window.QzoneAPI.getGroupPage(page)
  })
const groupReader = makeGroupReader()
const fetchPhotosByTopicId = async (
  topicId,
  pageStart = 0,
  pageNum = 100,
  readGroup = groupReader
) => {
  const data = {
    hostUin: effectiveHostUin.value,
    topicId: topicId,
    pageStart: pageStart,
    pageNum: pageNum
  }

  // 附加问题/答案参数（用于 priv=5 和 priv=2 的相册）
  if (albumAccessToken.value) {
    data.question = albumAccessToken.value.question
    data.answer = albumAccessToken.value.answer
  }

  try {
    const response = readGroup
      ? await readGroup(pageStart)
      : await window.QzoneAPI.getPhotoByTopicId(data, friendMeta.value)

    // 标准化响应数据处理 - 修正：成功状态码是 0 而不是 200
    if (response?.code === 0 && response?.data) {
      const responseData = response.data
      if (readGroup && readGroup === groupReader && pageStart === 0 && responseData.albumInfo)
        emit('group-info', responseData.albumInfo)
      const photos = Array.isArray(responseData.photoList) ? responseData.photoList : []
      const responseTotal = Number(responseData.totalInAlbum)
      const fallbackTotal = Number(currentAlbum.value?.total)
      const total =
        Number.isFinite(responseTotal) && responseTotal >= 0
          ? responseTotal
          : Number.isFinite(fallbackTotal) && fallbackTotal > 0
            ? fallbackTotal
            : 0
      const nextPageStartValue = Number(responseData.nextPageStart)
      const nextPageStart =
        Number.isFinite(nextPageStartValue) && nextPageStartValue >= pageStart
          ? nextPageStartValue
          : pageStart + pageNum
      const responseHasMore =
        typeof responseData.hasMore === 'boolean'
          ? responseData.hasMore
          : total > 0
            ? nextPageStart < total
            : nextPageStart > pageStart
      const hasMore = responseHasMore
      const skippedCount = Number.isFinite(responseData.skippedCount)
        ? responseData.skippedCount
        : 0
      const requestedCount = Number.isFinite(responseData.requestedCount)
        ? responseData.requestedCount
        : pageNum
      const restrictionMessage = String(
        responseData.protectContent || responseData.protect_content || ''
      ).trim()

      return {
        success: true,
        photos: photos,
        total: total,
        hasMore: hasMore,
        nextPageStart,
        skippedCount,
        requestedCount,
        restrictionMessage,
        message: response.message || ''
      }
    }

    // 权限错误特殊处理
    if (response?.code === -10805) {
      return {
        success: false,
        photos: [],
        total: 0,
        hasMore: false,
        nextPageStart: pageStart,
        skippedCount: 0,
        requestedCount: pageNum,
        error: '回答错误',
        code: -10805
      }
    }

    return {
      success: false,
      photos: [],
      total: 0,
      hasMore: false,
      nextPageStart: pageStart,
      skippedCount: 0,
      requestedCount: pageNum,
      error: response?.message || 'QQ 空间没有返回照片数据',
      code: response?.code
    }
  } catch (error) {
    console.error('API 调用失败:', error)
    return {
      success: false,
      photos: [],
      total: 0,
      hasMore: false,
      nextPageStart: pageStart,
      skippedCount: 0,
      requestedCount: pageNum,
      error: error.message || '网络请求失败'
    }
  }
}

// 注释：fetchAllPhotosFromAlbum 函数已被 fetchAllPhotosFromAlbumWithCancel 替代

// 清理照片数据的公共函数
const cleanPhotoData = (photos) => {
  return photos.map((photo) => {
    const mediaMetadata = props.groupAlbum
      ? null
      : findCachedFeedMetadata(effectiveHostUin.value, photo)
    return {
      id: photo.id,
      name: photo.name,
      url: photo.url,
      pre: photo.pre,
      raw: photo.raw,
      ...(isVideoPhoto(photo) && { video_download_url: resolveVideoDownloadSource(photo) }),
      lloc: photo.lloc,
      modifytime: photo.modifytime,
      uploadtime: photo.uploadtime,
      uploadTime: photo.uploadTime,
      rawshoottime: photo.rawshoottime,
      shoottime: photo.shoottime,
      exif: photo.exif,
      is_video: photo.is_video,
      // QQ 空间照片列表的真实字节数字段是 photocubage；部分接口才返回 size。
      size: Number(photo.size || photo.photocubage) || 0,
      photocubage: Number(photo.photocubage || photo.size) || 0,
      desc: photo.desc || '',
      poiName: photo.poiName || '',
      width: Number(photo.width) || 0,
      height: Number(photo.height) || 0,
      batchId: photo.batchId || photo.batch_id || '',
      // forum 在不同接口里可能是评论数量，也可能是包含 total/num 的对象。
      forum: photo.forum ?? 0,
      commentNum: Number(photo.commentNum || photo.commentnum) || 0,
      praiseNum: Number(photo.praiseNum || photo.likeCount) || 0,
      viewCount: Number(photo.viewCount || photo.visitCount) || 0,
      sloc: photo.sloc || '',
      owner: photo.owner || '',
      ownername: photo.ownername || '',
      platformId: photo.platformId,
      platformSubId: photo.platformSubId,
      browser: photo.browser,
      cameratype: photo.cameratype || '',
      phototype: photo.phototype,
      picrefer: photo.picrefer,
      picmark_flag: photo.picmark_flag,
      tag: photo.tag || '',
      cp_flag: photo.cp_flag,
      cp_x: photo.cp_x,
      cp_y: photo.cp_y,
      origin: photo.origin,
      origin_url: photo.origin_url || '',
      origin_upload: photo.origin_upload,
      raw_upload: photo.raw_upload,
      shorturl: photo.shorturl || '',
      yurl: photo.yurl,
      metadataDescription: mediaMetadata?.description || '',
      mediaMetadata,
      // 保留关键字段
      picKey: photo.picKey
    }
  })
}

// 群空间可能只提供视频封面，不能向个人相册查询详情或把封面当视频保存。
const downloadablePhotos = (photos) =>
  props.groupAlbum
    ? photos.filter((p) => (isVideoPhoto(p) ? p.video_download_url : p.url || p.raw))
    : photos

// 添加下载任务的公共函数 - 优化批量添加体验
const addDownloadTask = async (albumData) => {
  try {
    // 确保传递用户信息，好友模式下附带 friendUin
    if (props.groupAlbum) checkGroupAccount()
    const enrichedAlbumData = toIpcSafeValue({
      ...albumData,
      ...(props.groupAlbum ? { groupId: props.groupAlbum.groupId } : {}),
      uin: resolveSelfQzoneUin(userStore) || 'unknown',
      p_skey: userStore.PSkey || null,
      ...(isFriendContext.value ? { friendUin: hostUinOverride.value } : {})
    })

    // 如果照片数量很多，显示提示
    const photoCount = enrichedAlbumData.photos?.length || 0
    if (photoCount > 100) {
      const loadingInstance = ElLoading.service({
        lock: true,
        text: `正在添加 ${photoCount} 个下载任务，请稍候...`,
        background: 'var(--theme-backdrop)'
      })

      try {
        const result = await window.QzoneAPI.download.addAlbum(enrichedAlbumData)
        loadingInstance.close()
        return { success: true, result }
      } catch (error) {
        loadingInstance.close()
        throw error
      }
    } else {
      const result = await window.QzoneAPI.download.addAlbum(enrichedAlbumData)
      return { success: true, result }
    }
  } catch (error) {
    console.error('添加下载任务失败:', error)
    return { success: false, error: error.message || '添加下载任务失败' }
  }
}

let albumVersion = 0
function beginAlbumRead() {
  isScrollLoading.value = false
  loadingMore.value = false
  pageGuard.reset()
  return ++albumVersion
}

// 无限滚动加载更多照片
const loadMorePhotos = async () => {
  if (loading.value || isScrollLoading.value || !currentAlbum.value || !hasMore.value) {
    return
  }

  const version = albumVersion
  const requestedPageSize = pageSize.value
  const pageStart = currentPageStart.value
  const pageKey = `${currentAlbum.value.id}:${pageStart}:${requestedPageSize}`
  if (!pageGuard.canLoad(pageKey)) return

  isScrollLoading.value = true
  loadingMore.value = true

  try {
    const result = await fetchPhotosByTopicId(currentAlbum.value.id, pageStart, requestedPageSize)
    if (version !== albumVersion) return

    if (result.success) {
      if (result.restrictionMessage) photoRestrictionMessage.value = result.restrictionMessage
      skippedPhotoCount.value += result.skippedCount
      if (pageGuard.isStalled(pageStart, result.nextPageStart) && result.hasMore) {
        console.warn('加载更多照片游标未推进，停止继续加载', {
          albumId: currentAlbum.value.id,
          pageStart,
          nextPageStart: result.nextPageStart
        })
        hasMore.value = false
        photoPartialState.value = classifyContentLoadFailure(
          { message: 'QQ 空间返回的照片分页数据不完整，分页位置没有继续推进' },
          { label: '后续照片', friendMode: isFriendContext.value }
        )
        return
      }

      currentPageStart.value = result.nextPageStart

      // 过滤重复照片（根据 lloc 或组合键）
      const existingKeys = new Set(albumRows.value.map(photoSelectionKey))

      const newPhotos = result.photos.filter((photo) => {
        const key = photoSelectionKey(photo)
        return !existingKeys.has(key)
      })

      if (newPhotos.length > 0) {
        albumRows.value.push(...newPhotos)
      }

      // 更新总数
      total.value = result.total
      syncCurrentAlbumTotal(total.value)

      hasMore.value = result.hasMore
      photoPartialState.value = null
      pageGuard.succeed()
    } else {
      console.error('加载失败:', result.error)
      const failureState = classifyContentLoadFailure(
        { code: result.code, message: result.error },
        { label: '照片', friendMode: isFriendContext.value }
      )
      if (!failureState.retryable) {
        hasMore.value = false
      } else {
        pageGuard.fail(pageKey)
        hasMore.value = true
      }
      photoPartialState.value = failureState
      ElMessage({
        type: failureState.status === CONTENT_LOAD_STATUS.FORBIDDEN ? 'warning' : 'error',
        message: failureState.description,
        grouping: true
      })
    }
  } catch (error) {
    if (version !== albumVersion) return
    console.error('加载更多照片失败:', error)
    const failureState = classifyContentLoadFailure(error, {
      label: '照片',
      friendMode: isFriendContext.value
    })
    ElMessage({
      type: failureState.status === CONTENT_LOAD_STATUS.FORBIDDEN ? 'warning' : 'error',
      message: failureState.description,
      grouping: true
    })
    photoPartialState.value = failureState
    if (failureState.retryable) {
      pageGuard.fail(pageKey)
      hasMore.value = true
    } else {
      hasMore.value = false
    }
  } finally {
    if (version === albumVersion) {
      loadingMore.value = false
      setTimeout(() => {
        if (version === albumVersion) isScrollLoading.value = false
      }, 300)
    }
  }
}

// 处理滚动事件
const handleScroll = () => {
  // 获取滚动元素和滚动位置
  const scrollElement =
    scrollbarRef.value?.wrapRef || scrollbarRef.value?.$el?.querySelector('.el-scrollbar__wrap')
  if (!scrollElement) return

  const scrollTop = scrollElement.scrollTop || 0

  if (
    isNearScrollEnd(scrollElement, 140) &&
    hasMore.value &&
    !loading.value &&
    !loadingMore.value &&
    !isScrollLoading.value
  ) {
    loadMorePhotos()
  }

  if (!topRef.value || !topRef.value.setCollapsed || isCollapsing.value) return

  // 检查内容高度是否足够滚动（避免内容少时抖动）
  const scrollHeight = scrollElement.scrollHeight
  const clientHeight = scrollElement.clientHeight
  const hasEnoughContent = scrollHeight > clientHeight + 150 // 至少需要150px的额外内容才允许收缩

  // 清除之前的防抖定时器
  if (scrollTimer) {
    clearTimeout(scrollTimer)
  }

  // 防抖处理，避免频繁切换
  scrollTimer = setTimeout(() => {
    // 如果正在动画中，跳过
    if (isCollapsing.value) return

    const shouldCollapse = scrollTop > scrollThreshold
    const shouldExpand = scrollTop <= scrollThreshold
    const isScrollingDown = scrollTop > lastScrollTop.value

    // 判断滚动方向
    if (isScrollingDown) {
      // 向下滚动（内容向上移动）
      if (shouldCollapse && hasEnoughContent) {
        // 只有在有足够内容时才收缩
        isCollapsing.value = true
        topRef.value.setCollapsed(true)
        // 动画结束后解锁（200ms是CSS transition时间）
        setTimeout(() => {
          isCollapsing.value = false
        }, 220)
      }
    } else {
      // 向上滚动（内容向下移动）或到达顶部
      if (shouldExpand) {
        isCollapsing.value = true
        topRef.value.setCollapsed(false)
        // 动画结束后解锁
        setTimeout(() => {
          isCollapsing.value = false
        }, 220)
      }
    }

    lastScrollTop.value = scrollTop
  }, 100) // 100ms防抖延迟，减少频繁触发
}

// 监听当前相册变化
watch(currentAlbum, async (newAlbum) => {
  const version = beginAlbumRead()
  stopPhotoHoverPreview()
  if (!newAlbum) {
    loading.value = false
    albumRows.value = []
    photoLoadState.value = null
    photoPartialState.value = null
    total.value = 0
    hasMore.value = true
    currentPageStart.value = 0
    pageGuard.reset()
    return
  }

  // 先断开观察器
  if (observer) {
    observer.disconnect()
    observer = null
  }

  // 重置状态
  loading.value = true
  albumRows.value = []
  photoLoadState.value = null
  photoPartialState.value = null
  photoRestrictionMessage.value = ''
  skippedPhotoCount.value = 0
  selectedPhotos.value.clear()
  hasMore.value = true
  currentPageStart.value = 0
  pageGuard.reset()
  lastScrollTop.value = 0 // 重置滚动位置
  isCollapsing.value = false // 重置收缩状态

  // 清除滚动防抖定时器
  if (scrollTimer) {
    clearTimeout(scrollTimer)
    scrollTimer = null
  }

  // 重置顶部展开状态
  if (topRef.value && topRef.value.setCollapsed) {
    topRef.value.setCollapsed(false)
  }

  try {
    const result = await fetchPhotosByTopicId(newAlbum.id, 0, pageSize.value)
    if (version !== albumVersion) return

    if (result.success) {
      photoLoadState.value = null
      photoRestrictionMessage.value = result.restrictionMessage
      skippedPhotoCount.value = result.skippedCount
      albumRows.value = result.photos
      total.value = result.total
      syncCurrentAlbumTotal(total.value)
      currentPageStart.value = result.nextPageStart
      hasMore.value = result.hasMore
    } else {
      console.error('加载相册失败:', result.error)

      // 回答错误时，提示重新输入
      if (!props.groupAlbum && result.code === -10805 && currentAlbum.value) {
        albumAccessToken.value = null
        accessDialogData.value.error = '回答错误，请重试'
        const answered = await promptAlbumAccess(currentAlbum.value)
        if (version !== albumVersion) return
        if (answered) {
          const retry = await fetchPhotosByTopicId(newAlbum.id, 0, pageSize.value)
          if (version !== albumVersion) return
          if (retry.success) {
            photoLoadState.value = null
            photoRestrictionMessage.value = retry.restrictionMessage
            skippedPhotoCount.value = retry.skippedCount
            albumRows.value = retry.photos
            total.value = retry.total
            syncCurrentAlbumTotal(total.value)
            currentPageStart.value = retry.nextPageStart
            hasMore.value = retry.hasMore
          } else if (retry.code === -10805) {
            ElMessage.error('回答错误')
            currentAlbum.value = null
          } else {
            hasMore.value = false
            total.value = 0
            photoLoadState.value = classifyContentLoadFailure(
              { code: retry.code, message: retry.error },
              { label: '这个相册', friendMode: isFriendContext.value }
            )
          }
        } else {
          currentAlbum.value = null
        }
      } else {
        hasMore.value = false
        total.value = 0
        photoLoadState.value = classifyContentLoadFailure(
          { code: result.code, message: result.error },
          { label: '这个相册', friendMode: isFriendContext.value }
        )
      }
    }
  } catch (error) {
    if (version !== albumVersion) return
    console.error('加载相册照片失败:', error)

    hasMore.value = false
    total.value = 0
    photoLoadState.value = classifyContentLoadFailure(error, {
      label: '这个相册',
      friendMode: isFriendContext.value
    })
  } finally {
    if (version === albumVersion) {
      loading.value = false
      nextTick(() => {
        if (version === albumVersion) setupIntersectionObserver()
      })
    }
  }
})

// 下载当前相册所有照片
const downloadCurrentAlbum = async () => {
  if (filterActive.value) {
    if (hasMore.value || photoPartialState.value) {
      ElMessage.info('筛选尚未完成，可勾选已显示的照片下载')
      return
    }
    selectedPhotos.value = new Set(photoList.value.map(photoSelectionKey))
    return downloadSelected()
  }
  if (!currentAlbum.value) {
    ElMessage.warning('请先选择相册')
    return
  }

  const albumId = currentAlbum.value.id

  // 检查是否已经在下载或获取中
  if (downloadStore.isAlbumDownloading(albumId) || downloadStore.isAlbumFetching(albumId)) {
    ElMessage.warning('该相册正在下载中')
    return
  }

  const downloadBatch = await openDownloadBatchOptions({
    label: `相册：${currentAlbum.value.name || '未命名相册'}`,
    sourceType: 'album'
  })
  if (!downloadBatch) return
  let batchFinished = false

  // 重置取消标志
  cancelFlags.value.set(albumId, false)

  try {
    // 开始获取，设置预计总数
    downloadStore.startAlbumFetch(albumId, currentAlbum.value.total || 0)
    downloadStore.setAlbumFetching(albumId, true)

    // 流式获取照片并添加到下载队列
    const allPhotos = []
    let totalAddedTasks = 0

    await fetchAndAddPhotosStream(
      currentAlbum.value,
      albumId,
      (fetchedPhotos, totalFetched, processedCount) => {
        // 更新获取进度
        downloadStore.updateFetchProgress(albumId, processedCount)

        // 累计所有照片用于最终统计
        allPhotos.push(...fetchedPhotos)
        totalAddedTasks = totalFetched
      },
      downloadBatch
    )

    // 检查是否被取消
    if (cancelFlags.value.get(albumId)) {
      downloadStore.setAlbumFetching(albumId, false)
      downloadStore.cancelAlbumDownload(albumId)

      ElMessage.info('已取消获取相册照片')
      await finishDownloadBatch(downloadBatch, true)
      batchFinished = true
      return
    }

    // 获取完成
    downloadStore.setAlbumFetching(albumId, false)

    const batchSummary = await finishDownloadBatch(downloadBatch)
    batchFinished = true
    totalAddedTasks = batchSummary?.task_count || totalAddedTasks

    if (totalAddedTasks === 0) {
      ElMessage.warning(
        batchSummary?.scanned
          ? `所选日期没有匹配的照片，共检查 ${batchSummary.scanned} 项`
          : '当前相册没有可下载的照片'
      )
      downloadStore.clearAlbumDownloadState(albumId)
      return
    }

    // 重置状态，让任务系统接管下载进度显示
    downloadStore.resetAlbumState(albumId)

    ElNotification({
      title: '下载任务已添加',
      message: batchSummaryText(batchSummary, totalAddedTasks),
      type: 'success',
      duration: 4000,
      position: 'top-right'
    })
  } catch (error) {
    // 获取或下载失败，清理状态
    downloadStore.setAlbumFetching(albumId, false)
    if (!cancelFlags.value.get(albumId)) {
      downloadStore.errorAlbumDownload(albumId, error.message)
      console.error('下载相册失败:', error)

      ElMessage.error(props.groupAlbum ? error.message || '群相册下载失败' : '下载相册失败')
    }
  } finally {
    if (!batchFinished) await finishDownloadBatch(downloadBatch, true).catch(() => null)
    // 清理取消标志
    cleanupAlbumFlags(albumId)
  }
}

// 流式获取照片并添加到下载队列
const fetchAndAddPhotosStream = async (album, albumId, onProgress = null, downloadBatch = null) => {
  if (!album) return

  const readGroup = makeGroupReader()
  const batchSize = 100
  let pageStart = 0
  let totalFetched = 0
  let processedCount = 0
  let skipped = 0

  while (true) {
    // 检查取消标志
    if (cancelFlags.value.get(albumId)) {
      throw new Error('用户取消操作')
    }

    try {
      const currentBatchStart = pageStart
      const result = await retryPageRequest(
        async () => {
          const page = await fetchPhotosByTopicId(album.id, pageStart, batchSize, readGroup)
          if (!page.success && page.code !== -10805) {
            const error = new Error(page.error || '获取照片失败')
            error.pageResult = page
            throw error
          }
          return page
        },
        { attempts: 3, delayMs: 400 }
      )

      if (!result.success) {
        console.error('获取照片失败:', result.error)
        break
      }

      if (result.nextPageStart <= currentBatchStart && result.hasMore) {
        console.warn('下载照片时游标未推进，停止继续拉取', {
          albumId,
          pageStart: currentBatchStart,
          nextPageStart: result.nextPageStart
        })
        break
      }

      const albumTotal = Number(album.total)
      processedCount =
        Number.isFinite(albumTotal) && albumTotal > 0
          ? Math.min(albumTotal, result.nextPageStart)
          : result.nextPageStart

      const available = downloadablePhotos(result.photos)
      skipped += result.photos.length - available.length
      if (available.length > 0) {
        const cleanPhotos = cleanPhotoData(available)

        // 立即添加这批照片到下载队列
        const albumData = {
          album: {
            id: album.id,
            name: generateUniqueAlbumName(album),
            total: album.total,
            desc: album.desc || ''
          },
          photos: cleanPhotos,
          uin: resolveSelfQzoneUin(userStore) || 'unknown',
          albumId: albumId,
          batch: downloadBatch
        }

        // 检查取消状态
        if (cancelFlags.value.get(albumId)) {
          throw new Error('用户取消操作')
        }

        // 添加到下载队列
        const addResult = await addDownloadTask(albumData)
        if (!addResult.success && readGroup)
          throw new Error(addResult.error || '群相册加入下载队列失败')
        if (!addResult.success) {
          console.error('添加下载任务失败:', addResult.error)
        }

        totalFetched += batchTaskIds(addResult.result).length

        // 调用进度回调
        if (onProgress) {
          onProgress(result.photos, totalFetched, processedCount)
        }

        if (!result.hasMore) {
          break
        }
      } else {
        if (onProgress) {
          onProgress([], totalFetched, processedCount)
        }

        if (!result.hasMore) {
          break
        }
      }

      if (!result.hasMore) {
        break
      }

      pageStart = result.nextPageStart

      // 避免请求过快，并检查取消状态
      await new Promise((resolve) => setTimeout(resolve, 100))
    } catch (error) {
      console.error('获取照片时出错:', error)
      throw error
    }
  }
  if (skipped) ElMessage.warning(`群相册未提供 ${skipped} 项的下载地址，已跳过`)
}

// 取消当前相册下载
const cancelCurrentAlbumDownload = () => {
  if (!currentAlbum.value) return

  const albumId = currentAlbum.value.id
  // 设置本地取消标志
  cancelFlags.value.set(albumId, true)

  // 设置全局取消标志，让批量下载能够感知
  downloadStore.setGlobalCancelFlag(albumId, true)

  // 立即更新store状态
  downloadStore.cancelAlbumDownload(albumId)

  ElMessage.info('正在取消下载...')
}

// 在下载完成或出错时清理全局取消标志
const cleanupAlbumFlags = (albumId) => {
  cancelFlags.value.delete(albumId)
  downloadStore.clearGlobalCancelFlag(albumId)
}

// 刷新当前相册
const refreshCurrentAlbum = async () => {
  if (props.groupAlbum && (loading.value || loadingMore.value)) return
  if (!currentAlbum.value) {
    ElMessage.warning('请先选择一个相册')
    return
  }

  // 先断开观察器
  if (observer) {
    observer.disconnect()
    observer = null
  }

  const version = beginAlbumRead()
  loading.value = true
  albumRows.value = []
  photoLoadState.value = null
  photoPartialState.value = null
  photoRestrictionMessage.value = ''
  skippedPhotoCount.value = 0
  selectedPhotos.value.clear()
  hasMore.value = true
  currentPageStart.value = 0

  try {
    const result = await fetchPhotosByTopicId(currentAlbum.value.id, 0, pageSize.value)
    if (version !== albumVersion) return

    if (result.success) {
      photoLoadState.value = null
      photoRestrictionMessage.value = result.restrictionMessage
      skippedPhotoCount.value = result.skippedCount
      albumRows.value = result.photos
      total.value = result.total
      // currentAlbum 与左侧相册列表共享同一个响应式对象。同步服务端最新总数，
      // 避免上传完成后照片网格已刷新，但标题和侧栏仍显示旧数量。
      syncCurrentAlbumTotal(total.value)
      currentPageStart.value = result.nextPageStart
      hasMore.value = result.hasMore

      // ElMessage.success(`已刷新相册：${currentAlbum.value.name}`)
    } else {
      console.error('刷新相册失败:', result.error)
      hasMore.value = false
      total.value = 0
      photoLoadState.value = classifyContentLoadFailure(
        { code: result.code, message: result.error },
        { label: '这个相册', friendMode: isFriendContext.value }
      )
    }
  } catch (error) {
    if (version !== albumVersion) return
    console.error('刷新相册失败:', error)

    hasMore.value = false
    total.value = 0
    photoLoadState.value = classifyContentLoadFailure(error, {
      label: '这个相册',
      friendMode: isFriendContext.value
    })
  } finally {
    if (version === albumVersion) {
      loading.value = false
      nextTick(() => {
        if (version === albumVersion) setupIntersectionObserver()
      })
    }
  }
}

// 全选/取消全选照片
const toggleSelectAll = () => {
  if (selectedPhotos.value.size === photoList.value.length) {
    // 当前全选状态，执行取消全选
    selectedPhotos.value = new Set()
  } else {
    // 当前非全选状态，执行全选
    const allPhotoKeys = photoList.value.map(photoSelectionKey)
    selectedPhotos.value = new Set(allPhotoKeys)
  }
}

// 下载选中照片
// 删除选中的照片
const deleteSelected = async () => {
  if (props.groupAlbum || isFriendContext.value) return
  if (selectedPhotos.value.size === 0) {
    ElMessage.warning('请先选择要删除的照片')
    return
  }

  // 二次确认
  try {
    await ElMessageBox.confirm(
      `确定要删除选中的 ${selectedPhotos.value.size} 张照片吗？`,
      '删除确认',
      {
        confirmButtonText: '确定删除',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
  } catch {
    // 用户取消
    return
  }

  // 获取选中的照片信息
  const selectedPhotoList = photoList.value.filter((photo) => {
    const photoKey = photoSelectionKey(photo)
    return selectedPhotos.value.has(photoKey)
  })

  if (selectedPhotoList.length === 0) {
    ElMessage.error('未找到选中的照片')
    return
  }

  // 历史照片与新上传照片必须统一使用 QQ 空间返回的 lloc/sloc 定位串。
  const photoData = selectedPhotoList.map(normalizePhotoDeleteItem)
  if (photoData.some((photo) => !photo)) {
    ElMessage.error('部分照片缺少删除所需的定位信息，请刷新相册后重试')
    return
  }

  let loadingInstance = null
  try {
    loadingInstance = ElLoading.service({
      lock: true,
      text: '正在删除照片...',
      background: 'var(--theme-backdrop)'
    })

    // 调用删除API
    const result = await window.QzoneAPI.deletePhotos(
      {
        hostUin: effectiveHostUin.value,
        albumId: currentAlbum.value.id,
        photoData: photoData,
        albumName: currentAlbum.value.name,
        priv: normalizeAlbumPrivacy(currentAlbum.value.priv)
      },
      friendMeta.value
    )

    // 检查删除结果
    if (result.code === 0) {
      const successCount = result.data?.succ?.length || 0
      ElMessage.success(`成功删除 ${successCount} 张照片`)

      // 清空选择
      selectedPhotos.value.clear()

      // 刷新相册照片列表
      await refreshCurrentAlbum()
    } else {
      ElMessage.error(result.message || '删除照片失败')
    }
  } catch (error) {
    console.error('删除照片失败:', error)
    ElMessage.error(error.message || '删除照片失败，请重试')
  } finally {
    loadingInstance?.close()
  }
}

const downloadSelected = async () => {
  if (selectedPhotos.value.size === 0) {
    ElMessage.warning('请先选择要下载的照片')
    return
  }

  try {
    // 获取选中的照片对象
    const selectedPhotoObjects = photoList.value.filter((photo) =>
      selectedPhotos.value.has(photoSelectionKey(photo))
    )

    if (selectedPhotoObjects.length === 0) {
      ElMessage.warning('未找到选中的照片')
      return
    }

    // 清理照片数据
    const cleanPhotos = cleanPhotoData(downloadablePhotos(selectedPhotoObjects))
    const skipped = selectedPhotoObjects.length - cleanPhotos.length
    if (skipped) ElMessage.warning(`群相册未提供 ${skipped} 项的下载地址，已跳过`)
    if (!cleanPhotos.length) return

    // 准备下载任务数据 - 使用更描述性的名称
    const albumData = {
      album: {
        id: currentAlbum.value.id,
        name: generateUniqueAlbumName(currentAlbum.value),
        total: currentAlbum.value.total || cleanPhotos.length,
        desc: currentAlbum.value.desc || ''
      },
      photos: cleanPhotos,
      uin: resolveSelfQzoneUin(userStore) || 'unknown'
    }

    const result = await addDownloadTask(albumData)
    if (result.success) {
      ElNotification({
        title: '下载任务已添加',
        message: `已将 ${cleanPhotos.length} 张图片加入下载队列`,
        type: 'success',
        duration: 4000,
        position: 'top-right'
      })
      // 清除选择
      selectedPhotos.value = new Set()
    } else {
      ElMessage.error(result.error || '下载选中照片失败')
    }
  } catch (error) {
    console.error('下载选中照片失败:', error)

    ElMessage.error('下载选中照片失败')
  }
}

const downloadPreviewItem = async (item) => {
  const photo = item?._photo
  if (!photo || !currentAlbum.value) {
    throw new Error('当前媒体暂时无法下载')
  }

  const cleanPhotos = cleanPhotoData(downloadablePhotos([photo]))
  if (!cleanPhotos.length) {
    throw new Error('当前媒体缺少可用的下载地址')
  }

  const result = await addDownloadTask({
    album: {
      id: currentAlbum.value.id,
      name: generateUniqueAlbumName(currentAlbum.value),
      total: 1,
      desc: currentAlbum.value.desc || ''
    },
    photos: cleanPhotos,
    uin: resolveSelfQzoneUin(userStore) || 'unknown'
  })

  if (!result.success) {
    throw new Error(result.error || '加入下载失败')
  }
}

const copySelectedImageLinks = async () => {
  const links = selectedImageLinks.value
  if (!links.length) {
    ElMessage.warning('选中的照片没有可复制的图片链接')
    return
  }

  try {
    await navigator.clipboard.writeText(links.join('\n'))
    ElMessage.success(`已复制 ${links.length} 条图片链接`)
  } catch (error) {
    console.error('批量复制图片链接失败:', error)
    ElMessage.error('复制失败，请检查系统剪贴板权限')
  }
}

// 提供给 Top 组件使用
provide('selectedPhotos', selectedPhotos)
provide('photoList', photoList)
provide('faceAlbumSource', {
  available: () => albumRows.value.length > 0,
  first: () => ({
    photos: albumRows.value.slice(),
    hasMore: hasMore.value,
    nextPageStart: currentPageStart.value
  }),
  read: (albumId, start) => fetchPhotosByTopicId(albumId, start, pageSize.value),
  preview: photoPreviewItem,
  download: downloadPreviewItem
})
provide('currentAlbum', currentAlbum)
provide('selectAllCallback', toggleSelectAll)
provide('downloadAllCallback', downloadCurrentAlbum)
provide('cancelDownloadCallback', cancelCurrentAlbumDownload)
provide('downloadSelectedCallback', downloadSelected)
provide('photoSize', photoSize)

// 监听左侧相册选择（通过事件总线或props）
const selectAlbum = async (album, forceRefresh = false) => {
  if (!album) {
    // 清空当前相册（切换好友时触发）
    currentAlbum.value = null
    albumRows.value = []
    selectedPhotos.value = new Set()
    albumAccessToken.value = null
    total.value = 0
    currentPageStart.value = 0
    hasMore.value = true
    pageGuard.reset()
    return
  }

  // 如果相册ID相同且不是强制刷新，则直接返回
  if (currentAlbum.value?.id === album.id && !forceRefresh) return

  // 处理权限相册：priv=3 仅自己可见（好友模式下不可访问）
  if (album.priv === 3 && isFriendContext.value) {
    ElMessage.warning('该相册仅主人可见')
    return
  }

  // 处理权限相册：priv=5 回答问题 / priv=2 密码访问
  if ((album.priv === 5 || album.priv === 2) && !album.allowAccess && isFriendContext.value) {
    const answered = await promptAlbumAccess(album)
    if (!answered) return // 用户取消
  } else {
    albumAccessToken.value = null
  }

  // 先断开监听器，避免重复触发
  if (observer) {
    observer.disconnect()
    observer = null
  }

  currentAlbum.value = album
  selectedPhotos.value = new Set()
  // 重置分页状态
  albumRows.value = []
  total.value = 0
  currentPageStart.value = 0
  hasMore.value = true
  pageGuard.reset()

  // 相册改变时会自动触发 watch(currentAlbum) 进行加载
}

// 相册访问弹窗状态
const accessDialogVisible = ref(false)
const accessInputRef = ref(null)
const accessDialogData = ref({
  isQuestion: false,
  question: '',
  inputValue: '',
  error: '',
  loading: false,
  album: null,
  resolve: null
})

// 弹窗询问相册问题/密码（返回 Promise）
const promptAlbumAccess = (album) => {
  return new Promise((resolve) => {
    accessDialogData.value = {
      isQuestion: album.priv === 5,
      question: album.question || '',
      inputValue: '',
      error: '',
      loading: false,
      album,
      resolve
    }
    accessDialogVisible.value = true
    nextTick(() => accessInputRef.value?.focus())
  })
}

const handleAccessConfirm = () => {
  const data = accessDialogData.value
  const value = data.inputValue?.trim()
  if (!value) {
    data.error = '请输入内容'
    return
  }
  data.error = ''

  // 计算 MD5
  let answerMD5
  if (data.isQuestion) {
    answerMD5 = simpleMD5(encodeURIComponent(value)).toUpperCase()
  } else {
    answerMD5 = simpleMD5(value)
  }

  albumAccessToken.value = {
    question: data.album?.question || '',
    answer: answerMD5
  }

  accessDialogVisible.value = false
  data.resolve?.(true)
}

const handleAccessCancel = () => {
  accessDialogVisible.value = false
  accessDialogData.value.resolve?.(false)
}

// 提供选择相册的方法给父组件
defineExpose({
  photoList,
  selectAlbum,
  refreshCurrentAlbum,
  currentAlbum // 暴露当前相册，方便外部访问
})

// 按日期分组照片
const photoGroups = computed(() => {
  if (!photoList.value.length) return []

  const groups = new Map()

  photoList.value.forEach((photo) => {
    const date = new Date(photoTimestamp(photo, byShot.value))
    const dated = Number.isFinite(date.getTime()) && date.getTime() > 0
    const dateKey = dated ? date.toDateString() : 'unknown'

    if (!groups.has(dateKey)) {
      groups.set(dateKey, {
        date: dateKey,
        dateDisplay: dated ? formatDateDisplay(date) : '时间未知',
        sortTime: dated ? date.getTime() : 0,
        photos: []
      })
    }

    groups.get(dateKey).photos.push(photo)
  })

  // 按日期降序排序
  return Array.from(groups.values()).sort((a, b) => b.sortTime - a.sortTime)
})

// 格式化日期显示
const formatDateDisplay = (date) => {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const photoDate = new Date(date.getFullYear(), date.getMonth(), date.getDate())

  const diffTime = today - photoDate
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))

  if (diffDays === 0) return '今天'
  if (diffDays === 1) return '昨天'
  if (diffDays === 2) return '前天'
  if (diffDays > 2 && diffDays <= 7) return `${diffDays} 天前`

  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const day = date.getDate()

  if (year === now.getFullYear()) {
    return `${month}月${day}日`
  }

  return `${year}年${month}月${day}日`
}

// 格式化时间显示
const formatTime = (timeStr) => {
  if (!timeStr) return ''
  const date = new Date(typeof timeStr === 'string' ? timeStr : timeStr * 1000)
  return date.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit'
  })
}

// 设置IntersectionObserver监听加载更多
const setupIntersectionObserver = () => {
  if (observer) {
    observer.disconnect()
    observer = null
  }

  // 确保触发器元素存在且还有更多数据可加载
  if (!loadMoreTrigger.value || !hasMore.value) {
    return
  }

  observer = new IntersectionObserver(
    (entries) => {
      const [entry] = entries
      if (entry.isIntersecting) {
        if (hasMore.value && !loadingMore.value && !loading.value && !isScrollLoading.value) {
          loadMorePhotos()
        }
      }
    },
    {
      root:
        scrollbarRef.value?.wrapRef ||
        scrollbarRef.value?.$el?.querySelector('.el-scrollbar__wrap') ||
        null,
      rootMargin: '50px',
      threshold: 0.1
    }
  )

  observer.observe(loadMoreTrigger.value)
}

// 检查容器是否需要加载更多数据（解决首次加载数据不足以填满容器的问题）
const checkAndLoadMore = async () => {
  for (let page = 0; page < 12; page++) {
    await nextTick()
    const scrollElement =
      scrollbarRef.value?.wrapRef || scrollbarRef.value?.$el?.querySelector('.el-scrollbar__wrap')
    if (!scrollElement || scrollElement.scrollHeight > scrollElement.clientHeight) return
    if (!hasMore.value || loading.value || isScrollLoading.value || loadingMore.value) return
    const previousStart = currentPageStart.value
    await loadMorePhotos()
    if (currentPageStart.value === previousStart) return
  }
}

// 把当前 photoList 转成 MediaPreview items（图片 + 视频混合）
const buildPreviewItems = () => photoList.value.map(photoPreviewItem)
function photoPreviewItem(p) {
  const isVideo = isVideoPhoto(p)
  return {
    type: isVideo ? 'video' : 'image',
    src: isVideo ? '' : p.url || p.raw, // 视频先空 src，开预览时再异步解析
    thumb: photoCoverSource(p),
    title: p.name || '',
    subtitle: p.modifytime ? formatTime(p.modifytime) : '',
    details: buildMediaDetailRows(p, {
      type: isVideo ? '视频' : '照片',
      albumName: currentAlbum.value?.name || '',
      uploader: props.groupAlbum ? p.ownername || (p.owner && 'QQ ' + p.owner) : '',
      commentCount:
        (typeof p.forum === 'object' ? p.forum?.total || p.forum?.num : p.forum) ||
        p.commentNum ||
        p.commentnum ||
        0,
      likeCount: p.praiseNum || p.likeCount || 0,
      viewCount: p.viewCount || p.visitCount || 0,
      batchId: p.batchId || p.batch_id || ''
    }),
    needsResolve: isVideo,
    _photo: p
  }
}

const photoMediaKey = (photo) =>
  String(photo?.lloc || photo?.picKey || `${photo?.id}_${photo?.name}_${photo?.modifytime}`)

const photoVideoCacheKey = (photo) =>
  `${currentAlbum.value?.id || ''}:${photo?.picKey || photo?.lloc || ''}`

const photoCoverSource = (photo) =>
  resolveVideoCoverSource(videoUrlCache.value.get(photoVideoCacheKey(photo)) || {}, photo)

const setPhotoHoverVideoRef = (element) => {
  photoHoverVideoRef.value = element || null
}

const clearPhotoHoverTimer = () => {
  if (photoHoverPreviewTimer) {
    window.clearTimeout(photoHoverPreviewTimer)
    photoHoverPreviewTimer = null
  }
}

const destroyPhotoPreviewHls = () => {
  if (photoPreviewHls) {
    photoPreviewHls.destroy()
    photoPreviewHls = null
  }
}

const resetPhotoHoverVideo = () => {
  const element = photoHoverVideoRef.value
  if (!element) return
  element.onloadeddata = null
  element.oncanplay = null
  element.onwaiting = null
  element.onplaying = null
  element.ontimeupdate = null
  element.onerror = null
  element.pause()
  element.removeAttribute('src')
  element.load()
}

const stopPhotoHoverPreview = (photo = null) => {
  clearPhotoHoverTimer()
  if (photo && hoverPreviewKey.value && hoverPreviewKey.value !== photoMediaKey(photo)) return

  photoHoverRequestId += 1
  resetPhotoHoverVideo()
  destroyPhotoPreviewHls()
  hoverPreviewKey.value = ''
  hoverPreviewReady.value = false
  hoverPreviewLoading.value = false
  hoverPreviewProgress.value = 0
}

const canPreviewPhotoVideo = (photo) => {
  if (!isVideoPhoto(photo) || privacyStore.privacyMode || previewVisible.value) return false
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const supportsHover = window.matchMedia?.('(hover: hover)').matches ?? true
  return !reducedMotion && supportsHover
}

const getPhotoVideoPlayback = async (photo, { silent = false } = {}) => {
  if (props.groupAlbum) {
    if (!photo.video_download_url && !silent) throw new Error('群相册没有提供可播放的视频地址')
    return { url: photo.video_download_url, cover: photo.pre }
  }
  const picKey = photo?.picKey || photo?.lloc
  const topicId = currentAlbum.value?.id
  const hostUin = effectiveHostUin.value

  if (!picKey || !topicId) {
    if (silent) return { url: '', cover: resolveVideoCoverSource(photo) }
    throw new Error('视频记录缺少相册或文件标识，无法查询播放地址')
  }

  const cacheKey = photoVideoCacheKey(photo)
  if (videoUrlCache.value.has(cacheKey)) return videoUrlCache.value.get(cacheKey)

  try {
    const info = await window.QzoneAPI.getVideoInfo({ hostUin, topicId, picKey }, friendMeta.value)
    const playback = {
      url: resolveVideoPlaybackSource(info || {}),
      cover: resolveVideoCoverSource(info || {}, photo)
    }
    if (playback.url) {
      videoUrlCache.value.set(cacheKey, playback)
    } else if (!silent) {
      throw new Error('QQ 空间没有返回可用的视频播放地址')
    }
    return playback
  } catch (error) {
    console.error('[AlbumVideoPreview] 获取视频 URL 失败:', error)
    if (silent) return { url: '', cover: resolveVideoCoverSource(photo) }
    throw error
  }
}

const getPhotoVideoUrl = async (photo, options) => (await getPhotoVideoPlayback(photo, options)).url

const setupPhotoHoverEvents = (element, requestId) => {
  const isCurrent = () => requestId === photoHoverRequestId && photoHoverVideoRef.value === element

  const markReady = () => {
    if (!isCurrent()) return
    hoverPreviewLoading.value = false
    hoverPreviewReady.value = true
  }

  element.onloadeddata = markReady
  element.oncanplay = () => {
    if (!isCurrent()) return
    markReady()
    element.play().catch(() => stopPhotoHoverPreview())
  }
  element.onwaiting = () => {
    if (isCurrent()) hoverPreviewLoading.value = true
  }
  element.onplaying = markReady
  element.ontimeupdate = () => {
    if (!isCurrent()) return
    hoverPreviewProgress.value = element.duration
      ? Math.min(100, (element.currentTime / element.duration) * 100)
      : 0
  }
  element.onerror = () => {
    if (isCurrent()) stopPhotoHoverPreview()
  }
}

const playPhotoHoverPreview = (url, requestId) => {
  const element = photoHoverVideoRef.value
  if (!element || !url || requestId !== photoHoverRequestId) return

  element.muted = true
  element.volume = 0
  element.loop = true
  element.playsInline = true
  setupPhotoHoverEvents(element, requestId)

  if (isHlsVideoSource(url)) {
    if (element.canPlayType('application/vnd.apple.mpegurl')) {
      element.src = url
      element.play().catch(() => stopPhotoHoverPreview())
      return
    }
    if (Hls.isSupported()) {
      photoPreviewHls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        maxBufferLength: 8,
        maxMaxBufferLength: 12,
        debug: false
      })
      photoPreviewHls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal && requestId === photoHoverRequestId) stopPhotoHoverPreview()
      })
      photoPreviewHls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (requestId !== photoHoverRequestId || photoHoverVideoRef.value !== element) return
        element.play().catch(() => stopPhotoHoverPreview())
      })
      photoPreviewHls.loadSource(url)
      photoPreviewHls.attachMedia(element)
      return
    }
    stopPhotoHoverPreview()
    return
  }

  element.src = url
  element.play().catch(() => stopPhotoHoverPreview())
}

const startPhotoHoverPreview = async (photo) => {
  if (!canPreviewPhotoVideo(photo)) return
  stopPhotoHoverPreview()
  const requestId = photoHoverRequestId
  hoverPreviewKey.value = photoMediaKey(photo)
  hoverPreviewLoading.value = true
  await nextTick()

  const url = await getPhotoVideoUrl(photo, { silent: true })
  if (requestId !== photoHoverRequestId || hoverPreviewKey.value !== photoMediaKey(photo)) return
  if (!url) {
    stopPhotoHoverPreview()
    return
  }
  playPhotoHoverPreview(url, requestId)
}

const schedulePhotoHoverPreview = (photo) => {
  clearPhotoHoverTimer()
  if (!canPreviewPhotoVideo(photo)) return
  photoHoverPreviewTimer = window.setTimeout(() => {
    photoHoverPreviewTimer = null
    startPhotoHoverPreview(photo)
  }, 600)
}

const handlePhotoPreviewWindowBlur = () => stopPhotoHoverPreview()
const handlePhotoPreviewVisibility = () => {
  if (document.hidden) stopPhotoHoverPreview()
}

const marquee = ref({
  active: false,
  startX: 0,
  startY: 0,
  currentX: 0,
  currentY: 0
})
const lastSelectedPhotoKey = ref('')
let marqueeSession = null
let marqueeScrollFrame = 0

const marqueeViewportRect = () => {
  const containerRect = photoContainerRef.value?.getBoundingClientRect()
  if (!containerRect) return null
  const left = Math.max(containerRect.left, Math.min(marquee.value.startX, marquee.value.currentX))
  const right = Math.min(
    containerRect.right,
    Math.max(marquee.value.startX, marquee.value.currentX)
  )
  const top = Math.max(containerRect.top, Math.min(marquee.value.startY, marquee.value.currentY))
  const bottom = Math.min(
    containerRect.bottom,
    Math.max(marquee.value.startY, marquee.value.currentY)
  )
  return { left, right, top, bottom, containerRect }
}

const marqueeStyle = computed(() => {
  const rect = marqueeViewportRect()
  if (!rect) return {}
  return {
    left: `${rect.left - rect.containerRect.left}px`,
    top: `${rect.top - rect.containerRect.top}px`,
    width: `${Math.max(0, rect.right - rect.left)}px`,
    height: `${Math.max(0, rect.bottom - rect.top)}px`
  }
})

const updateMarqueeSelection = () => {
  const rect = marqueeViewportRect()
  if (!rect || !marqueeSession) return

  const nextSelection = new Set(marqueeSession.baseSelection)
  photoTimelineRef.value?.querySelectorAll('.photo-item[data-photo-key]').forEach((element) => {
    const itemRect = element.getBoundingClientRect()
    const intersects =
      itemRect.right >= rect.left &&
      itemRect.left <= rect.right &&
      itemRect.bottom >= rect.top &&
      itemRect.top <= rect.bottom
    if (intersects) nextSelection.add(element.dataset.photoKey)
  })
  selectedPhotos.value = nextSelection
}

const stopMarqueeAutoScroll = () => {
  if (marqueeScrollFrame) cancelAnimationFrame(marqueeScrollFrame)
  marqueeScrollFrame = 0
}

const runMarqueeAutoScroll = () => {
  stopMarqueeAutoScroll()
  const step = () => {
    if (!marquee.value.active) return
    const wrapElement =
      scrollbarRef.value?.wrapRef || scrollbarRef.value?.$el?.querySelector('.el-scrollbar__wrap')
    if (!wrapElement) return

    const bounds = wrapElement.getBoundingClientRect()
    const edge = 40
    let delta = 0
    if (marquee.value.currentY < bounds.top + edge) {
      delta = -Math.ceil((bounds.top + edge - marquee.value.currentY) / 5)
    } else if (marquee.value.currentY > bounds.bottom - edge) {
      delta = Math.ceil((marquee.value.currentY - (bounds.bottom - edge)) / 5)
    }
    delta = Math.max(-14, Math.min(14, delta))

    if (delta) {
      const previousTop = wrapElement.scrollTop
      wrapElement.scrollTop += delta
      if (wrapElement.scrollTop !== previousTop) updateMarqueeSelection()
    }
    marqueeScrollFrame = requestAnimationFrame(step)
  }
  marqueeScrollFrame = requestAnimationFrame(step)
}

const handleMarqueePointerMove = (event) => {
  if (!marqueeSession || event.pointerId !== marqueeSession.pointerId) return
  marquee.value.currentX = event.clientX
  marquee.value.currentY = event.clientY

  if (!marquee.value.active) {
    const distance = Math.hypot(
      event.clientX - marquee.value.startX,
      event.clientY - marquee.value.startY
    )
    if (distance < 5) return
    marquee.value.active = true
    stopPhotoHoverPreview()
    runMarqueeAutoScroll()
  }

  event.preventDefault()
  updateMarqueeSelection()
}

const removeMarqueeListeners = () => {
  window.removeEventListener('pointermove', handleMarqueePointerMove)
  window.removeEventListener('pointerup', handleMarqueePointerEnd)
  window.removeEventListener('pointercancel', handleMarqueePointerEnd)
}

function handleMarqueePointerEnd(event) {
  if (
    !marqueeSession ||
    (event?.pointerId != null && event.pointerId !== marqueeSession.pointerId)
  ) {
    return
  }
  const wasActive = marquee.value.active
  const shouldClear = !wasActive && !marqueeSession.additive
  removeMarqueeListeners()
  stopMarqueeAutoScroll()
  marquee.value.active = false
  marqueeSession = null
  if (shouldClear) clearSelection()
}

const handleMarqueePointerDown = (event) => {
  const target = event.target
  if (
    event.pointerType !== 'mouse' ||
    event.button !== 0 ||
    !(target instanceof Element) ||
    target.closest('.photo-item, .date-header, button, a, input, textarea, select, [role="button"]')
  ) {
    return
  }

  const additive = event.metaKey || event.ctrlKey || event.shiftKey
  marqueeSession = {
    pointerId: event.pointerId,
    additive,
    baseSelection: additive ? new Set(selectedPhotos.value) : new Set()
  }
  marquee.value = {
    active: false,
    startX: event.clientX,
    startY: event.clientY,
    currentX: event.clientX,
    currentY: event.clientY
  }
  window.addEventListener('pointermove', handleMarqueePointerMove, { passive: false })
  window.addEventListener('pointerup', handleMarqueePointerEnd)
  window.addEventListener('pointercancel', handleMarqueePointerEnd)
}

const selectPhotoRange = (photo, additive = false) => {
  const targetKey = photoSelectionKey(photo)
  const targetIndex = photoList.value.findIndex((item) => photoSelectionKey(item) === targetKey)
  const anchorIndex = photoList.value.findIndex(
    (item) => photoSelectionKey(item) === lastSelectedPhotoKey.value
  )
  if (targetIndex < 0 || anchorIndex < 0) {
    selectPhoto(photo)
    return
  }

  const start = Math.min(anchorIndex, targetIndex)
  const end = Math.max(anchorIndex, targetIndex)
  const nextSelection = additive ? new Set(selectedPhotos.value) : new Set()
  photoList.value.slice(start, end + 1).forEach((item) => {
    nextSelection.add(photoSelectionKey(item))
  })
  selectedPhotos.value = nextSelection
  lastSelectedPhotoKey.value = targetKey
}

// 处理照片点击 —— 统一开 MediaPreview
const handlePhotoClick = (photo, event) => {
  event.stopPropagation()
  stopPhotoHoverPreview()
  if (event.shiftKey) {
    selectPhotoRange(photo, event.metaKey || event.ctrlKey)
    return
  }
  if (event.metaKey || event.ctrlKey) {
    selectPhoto(photo)
    return
  }
  previewItems.value = buildPreviewItems()
  const idx = photoList.value.findIndex(
    (item) => photoSelectionKey(item) === photoSelectionKey(photo)
  )
  previewIndex.value = idx >= 0 ? idx : 0
  previewVisible.value = true
}

// 视频项异步解析真实播放 URL
const resolvePreviewItem = async (item, idx) => {
  if (item.type !== 'video' || item.src) return item
  const photo = item._photo
  const playback = await getPhotoVideoPlayback(photo)
  if (!playback.url) return item
  previewItems.value[idx] = {
    ...item,
    src: playback.url,
    thumb: playback.cover || item.thumb,
    needsResolve: false
  }
  return previewItems.value[idx]
}

// 预览中：判断 item 是否已经被外部选中
const isPreviewItemSelected = (item) => {
  const p = item?._photo
  if (!p) return false
  const key = photoSelectionKey(p)
  return selectedPhotos.value.has(key)
}

// 预览中点击「选中」复选框 —— 联动外面的 selectedPhotos
const handlePreviewToggleSelect = (item) => {
  const p = item?._photo
  if (!p) return
  selectPhoto(p)
}

// 预览滑到末尾时拉下一页相册照片
const handlePreviewLoadMore = async () => {
  if (!hasMore.value) return
  await loadMorePhotos()
  // 重新构建 items（保留已 resolve 的视频 src）
  const oldByKey = new Map()
  previewItems.value.forEach((it) => {
    const key = it._photo?.lloc || it._photo?.id
    if (key) oldByKey.set(key, it)
  })
  previewItems.value = buildPreviewItems().map((it) => {
    const key = it._photo?.lloc || it._photo?.id
    const old = key && oldByKey.get(key)
    if (old && old.src && !old.needsResolve) {
      return { ...it, src: old.src, needsResolve: false }
    }
    return it
  })
}

// 选择照片
const selectPhoto = (photo) => {
  const photoKey = photoSelectionKey(photo)

  if (selectedPhotos.value.has(photoKey)) {
    // 如果已选中，则取消选择
    selectedPhotos.value = new Set([...selectedPhotos.value].filter((key) => key !== photoKey))
  } else {
    // 否则添加到选择中
    selectedPhotos.value = new Set([...selectedPhotos.value, photoKey])
  }
  lastSelectedPhotoKey.value = photoKey
}

// 旧的 previewPhoto/closeVideoPreview 已整合到 MediaPreview 中

// 旧的视频错误处理、URL 解析等都搬到 MediaPreview / resolvePreviewItem 内部了

// 清除选择
const clearSelection = () => {
  selectedPhotos.value = new Set()
  lastSelectedPhotoKey.value = ''
}

// 判断某个日期是否全选
const isDateSelected = (group) => {
  return group.photos.every((photo) => selectedPhotos.value.has(photoSelectionKey(photo)))
}

// 切换日期选择状态
const toggleDateSelection = (group) => {
  const isSelected = isDateSelected(group)
  const newSelection = new Set(selectedPhotos.value)

  if (isSelected) {
    // 取消选择该日期下的所有照片
    group.photos.forEach((photo) => {
      const photoKey = photoSelectionKey(photo)
      newSelection.delete(photoKey)
    })
  } else {
    // 选择该日期下的所有照片
    group.photos.forEach((photo) => {
      const photoKey = photoSelectionKey(photo)
      newSelection.add(photoKey)
    })
  }

  selectedPhotos.value = newSelection
}

// 监听loadMoreTrigger的变化，设置观察器
watch(loadMoreTrigger, (newTrigger) => {
  if (newTrigger) {
    nextTick(() => {
      setupIntersectionObserver()
      // 在设置观察器后，检查是否需要自动加载更多
      checkAndLoadMore()
    })
  }
})

// 监听hasMore变化，重新设置观察器
watch(hasMore, () => {
  nextTick(() => {
    setupIntersectionObserver()
    // 重新检查是否需要自动加载更多
    checkAndLoadMore()
  })
})

onMounted(() => {
  if (props.groupAlbum) selectAlbum(props.groupAlbum)
  window.addEventListener('blur', handlePhotoPreviewWindowBlur)
  document.addEventListener('visibilitychange', handlePhotoPreviewVisibility)
})

// 组件销毁时清理
onUnmounted(() => {
  albumVersion++
  handleMarqueePointerEnd()
  window.removeEventListener('blur', handlePhotoPreviewWindowBlur)
  document.removeEventListener('visibilitychange', handlePhotoPreviewVisibility)
  stopPhotoHoverPreview()
  if (observer) {
    observer.disconnect()
  }
  if (scrollTimer) {
    clearTimeout(scrollTimer)
    scrollTimer = null
  }
})
</script>

<style lang="scss" scoped>
.photo-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  position: relative;

  &.is-marquee-selecting {
    cursor: crosshair;
    user-select: none;

    .photo-item,
    .photo-preview-trigger {
      cursor: crosshair;
    }
  }
}

.photo-container {
  position: relative;
  flex: 1;
  overflow: hidden;

  // 为滚动条预留空间
  :deep(.el-scrollbar__wrap) {
    padding-right: 6px;
  }
}

.selection-marquee {
  position: absolute;
  z-index: calc(var(--theme-z-popover) - 1);
  box-sizing: border-box;
  border: 1px solid var(--theme-brand-accent);
  border-radius: var(--theme-radius-sm);
  background: color-mix(in srgb, var(--theme-brand-accent) 16%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--theme-brand-accent) 18%, transparent);
  pointer-events: none;
}

.album-collection-state {
  height: 100%;

  :deep(.empty-content) {
    width: min(390px, calc(100% - 40px));
  }

  &.is-forbidden,
  &.is-error {
    :deep(.empty-icon) {
      color: var(--theme-warning);
      opacity: 0.72;
    }
  }

  &.is-empty {
    :deep(.empty-icon) {
      color: var(--theme-info-text);
      opacity: 0.78;
    }
  }
}

.photo-timeline {
  padding: 12px 20px 28px;
}

.usage-tips {
  background: var(--theme-info-soft);
  border: 1px solid var(--theme-info-border);
  border-radius: var(--theme-radius-md);
  padding: 12px 16px;
  margin-bottom: 24px;
  text-align: center;

  p {
    margin: 0;
    font-size: 14px;
    color: var(--theme-text-primary);

    strong {
      color: var(--theme-info);
    }
  }
}

.date-group {
  margin-bottom: 20px;

  &:last-child {
    margin-bottom: 20px;
  }
}

.date-header {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
  padding: 5px 4px 5px 12px;
  border: 0;
  border-bottom: 1px solid var(--theme-border-subtle);
  border-radius: 0;
  background: transparent;
  pointer-events: none;

  &::before {
    content: '';
    position: absolute;
    left: 2px;
    top: 50%;
    width: 3px;
    height: 14px;
    border-radius: var(--theme-radius-pill);
    background: var(--theme-brand-accent);
    transform: translateY(-50%);
    opacity: 0.86;
  }

  :is(.date-info, .date-actions) {
    background: color-mix(in srgb, var(--theme-canvas) 80%, transparent);
    border-radius: 6px;
    backdrop-filter: blur(6px);
    pointer-events: auto;
  }

  .date-info {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 2px 8px;
    margin-left: -8px;

    .date-title {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
      color: var(--theme-text-primary);
      letter-spacing: -0.01em;
    }

    .photo-count {
      font-size: 12px;
      color: var(--theme-text-subtle);
      padding: 0;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }
  }

  .date-actions {
    transition: opacity 0.2s ease;

    :deep(.el-button) {
      min-height: 26px;
      padding: 3px 8px;
      background: transparent;
      border-color: transparent;
      color: var(--theme-text-muted);
      font-weight: 500;

      &:hover {
        background: var(--theme-surface-hover);
        border-color: var(--theme-border-subtle);
        color: var(--theme-text-primary);
      }

      &.el-button--primary {
        background: var(--theme-brand);
        border-color: var(--theme-brand);
        color: var(--theme-text-inverse);

        &:hover {
          background: var(--theme-brand-hover);
          border-color: var(--theme-brand-accent);
          box-shadow: var(--theme-shadow-brand);
        }
      }
    }
  }
}

.photo-grid {
  display: grid;
  gap: 12px;
  transition:
    gap var(--theme-duration) var(--theme-ease),
    grid-template-columns var(--theme-duration) var(--theme-ease);

  // 大尺寸图片
  &.size-large {
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 16px;
  }

  // 中等尺寸图片（默认）
  &.size-medium {
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: 12px;
  }

  // 小尺寸图片
  &.size-small {
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 8px;
  }

  // 最小尺寸图片
  &.size-mini {
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
    gap: 6px;
  }

  @media (max-width: 768px) {
    &.size-large {
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 12px;
    }

    &.size-medium {
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 10px;
    }

    &.size-small {
      grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
      gap: 6px;
    }

    &.size-mini {
      grid-template-columns: repeat(auto-fill, minmax(80px, 1fr));
      gap: 4px;
    }
  }
}

.photo-item {
  position: relative;
  aspect-ratio: 1;
  border-radius: 8px;
  overflow: hidden;
  transition: box-shadow var(--theme-duration-fast) var(--theme-ease);

  &:hover {
    box-shadow: var(--theme-shadow-sm);

    .photo-overlay {
      opacity: 1;
    }

    .selection-checkbox {
      opacity: 1;
      pointer-events: auto;
      background: var(--theme-text-primary);
    }

    /* 隐私模式下确保选择控件可见 */
    &.privacy-mode {
      .selection-checkbox {
        opacity: 1;
        pointer-events: auto;
        background: var(--theme-text-primary);
      }

      &.selected .photo-wrapper::after {
        z-index: 4; // 确保选中边框在隐私遮罩之上
      }
    }
  }

  /* 预览开始后将原始时长渐隐，只保留静音状态与底边播放进度。 */
  &.is-preview-ready {
    .photo-overlay {
      opacity: 0;
    }
  }

  &.selected {
    .photo-wrapper::after {
      content: '';
      position: absolute;
      inset: 0;
      border: 2px solid var(--theme-brand-accent);
      border-radius: 8px;
      pointer-events: none;
      z-index: 4; // 确保选中边框在隐私遮罩之上
    }

    .selection-checkbox {
      opacity: 1;
      pointer-events: auto;
      background: var(--theme-brand-hover);
      border-color: var(--theme-brand-accent);
      color: var(--theme-text-inverse);
    }
  }

  /* 静音预览时让画面保持干净；鼠标进入右下角命中区后再显示选择按钮。 */
  &.is-previewing .selection-checkbox:not(:hover):not(:focus-visible) {
    opacity: 0;
  }

  &:focus-within .selection-checkbox {
    opacity: 1;
    pointer-events: auto;
  }
}

.photo-preview-trigger {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: zoom-in;

  &:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 3px var(--theme-focus-ring);
  }
}

.photo-wrapper {
  position: relative;
  width: 100%;
  height: 100%;

  .video-badge {
    color: white;
    text-shadow: 0 1px 3px var(--theme-backdrop);
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 3;
  }
}

.photo-image {
  width: 100%;
  height: 100%;

  :deep(.el-image__inner) {
    transition: transform 0.2s ease;
  }

  :deep(.el-image__error),
  :deep(.el-image__placeholder) {
    background: var(--theme-surface-soft);
  }
}

.photo-hover-preview {
  position: absolute;
  inset: 0;
  z-index: 2;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--theme-duration-fast) var(--theme-ease);

  &.is-ready {
    opacity: 1;
  }
}

.photo-preview-loading {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 4;
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border: 1px solid color-mix(in srgb, white 22%, transparent);
  border-radius: 999px;
  color: white;
  background: color-mix(in srgb, var(--theme-backdrop) 82%, transparent);
  backdrop-filter: blur(8px);
  transform: translate(-50%, -50%);
  pointer-events: none;
}

.photo-preview-status {
  position: absolute;
  top: 7px;
  left: 7px;
  z-index: 4;
  display: grid;
  place-items: center;
  width: 23px;
  height: 23px;
  padding: 0;
  border: 1px solid color-mix(in srgb, white 18%, transparent);
  border-radius: 999px;
  color: white;
  background: color-mix(in srgb, var(--theme-backdrop) 80%, transparent);
  backdrop-filter: blur(8px);
  pointer-events: none;
}

.photo-preview-progress {
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 5;
  height: 2px;
  overflow: hidden;
  background: color-mix(in srgb, black 36%, transparent);
  pointer-events: none;

  span {
    display: block;
    height: 100%;
    background: var(--theme-brand-accent);
    transition: width 0.12s linear;
  }
}

.image-error,
.image-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  height: 100%;
  color: var(--theme-text-muted);
  font-size: 12px;

  .el-icon {
    font-size: 24px;
    margin-bottom: 8px;
  }
}

.photo-item .photo-uploader {
  position: absolute;
  left: 6px;
  bottom: 6px;
  z-index: 5;
  padding: 3px 6px 3px 3px;
  border-radius: var(--theme-radius-md);
  max-width: calc(100% - 12px);
  background: var(--theme-surface-overlay);
  color: var(--theme-text-primary);
  font-size: 11px;
  opacity: 0;
  pointer-events: none;
}
.photo-item:hover .photo-uploader,
.photo-item:focus-within .photo-uploader {
  opacity: 1;
  pointer-events: auto;
}
.photo-item .photo-uploader:hover {
  color: var(--theme-brand-accent);
}
.photo-overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    to bottom,
    var(--theme-backdrop) 0%,
    transparent 30%,
    transparent 70%,
    var(--theme-backdrop) 100%
  );
  opacity: 0;
  transition: opacity 0.2s ease;
  padding: 8px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  z-index: 4; // 确保photo-overlay在隐私遮罩之上
  pointer-events: none;
}

.photo-info {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;

  .photo-time {
    font-size: 12px;
    color: white;
    text-shadow: 0 1px 2px var(--theme-backdrop);
  }
}

.selection-checkbox {
  position: absolute;
  bottom: 8px;
  right: 8px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid var(--theme-text-muted);
  background: color-mix(in srgb, var(--theme-surface-overlay) 72%, transparent);
  transition:
    opacity var(--theme-duration-fast) var(--theme-ease),
    color var(--theme-duration-fast) var(--theme-ease),
    background-color var(--theme-duration-fast) var(--theme-ease),
    border-color var(--theme-duration-fast) var(--theme-ease);
  cursor: pointer;
  z-index: 5; // 确保选择复选框在隐私遮罩之上
  opacity: 0;
  pointer-events: none;

  &::before {
    content: '';
    position: absolute;
    inset: -8px;
    border-radius: 50%;
  }

  .photo-item.is-previewing & {
    pointer-events: auto;
  }

  &:hover {
    background: var(--theme-text-muted);
    border-color: var(--theme-text-secondary);
  }

  &:focus-visible {
    opacity: 1;
    pointer-events: auto;
    outline: 2px solid var(--theme-focus);
    outline-offset: 2px;
  }

  .selected-icon {
    font-size: 14px;
    color: white;
    font-weight: bold;
  }
}

@media (prefers-reduced-motion: reduce) {
  .photo-item,
  .selection-checkbox,
  .photo-image :deep(.el-image__inner),
  .photo-hover-preview,
  .photo-overlay,
  .photo-preview-progress span {
    transition: none !important;
  }

  .photo-item:hover,
  .selection-checkbox:hover {
    transform: none !important;
  }
}

.loading-more,
.no-more {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px;
  color: var(--theme-text-muted);

  .loading-icon {
    font-size: 24px;
    margin-bottom: 8px;
    animation: spin 1s linear infinite;
  }

  span {
    font-size: 14px;
  }
}

.no-more {
  color: var(--theme-text-subtle);
}

.floating-toolbar {
  position: fixed;
  bottom: 20px;
  left: 50%;
  background:
    linear-gradient(145deg, var(--theme-material-highlight), transparent 38%),
    var(--theme-material-regular);
  -webkit-backdrop-filter: blur(var(--theme-material-blur))
    saturate(var(--theme-material-saturation));
  backdrop-filter: blur(var(--theme-material-blur)) saturate(var(--theme-material-saturation));
  border-radius: var(--theme-radius-xl);
  padding: 12px 20px;
  box-shadow:
    inset 0 1px 0 var(--theme-material-highlight),
    var(--theme-shadow-lg);
  border: 1px solid var(--theme-material-border);
  z-index: var(--theme-z-popover);
  transform: translateX(-50%);

  .toolbar-content {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 20px;

    .selected-count {
      color: var(--theme-text-primary);
      font-size: 14px;
      white-space: nowrap;
    }

    .toolbar-actions {
      display: flex;
      gap: 8px;
    }
  }

  @media (max-width: 768px) {
    left: 16px;
    right: 16px;
    transform: none;

    .toolbar-content {
      gap: 12px;
    }
  }
}

/* Vue Transition 动画类 */
.toolbar-enter-active,
.toolbar-leave-active {
  transition: all 0.3s cubic-bezier(0.25, 0.8, 0.25, 1);
}

.toolbar-enter-from {
  opacity: 0;
  transform: translate(-50%, 100%);
}

.toolbar-leave-to {
  opacity: 0;
  transform: translate(-50%, 100%);
}

/* 移动端的动画 */
@media (max-width: 768px) {
  .toolbar-enter-from {
    opacity: 0;
    transform: translateY(100%);
  }

  .toolbar-leave-to {
    opacity: 0;
    transform: translateY(100%);
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.load-more-trigger {
  height: 40px;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;

  .trigger-content {
    font-size: 12px;
    color: var(--theme-text-subtle);
    text-align: center;
  }
}

/* 隐私模式样式 */
.photo-item.privacy-mode {
  .photo-image {
    :deep(.el-image__inner) {
      filter: blur(var(--qz-privacy-media-blur));
      transition: filter 0.3s ease;
    }
  }

  .photo-overlay {
    opacity: 0.5;
  }
}

.privacy-overlay {
  position: absolute;
  inset: 0;
  background: var(--theme-privacy-backdrop);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  z-index: 3;
  border-radius: 8px;
  backdrop-filter: blur(2px);
  pointer-events: none;

  .privacy-icon {
    font-size: 24px;
    color: var(--theme-warning);
    margin-bottom: 4px;
    opacity: 0.9;
  }

  .privacy-text {
    font-size: 10px;
    color: var(--theme-text-secondary);
    font-weight: 500;
    text-align: center;
  }
}

.video-preview-container {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 12px;
  background-color: var(--theme-canvas);
  border-radius: 8px;
  overflow: hidden;
}

.video-player {
  width: 100%;
  height: 50vh;
  border-radius: 4px;
  object-fit: contain;
  background: var(--theme-canvas);
}

.video-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 20px;
  color: var(--theme-text-muted);

  .loading-icon {
    font-size: 24px;
    margin-bottom: 8px;
    animation: spin 1s linear infinite;
  }

  p {
    font-size: 14px;
    margin-top: 8px;
  }
}

.video-info {
  margin-top: 16px;
  padding: 10px 12px;
  border-radius: var(--ds-radius-md);
  font-size: 13px;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  background: var(--ds-bg-2);
  border: 1px solid var(--ds-border-light);

  .info-item {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    background: var(--ds-bg-3);
    border-radius: var(--ds-radius-sm);
    border: 1px solid var(--ds-border-faint);
    color: var(--ds-text-secondary);

    .label {
      font-weight: 500;
      color: var(--ds-text-tertiary);
      font-size: 11px;
    }

    .value {
      color: var(--ds-text-primary);
      font-size: 12px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
  }

  @media (max-width: 768px) {
    gap: 8px;
    padding: 8px;

    .info-item {
      padding: 3px 6px;
      font-size: 11px;

      .label,
      .value {
        font-size: 11px;
      }
    }
  }
}

/* 视频对话框在移动设备上的优化 */
:deep(.video-preview-dialog) {
  @media (max-width: 768px) {
    --el-dialog-width: 95% !important;
  }

  @media (max-width: 480px) {
    --el-dialog-width: 98% !important;
  }
}

@media (max-width: 768px) {
  .video-preview-container {
    padding: 8px;
  }

  .video-player {
    height: 40vh;
  }
}

/* ===== 相册访问验证弹窗 ===== */
:deep(.album-access-dialog) {
  .el-dialog {
    background: var(--theme-surface-overlay);
    backdrop-filter: blur(24px);
    border: 1px solid var(--theme-border);
    border-radius: var(--theme-radius-xl);
    box-shadow: var(--theme-shadow-lg);
    overflow: hidden;
  }

  .el-dialog__header {
    display: none;
  }

  .el-dialog__body {
    padding: 0;
  }
}

.access-dialog-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 32px 28px 24px;
}

.access-icon {
  width: 56px;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  background: var(--theme-warning-soft);
  border: 1px solid var(--theme-warning-border);
  margin-bottom: 16px;
  color: var(--theme-warning);
}

.access-icon svg {
  width: 28px;
  height: 28px;
}

.access-title {
  font-size: 17px;
  font-weight: 600;
  color: var(--theme-text-primary);
  margin: 0 0 8px;
}

.access-desc {
  font-size: 13px;
  color: var(--theme-text-muted);
  margin: 0 0 20px;
  text-align: center;
  line-height: 1.5;

  strong {
    color: var(--theme-text-secondary);
    font-weight: 600;
  }
}

.access-input {
  width: 100%;
  margin-bottom: 6px;

  :deep(.el-input__wrapper) {
    background: var(--theme-surface-soft);
    border: 1px solid var(--theme-border);
    border-radius: 10px;
    box-shadow: none;
    padding: 4px 12px;
    transition: border-color 0.2s ease;

    &:hover {
      border-color: var(--theme-brand-border);
    }

    &.is-focus {
      border-color: var(--theme-brand-accent);
      box-shadow: 0 0 0 2px var(--theme-focus-ring);
    }
  }

  :deep(.el-input__inner) {
    color: var(--theme-text-primary);
    font-size: 14px;

    &::placeholder {
      color: var(--theme-text-disabled);
    }
  }
}

.access-error {
  font-size: 12px;
  color: var(--theme-danger);
  margin: 4px 0 0;
  align-self: flex-start;
}

.access-actions {
  display: flex;
  gap: 10px;
  width: 100%;
  margin-top: 20px;

  .access-btn {
    flex: 1;
    border-radius: 10px;
    height: 38px;
    font-size: 14px;
    font-weight: 500;
  }

  .cancel-btn {
    background: var(--theme-surface-soft);
    border: 1px solid var(--theme-border);
    color: var(--theme-text-secondary);

    &:hover {
      background: var(--theme-surface-hover);
      color: var(--theme-text-primary);
    }
  }

  .confirm-btn {
    background: var(--theme-brand);
    border: none;
    color: var(--theme-text-inverse);

    &:hover {
      background: var(--theme-brand-hover);
    }
  }
}

.album-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  flex: none;
  padding: 7px 20px;
  border-bottom: 1px solid var(--ds-border-light);
  font-size: 12px;
  color: var(--ds-text-secondary);
}
.album-filters select,
.album-filters button {
  max-width: 180px;
  font: inherit;
  color: inherit;
  border: 1px solid var(--ds-border-light);
  border-radius: 8px;
  padding: 5px 9px;
  background: var(--ds-bg-2);
  cursor: pointer;
}
.album-filters button {
  margin-left: auto;
}
.album-filters button:hover {
  color: var(--ds-text-primary);
}
</style>
