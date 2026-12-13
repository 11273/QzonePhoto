<template>
  <AppActionButton ui-size="compact" title="查看老应用、历史装扮和访客记录" @click="visible = true">
    <History :size="14" aria-hidden="true" />空间记录
  </AppActionButton>
  <el-dialog
    v-model="visible"
    align-center
    append-to-body
    width="min(720px,92vw)"
    title="空间记录"
    class="history-dialog"
    destroy-on-close
  >
    <nav class="history-tabs" aria-label="空间记录栏目">
      <button
        v-for="(icon, key) in tabs"
        :key="key"
        type="button"
        :aria-pressed="active === key"
        @click="active = key"
      >
        <component :is="icon" :size="15" aria-hidden="true" />{{ recordLabels[key] }}
      </button>
    </nav>
    <div v-if="visiting" class="visit-filter">
      <button
        v-for="(label, key) in directions"
        :key="key"
        type="button"
        :aria-pressed="direction === key"
        @click="direction = key"
      >
        {{ label }}
      </button>
    </div>
    <p class="history-hint">{{ hint }}</p>
    <div
      :key="active + direction"
      class="history-body"
      :aria-busy="loading"
      @scroll.passive="onScroll"
    >
      <LoadingState
        v-if="loading && !rows.length"
        :text="'正在读取' + recordLabels[active] + '…'"
      />
      <template v-else>
        <EmptyState
          v-if="!rows.length"
          size="small"
          :title="failure ? '读取失败' : '暂无可见的' + recordLabels[active]"
          :description="failure"
        >
          <el-button v-if="failure" @click="retry">重试</el-button>
        </EmptyState>
        <div v-else-if="active === 'dress'" class="dress-grid">
          <article v-for="row in rows" :key="row.id" class="dress-card">
            <div class="dress-heading">
              <strong>{{ formatDateWithYear(row.time) || '未记录日期' }}</strong>
              <small>{{ row.count }} 件装扮</small>
            </div>
            <div class="dress-images">
              <el-image
                v-for="(url, i) in row.pictures"
                :key="url"
                :src="url"
                fit="contain"
                :preview-src-list="row.pictures"
                :initial-index="i"
                preview-teleported
                :alt="'装扮素材 ' + (i + 1)"
              >
                <template #error><span class="missing">预览暂不可用</span></template>
              </el-image>
              <span v-if="!row.pictures.length" class="missing">无可预览的素材</span>
            </div>
          </article>
        </div>
        <ul v-else class="history-list">
          <li v-for="row in rows" :key="row.id || row.key || row.uin">
            <span v-if="!visiting" class="app-icon"><Gamepad2 :size="17" /></span>
            <el-avatar
              v-else
              :size="30"
              :src="row.anonymous || privacy.privacyMode ? '' : row.img"
              >{{ row.anonymous ? '隐' : '访' }}</el-avatar
            >
            <div>
              <strong>{{
                visiting && privacy.privacyMode && !row.anonymous
                  ? '访客昵称已隐藏'
                  : row.name || row.uin
              }}</strong>
              <small v-if="!visiting">{{ appDates(row) }}</small>
              <small v-else>{{
                row.time
                  ? formatDateWithYear(row.time) + ' ' + formatTime(row.time)
                  : '未提供访问时间'
              }}</small>
            </div>
          </li>
        </ul>
        <div v-if="visiting && rows.length && (hasMore || failure)" class="next-page">
          <span v-if="failure">{{ failure }}</span>
          <el-button :loading="loading" @click="loadMore(direction)">{{
            failure ? '重试' : '查看更多'
          }}</el-button>
        </div>
      </template>
    </div>
    <template #footer>
      <div class="history-actions">
        <span>已加载 {{ rows.length }} 条</span>
        <AppActionButton
          ui-size="compact"
          data-holiday-action="archive"
          :disabled="!rows.length || loading"
          @click="save"
        >
          <FileDown :size="14" aria-hidden="true" />{{ archive.busy ? '查看保存进度' : '离线保存' }}
        </AppActionButton>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import { FileDown, Gamepad2, History, Palette, Footprints } from '@lucide/vue'
import AppActionButton from '@renderer/components/AppActionButton/index.vue'
import LoadingState from '@renderer/components/LoadingState/index.vue'
import EmptyState from '@renderer/components/EmptyState/index.vue'
import { usePrivacyStore } from '@renderer/store/privacy.store'
import { useArchiveStore } from '@renderer/store/archive.store'
import { useUserStore } from '@renderer/store/user.store'
import { formatDateWithYear, formatTime } from '@renderer/utils/formatters'
import { resolveSelfQzoneUin } from '@renderer/utils/qzone-identity'
import { appDates, recordLabels, saveHistory } from '@renderer/utils/historyArchive'

const props = defineProps({
  visitor: { type: Object, required: true },
  loadMore: { type: Function, required: true }
})
const privacy = usePrivacyStore()
const archive = useArchiveStore()
const user = useUserStore()
const currentAccount = () => resolveSelfQzoneUin(user)
const tabs = { apps: Gamepad2, dress: Palette, visitors: Footprints }
const directions = { incoming: '谁看过我', outgoing: '我看过谁' }
const visible = ref(false)
const active = ref('apps')
const direction = ref('incoming')
const records = shallowRef([])
const pending = ref(false)
const error = ref('')
const attempt = ref(0)
const visiting = computed(() => active.value === 'visitors')
const rows = computed(() => (visiting.value ? props.visitor[direction.value] : records.value))
const loading = computed(() =>
  visiting.value ? props.visitor.loading || props.visitor.listLoading : pending.value
)
const failure = computed(() =>
  visiting.value ? props.visitor[direction.value + 'Error'] : error.value
)
const hasMore = computed(
  () => props.visitor[direction.value + 'Page'] < props.visitor[direction.value + 'TotalPages']
)
const hint = computed(() => {
  if (active.value === 'apps')
    return '按最近使用或添加时间排列。没有时间的应用仅代表它出现在空间列表中。'
  if (active.value === 'dress')
    return '按保存日期展示当时的装扮素材。点击图片可放大，当前主题保持不变。'
  const v = props.visitor
  return [
    v.blockedCount != null && '空间被挡 ' + v.blockedCount + ' 次',
    v.albumBlocked != null && '相册被挡 ' + v.albumBlocked + ' 次',
    '仅显示当前账号可见的访问记录'
  ]
    .filter(Boolean)
    .join(' · ')
})
watch([visible, active, currentAccount, attempt], async ([open, kind, uin], _, onCleanup) => {
  let current = true
  onCleanup(() => {
    current = false
  })
  error.value = ''
  records.value = []
  if (!open || !uin || kind === 'visitors') return
  pending.value = true
  try {
    const result = await window.QzoneAPI.getSpaceHistory({ kind }, { background: true })
    if (!current) return
    if (result?.code !== 0 || !Array.isArray(result.items)) throw new Error('请稍后重试')
    records.value = result.items
  } catch (e) {
    if (current) error.value = e.message || '暂时无法读取，请稍后重试'
  } finally {
    if (current) pending.value = false
  }
})
function onScroll({ target }) {
  if (
    visiting.value &&
    hasMore.value &&
    !loading.value &&
    !failure.value &&
    target.scrollHeight - target.scrollTop - target.clientHeight < 70
  )
    props.loadMore(direction.value)
}
function retry() {
  if (visiting.value) props.loadMore(direction.value, { reset: true })
  else attempt.value++
}
function save() {
  const items = visiting.value
    ? rows.value.map((row) => ({ ...row, direction: direction.value }))
    : rows.value
  const description = visiting.value
    ? directions[direction.value] + ' · ' + hint.value
    : 'QQ 空间保存的' + recordLabels[active.value]
  saveHistory(archive, currentAccount, active.value, items, description)
  visible.value = false
}
</script>

<style scoped>
.history-tabs,
.visit-filter,
.history-actions,
.dress-heading,
.history-list li,
.next-page {
  display: flex;
  align-items: center;
  gap: 10px;
}
.history-tabs {
  border-bottom: 1px solid var(--theme-border-subtle);
  gap: 18px;
}
.history-tabs button,
.visit-filter button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: none;
  color: var(--theme-text-secondary);
  cursor: pointer;
  white-space: nowrap;
}
.history-tabs button {
  padding: 8px 4px 10px;
  border-bottom: 2px solid transparent;
}
.history-tabs button[aria-pressed='true'] {
  border-color: var(--theme-brand-accent);
  color: var(--theme-text-primary);
  font-weight: 600;
}
.history-tabs button[aria-pressed='true'] svg,
.history-tabs button:hover,
.visit-filter button:hover {
  color: var(--theme-brand-accent);
}
.visit-filter {
  margin-top: 14px;
  gap: 4px;
}
.visit-filter button {
  padding: 6px 12px;
  border-radius: 6px;
}
.visit-filter button[aria-pressed='true'],
.app-icon {
  color: var(--theme-brand-accent);
  background: color-mix(in srgb, var(--theme-brand-accent) 12%, transparent);
}
.history-hint,
.history-actions,
.history-body small,
.missing,
.next-page {
  color: var(--theme-text-muted);
  font-size: 12px;
}
.history-hint {
  margin: 12px 0;
  line-height: 1.6;
}
.history-body {
  height: min(46vh, 410px);
  overflow: auto;
  overscroll-behavior: contain;
  user-select: text;
  color: var(--theme-text-primary);
}
.history-body strong,
.history-body small {
  display: block;
  overflow-wrap: anywhere;
}
.history-body strong {
  font-size: 14px;
  font-weight: 550;
}
.history-body small {
  line-height: 1.5;
  margin-top: 3px;
}
.history-actions,
.dress-heading {
  justify-content: space-between;
}
.history-list {
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(275px, 100%), 1fr));
  column-gap: 16px;
}
.history-list li {
  padding: 11px 2px;
  border-bottom: 1px solid var(--theme-border-subtle);
}
.app-icon {
  display: grid;
  place-items: center;
  flex: 0 0 32px;
  height: 32px;
  border-radius: 9px;
}
.dress-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(265px, 100%), 1fr));
  gap: 12px;
  align-items: start;
}
.dress-card {
  background: var(--theme-surface-soft);
  border: 1px solid var(--theme-border-subtle);
  border-radius: 12px;
  padding: 12px;
}
.dress-images {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
  margin-top: 12px;
}
.dress-images .el-image {
  display: grid;
  place-items: center;
  width: 100%;
  min-width: 0;
  overflow: hidden;
  aspect-ratio: 1.8;
  border-radius: 6px;
  background: var(--theme-canvas);
}
.dress-images .el-image:first-child,
.missing {
  grid-column: 1/-1;
}
.next-page {
  justify-content: center;
  padding: 12px;
}
</style>
