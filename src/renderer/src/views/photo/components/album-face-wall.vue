<template>
  <AppActionButton
    variant="ghost"
    ui-size="compact"
    :disabled="!photos.length"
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
    title="面孔墙"
  >
    <div class="wall-heading">
      <strong>{{ album.name }}</strong
      ><span>{{ items.length }} 张有面孔记录</span>
    </div>
    <p>仅查看本相册已加载的照片，依据 QQ 空间已有的面孔记录，不识别人物身份。</p>
    <div class="wall-body" :aria-busy="pending">
      <LoadingState v-if="pending && !items.length" text="正在读取照片详情…" />
      <EmptyState
        v-else-if="!items.length"
        :title="error || (checked < total ? '部分照片详情不可用' : '暂未找到有面孔记录的照片')"
        size="small"
      />
      <div v-else class="wall-grid">
        <figure v-for="(item, i) in items" :key="item.id">
          <el-image
            v-if="!privacy.privacyMode"
            :src="item.pre"
            fit="cover"
            :preview-src-list="urls"
            :initial-index="i"
            preview-teleported
            loading="lazy"
            :alt="'第 ' + (i + 1) + ' 张照片'"
          />
          <div v-else class="hidden-picture"><EyeOff :size="19" aria-label="隐私模式" /></div>
          <figcaption>{{ item.count }} 处面孔记录</figcaption>
        </figure>
      </div>
    </div>
    <template #footer>
      <div class="wall-footer">
        <span role="status"
          >{{ error || (pending ? '正在查看' : '已查看') }} {{ checked }} / {{ total }} 张</span
        >
        <el-button v-if="pending" @click="stop">停止</el-button>
        <el-button v-else-if="error || checked < total" @click="attempt++">重新查看</el-button>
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
</template>

<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { ScanFace, FileDown, EyeOff } from '@lucide/vue'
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
const urls = computed(() => items.value.map((item) => item.url))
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
  if (!open) return
  const version = ++generation
  const active = () => generation === version
  pending.value = true
  error.value = ''
  try {
    await collectAlbumFaces({
      photos: props.photos,
      albumId: props.album.id,
      read: (data) => window.QzoneAPI.getSpaceHistory(data, { background: true }),
      active,
      progress: (state) => {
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
    props.album.name + ' · 已查看 ' + checked.value + ' / ' + total.value + ' 张照片'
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
</style>
