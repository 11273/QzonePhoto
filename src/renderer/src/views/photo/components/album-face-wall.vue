<template>
  <AppActionButton
    variant="ghost"
    ui-size="compact"
    :disabled="source ? !source.available() : !photos.length"
    @click="visible = true"
  >
    <ScanFace :size="15" aria-hidden="true" />面孔墙
  </AppActionButton>
  <el-dialog
    v-model="visible"
    align-center
    append-to-body
    destroy-on-close
    width="min(740px,92vw)"
    class="album-face-wall"
    :close-on-press-escape="!previewOpen"
    title="面孔墙"
  >
    <div class="wall-heading">
      <strong><QzoneDisplayName :name="album.name" /></strong
      ><span>{{ items.length }} 张有面孔记录</span>
    </div>
    <p>按整本相册查找，跳过视频。点照片看大图，点下方的面孔数量查看位置。</p>
    <div class="wall-body" :aria-busy="pending">
      <div v-if="detail && !privacy.privacyMode" class="face-detail">
        <div class="detail-heading">
          <el-button size="small" @click="detail = null"><ChevronLeft :size="14" />返回</el-button>
          <span
            >{{ detail.count }} 处面孔 ·
            {{
              detail.boxes.length
                ? '标出了 ' + detail.boxes.length + ' 处位置'
                : 'QQ 空间未提供位置'
            }}</span
          >
          <el-button size="small" @click="openPreview(items.indexOf(detail))">查看大图</el-button>
        </div>
        <div class="face-stage">
          <img :src="detail.url" alt="面孔所在照片" />
          <span
            v-for="(box, n) in detail.boxes"
            :key="n"
            class="face-position"
            :style="{
              left: box.left + '%',
              top: box.top + '%',
              width: box.width + '%',
              height: box.height + '%'
            }"
          >
            <b>{{ n + 1 }}</b>
          </span>
        </div>
      </div>
      <LoadingState v-else-if="pending && !items.length" text="正在读取照片详情…" />
      <EmptyState
        v-else-if="!items.length"
        :title="error || (more || checked < total ? '未读完全部照片' : '暂未找到有面孔记录的照片')"
        size="small"
      />
      <div v-else class="wall-grid">
        <figure v-for="(item, i) in items" :key="item.id">
          <button
            v-if="!privacy.privacyMode"
            class="wall-picture"
            type="button"
            :aria-label="'预览第 ' + (i + 1) + ' 张照片'"
            @click="openPreview(i)"
          >
            <el-image :src="item.pre" fit="cover" loading="lazy" alt="" />
          </button>
          <div v-else class="hidden-picture"><EyeOff :size="19" aria-label="隐私模式" /></div>
          <figcaption>
            <button
              type="button"
              :disabled="privacy.privacyMode"
              class="face-link"
              @click="detail = item"
            >
              <ScanFace :size="13" />{{ item.count }} 处面孔记录<ChevronRight :size="12" />
            </button>
          </figcaption>
        </figure>
      </div>
    </div>
    <template #footer>
      <div class="wall-footer">
        <span role="status"
          >{{ error || (pending ? '正在查看' : '已查看') }} {{ checked }} 张{{
            more ? ' · 继续读取整册' : ' / 共 ' + total + ' 张'
          }}</span
        >
        <el-button v-if="pending" @click="stop">停止</el-button>
        <el-button v-else-if="error || more || checked < total" @click="attempt++"
          >重新查看</el-button
        >
        <AppActionButton
          ui-size="compact"
          data-holiday-action="archive"
          :disabled="!items.length || pending"
          @click="save"
          ><FileDown :size="14" />{{ archive.busy ? '查看保存进度' : '离线保存' }}</AppActionButton
        >
      </div>
    </template>
  </el-dialog>
  <MediaPreview
    v-if="!privacy.privacyMode"
    :visible="previewOpen"
    :items="previewItems"
    :initial-index="previewIndex"
    :download-item="source?.download"
    @update:visible="previewOpen = $event"
  />
</template>

<script setup>
import QzoneDisplayName from '@renderer/components/QzoneDisplayName/index.vue'
import MediaPreview from '@renderer/components/MediaPreview/index.vue'
import { computed, ref, shallowRef, watch, inject } from 'vue'
import { ChevronLeft, ChevronRight, ScanFace, FileDown, EyeOff } from '@lucide/vue'
import AppActionButton from '@renderer/components/AppActionButton/index.vue'
import LoadingState from '@renderer/components/LoadingState/index.vue'
import EmptyState from '@renderer/components/EmptyState/index.vue'
import { useUserStore } from '@renderer/store/user.store'
import { usePrivacyStore } from '@renderer/store/privacy.store'
import { useArchiveStore } from '@renderer/store/archive.store'
import { resolveSelfQzoneUin } from '@renderer/utils/qzone-identity'
import { saveHistory } from '@renderer/utils/historyArchive'
import { collectAlbumFaces } from '@renderer/utils/albumFaces'
const props = defineProps({
  album: { type: Object, required: true },
  photos: { type: Array, required: true }
})
const user = useUserStore()
const privacy = usePrivacyStore()
const archive = useArchiveStore()
const currentAccount = () => resolveSelfQzoneUin(user)
const visible = ref(false)
const pending = ref(false)
const items = shallowRef([])
const source = inject('faceAlbumSource', null)
const detail = shallowRef(null)
const more = ref(false)
const previewIndex = ref(0)
const previewOpen = ref(false)
const previewItems = computed(() =>
  items.value.map((item) => ({
    type: 'image',
    thumb: item.pre,
    ...source?.preview(item.photo),
    src: item.url,
    title: item.name || props.album.name,
    subtitle: item.count + ' 处面孔记录'
  }))
)
function openPreview(index) {
  previewIndex.value = index
  previewOpen.value = true
}
watch(
  () => privacy.privacyMode,
  () => {
    previewOpen.value = false
    detail.value = null
  }
)
const total = ref(0)
const checked = ref(0)
const error = ref('')
const attempt = ref(0)
let generation = 0
function stop() {
  generation++
  pending.value = false
}
watch([visible, attempt], async ([open], _, onCleanup) => {
  onCleanup(stop)
  detail.value = null
  previewOpen.value = false
  items.value = []
  more.value = false
  total.value = checked.value = 0
  if (!open) return
  const version = ++generation
  const active = () => generation === version
  pending.value = true
  error.value = ''
  try {
    await collectAlbumFaces({
      photos: props.photos,
      source,
      albumId: props.album.id,
      read: (data) => window.QzoneAPI.getSpaceHistory(data, { background: true }),
      active,
      progress: (state) => {
        more.value = state.more
        items.value = state.items
        checked.value = state.checked
        total.value = state.total
      }
    })
  } catch {
    if (active()) error.value = '照片详情读取中断'
  } finally {
    if (active()) pending.value = false
  }
})
function save() {
  saveHistory(
    archive,
    currentAccount,
    'faces',
    items.value,
    props.album.name +
      ' · 已查看 ' +
      checked.value +
      ' 张照片' +
      (more.value || checked.value < total.value || error.value ? ' · 部分记录' : '')
  )
  visible.value = false
}
</script>
<style scoped>
.wall-heading,
.wall-footer {
  display: flex;
  align-items: center;
  gap: 10px;
}
.wall-heading strong {
  color: var(--theme-text-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
}
.wall-heading span,
.wall-footer span {
  white-space: nowrap;
  margin-right: auto;
}
.wall-heading span,
.wall-footer span,
p,
figcaption {
  color: var(--theme-text-muted);
  font-size: 12px;
}
.wall-body {
  height: min(46vh, 420px);
  overflow: auto;
  overscroll-behavior: contain;
}
.wall-body > :is(.empty-state, .loading-state) {
  box-sizing: border-box;
  height: 100%;
}
.wall-body :deep(.empty-title) {
  margin-bottom: 0;
}
.wall-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(134px, 1fr));
  gap: 14px;
}
figure {
  min-width: 0;
  margin: 0;
}
.el-image,
.hidden-picture {
  width: 100%;
  overflow: hidden;
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  background: var(--theme-surface-soft);
  border-radius: 9px;
}
figcaption {
  margin-top: 6px;
}
.wall-picture,
.face-link {
  border: 0;
  background: none;
  cursor: pointer;
  color: inherit;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0;
}
.wall-picture {
  width: 100%;
  cursor: zoom-in;
}
.face-link {
  padding: 4px 2px;
  max-width: 100%;
  font: inherit;
  color: var(--theme-text-secondary);
}
.face-link:hover {
  color: var(--theme-brand-accent);
}
.face-detail {
  display: grid;
  justify-items: center;
  gap: 10px;
}
.detail-heading {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--theme-text-secondary);
  font-size: 12px;
}
.face-stage {
  position: relative;
  max-width: 100%;
}
.face-stage img {
  display: block;
  max-width: 100%;
  max-height: min(calc(46vh - 44px), 376px);
  border-radius: 8px;
}
.face-position {
  position: absolute;
  border: 2px solid var(--theme-brand-accent);
  outline: 1px solid var(--theme-surface);
  border-radius: 14%;
  pointer-events: none;
}
.face-position b {
  position: absolute;
  left: -2px;
  top: -2px;
  border-radius: 5px;
  background: var(--theme-surface-overlay);
  color: var(--theme-brand-accent);
  font-size: 11px;
  padding: 0 4px;
}
</style>
