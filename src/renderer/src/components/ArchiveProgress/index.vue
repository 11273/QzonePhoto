<template>
  <Transition name="archive-progress">
    <section
      v-if="archive.visible && job"
      class="archive-progress"
      :class="{ 'is-collapsed': !archive.expanded }"
      role="region"
      aria-label="离线保存进度"
    >
      <header class="archive-progress-header">
        <button
          class="archive-progress-summary"
          type="button"
          :aria-expanded="archive.expanded"
          :aria-label="archive.expanded ? '收起离线保存进度' : '展开离线保存进度'"
          @click="archive.expanded = !archive.expanded"
        >
          <span
            class="archive-progress-icon"
            :class="{ 'is-finished': finished, 'is-warning': hasIssue }"
          >
            <Check v-if="finished && !hasIssue" :size="18" />
            <CircleAlert v-else-if="hasIssue" :size="18" />
            <FileDown v-else :size="18" />
          </span>
          <span class="archive-progress-heading"
            ><strong :title="title">{{ title }}</strong
            ><small v-if="archive.expanded">{{ job.label }} · {{ job.count }} 条记录</small></span
          >
          <ChevronDown
            :size="15"
            class="archive-progress-chevron"
            :class="{ 'is-collapsed': !archive.expanded }"
          />
        </button>
        <span class="archive-progress-dismiss-slot"
          ><button
            v-if="canDismiss"
            class="archive-progress-close"
            type="button"
            aria-label="关闭离线保存进度"
            title="仅关闭进度，已保存的文件不会删除"
            @click="archive.visible = false"
          >
            <X :size="16" /></button
        ></span>
      </header>
      <div class="archive-progress-meters">
        <p
          v-if="archive.expanded && job.rangeLabel"
          class="archive-progress-range"
          :title="job.rangeLabel"
        >
          {{ job.rangeLabel }}
        </p>
        <div v-for="meter in meters" :key="meter.key" class="archive-meter">
          <div
            class="archive-meter-label"
            :title="meter.key === 'current' ? statusText : meter.label"
            :role="!archive.expanded && meter.key === 'current' ? 'status' : undefined"
            :aria-live="!archive.expanded && meter.key === 'current' ? 'polite' : undefined"
          >
            <span>{{
              !archive.expanded && meter.key === 'sections' ? '整体进度' : meter.label
            }}</span
            ><small>{{ meterText(meter) }}</small>
          </div>
          <div
            class="archive-meter-track"
            role="progressbar"
            :aria-label="meter.label"
            :aria-valuemin="0"
            :aria-valuemax="meter.total"
            :aria-valuenow="meter.indeterminate ? undefined : meter.value"
            :aria-valuetext="meter.text"
          >
            <span
              :class="{ 'is-indeterminate': meter.indeterminate }"
              :style="
                meter.indeterminate
                  ? undefined
                  : { transform: `scaleX(${meter.total ? meter.value / meter.total : 0})` }
              "
            />
          </div>
        </div>
        <p
          v-if="!archive.expanded && meters.length < 2"
          class="archive-compact-activity"
          role="status"
          aria-live="polite"
          :title="compactActivity"
        >
          {{ compactActivity }}
        </p>
      </div>
      <template v-if="archive.expanded">
        <div class="archive-progress-body">
          <div class="archive-progress-steps" aria-label="保存步骤">
            <span :class="{ active: collecting, done: !!job.taskId }"><i />读取内容</span>
            <span class="archive-step-line" />
            <span :class="{ active: !!job.taskId && !finished, done: job.state === 'completed' }"
              ><i />保存到本地</span
            >
          </div>
          <p
            v-if="statusText !== job.error"
            class="archive-progress-stage"
            role="status"
            aria-live="polite"
          >
            {{ statusText }}
          </p>
          <template v-if="collecting">
            <ul class="archive-progress-sections" aria-label="栏目读取进度">
              <li v-for="section in job.sections" :key="section.key" :class="`is-${section.state}`">
                <Check v-if="section.state === 'done'" :size="13" />
                <CircleAlert v-else-if="section.state === 'partial'" :size="13" />
                <span v-else class="archive-section-dot" />
                <div class="archive-section-copy">
                  <div class="archive-section-heading">
                    <span>{{ section.label }}</span
                    ><small>{{
                      section.state === 'waiting'
                        ? '等待中'
                        : `${section.count}${section.maxItems ? `/${section.maxItems}` : ''} 条`
                    }}</small>
                  </div>
                  <p
                    v-if="section.warnings?.length"
                    class="archive-section-warning"
                    :title="section.warnings.map(archiveWarningText).join('\n')"
                  >
                    {{ archiveWarningText(section.warnings[0]) }}
                  </p>
                </div>
              </li>
            </ul>
          </template>
          <p v-if="job.error" class="archive-progress-error" role="alert">{{ job.error }}</p>
          <details v-if="job.warnings.length" class="archive-progress-warnings">
            <summary>部分内容未读全，已保留可读取部分</summary>
            <ul>
              <li v-for="warning in job.warnings" :key="warning">
                {{ archiveWarningText(warning) }}
              </li>
            </ul>
          </details>
          <p v-if="collecting" class="archive-progress-hint">可以继续浏览，整理好后会自动保存。</p>
          <p v-else-if="job.state === 'save-error'" class="archive-progress-hint">
            保持客户端开启，重试保存无需重新采集。
          </p>
        </div>
        <footer class="archive-progress-actions">
          <template v-if="collecting">
            <button type="button" :disabled="job.state === 'stopping'" @click="archive.stop()">
              {{ job.state === 'stopping' ? '正在结束读取…' : '停止读取并保存' }}
            </button>
            <button
              type="button"
              class="is-primary"
              title="仅收起进度，采集和保存会继续"
              @click="archive.expanded = false"
            >
              收起进度
            </button>
          </template>
          <button
            v-else-if="job.state === 'save-error'"
            type="button"
            class="is-primary"
            @click="archive.retry()"
          >
            重试保存
          </button>
          <template v-else-if="job.taskId">
            <button
              v-if="job.state === 'completed'"
              type="button"
              class="is-primary"
              @click="openArchive"
            >
              查看离线内容
            </button>
            <button
              type="button"
              :class="{ 'is-primary': job.state !== 'completed' }"
              @click="downloads.showManager()"
            >
              下载管理
            </button>
          </template>
          <button v-else-if="finished" type="button" @click="archive.visible = false">关闭</button>
        </footer>
      </template>
    </section>
  </Transition>
</template>

<script setup>
import { computed, onUnmounted, watch } from 'vue'
import { Check, ChevronDown, CircleAlert, FileDown, X } from '@lucide/vue'
import { ElMessage } from 'element-plus'
import { useArchiveStore } from '@renderer/store/archive.store'
import { useDownloadStore } from '@renderer/store/download.store'
import { archiveWarningText } from '@renderer/utils/spaceArchive'

const archive = useArchiveStore()
const downloads = useDownloadStore()
const job = computed(() => archive.job)
const collecting = computed(() => ['collecting', 'stopping'].includes(job.value?.state))
const canDismiss = computed(() => !collecting.value && job.value?.state !== 'submitting')
const finished = computed(() =>
  ['completed', 'read-error', 'stopped', 'removed', 'cancelled'].includes(job.value?.state)
)
const hasIssue = computed(
  () =>
    !!job.value?.error ||
    !!job.value?.warnings.length ||
    !!job.value?.sections.some((section) => section.state === 'partial' || section.warnings?.length)
)
const title = computed(
  () =>
    ({
      collecting: '正在整理离线内容',
      stopping: '正在保留已读取内容',
      submitting: '正在开始保存',
      'save-error': '内容已整理，等待保存',
      'read-error': '暂时无法读取',
      stopped: '已停止读取',
      queued: '已加入下载队列',
      waiting: '等待保存到本地',
      downloading: '正在保存到本地',
      paused: '已暂停保存',
      error: '部分文件未保存',
      cancelled: '保存已取消',
      removed: '保存任务已移除',
      completed: hasIssue.value ? '已保存可读取的内容' : '已保存到本地'
    })[job.value?.state] || '离线保存'
)
const statusText = computed(() =>
  job.value?.state === 'stopping' ? '结束当前读取后，自动保存已获取的内容。' : job.value?.stage
)
const compactActivity = computed(() => job.value?.error || statusText.value || title.value)
const meterText = (meter) => {
  if (archive.expanded || meter.key === 'current') return meter.text
  if (meter.key === 'sections')
    return `${meter.value}/${job.value.sections.length} 栏 · ${job.value.count} 条`
  return `${meter.text} · ${job.value.count} 条`
}
const meters = computed(() => {
  const current = job.value
  if (!current) return []
  if (!collecting.value && current.taskId)
    return [
      {
        key: 'files',
        label: '本地保存进度',
        total: 100,
        value: current.progress,
        text: `${current.progress}%`
      }
    ]
  if (['submitting', 'save-error'].includes(current.state))
    return [
      {
        key: 'files',
        label: '保存到本地',
        total: 100,
        value: 0,
        text: current.state === 'save-error' ? '等待重试' : '准备中',
        indeterminate: current.state === 'submitting'
      }
    ]
  const total = current.sections.length
  const value = Math.min(total, current.completedSections)
  const result = [
    {
      key: 'sections',
      label: '栏目读取进度',
      total: total || 1,
      value,
      text: `${value}/${total} 栏已处理`
    }
  ]
  const section = current.sections.find((item) => item.state === 'reading')
  if (!section || !collecting.value) return result
  const target = section.total ?? (section.phase === 'records' ? section.maxItems || null : null)
  const known = Number(target) > 0
  const processed = Number(section.processed) || 0
  const phase =
    section.detailLabel ||
    { records: '读取记录', details: '整理正文', interactions: '评论与点赞' }[section.phase] ||
    '读取记录'
  result.push({
    key: 'current',
    label: `${section.label} · ${phase}`,
    total: known ? Number(target) : 100,
    value: known ? Math.min(processed, Number(target)) : 0,
    text: known
      ? `${processed}/${target}${section.phase === 'records' && section.maxItems === target ? ' 条上限' : ' 条'}`
      : `已读取 ${section.count} 条`,
    indeterminate: !known
  })
  return result
})
let timer
let disposed = false
const refresh = async () => {
  clearTimeout(timer)
  const current = job.value
  if (disposed || !current?.taskId || finished.value) return
  try {
    const result = await window.QzoneAPI.download.getTasks?.({ taskId: current.taskId })
    const task = result?.tasks?.find((task) => task.id === current.taskId)
    archive.syncTask(
      task ||
        (Array.isArray(result?.tasks) && !result.tasks.length
          ? { id: current.taskId, deleted: true }
          : null),
      current.id
    )
  } catch {
    // A transient status read must not interrupt the existing download task.
  }
  if (!disposed && job.value?.id === current.id && !finished.value)
    timer = setTimeout(refresh, 1500)
}
watch(() => job.value?.taskId, refresh, { immediate: true })
onUnmounted(() => {
  disposed = true
  clearTimeout(timer)
})
const openArchive = async () => {
  try {
    const result = await window.QzoneAPI.download.openFeedArchive(job.value.taskId)
    if (result?.success === false) throw new Error(result.error || '请从下载管理打开')
  } catch (error) {
    ElMessage.error(error.message || '暂时无法打开离线内容')
  }
}
</script>

<style lang="scss" scoped>
.archive-progress {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 1900;
  width: min(380px, calc(100vw - 28px));
  max-height: calc(100dvh - 96px);
  height: min(480px, calc(100dvh - 96px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--theme-text-primary);
  background: var(--theme-surface-raised);
  border: 1px solid var(--theme-border-strong);
  border-radius: var(--theme-radius-lg);
  box-shadow: var(--theme-shadow-md);
  font-size: 13px;
  &.is-collapsed {
    width: min(300px, calc(100vw - 28px));
    height: 114px;
    .archive-progress-header {
      height: 44px;
      padding: 8px 12px;
    }
    .archive-progress-icon {
      width: 26px;
      height: 26px;
      border-radius: 7px;
    }
    .archive-progress-heading strong {
      font-size: 13px;
      line-height: 18px;
    }
    .archive-progress-summary {
      gap: 8px;
    }
    .archive-progress-meters {
      flex: 1;
      block-size: auto;
      display: grid;
      grid-template-rows: 24px 24px;
      row-gap: 6px;
      padding: 0 12px 8px;
    }
    .archive-meter + .archive-meter {
      margin-top: 0;
    }
    .archive-meter-label {
      line-height: 14px;
      margin-bottom: 4px;
      span {
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
  }
  button {
    font: inherit;
    cursor: pointer;
  }
  button:focus-visible,
  summary:focus-visible {
    outline: 2px solid var(--theme-focus);
    outline-offset: -2px;
  }
}
.archive-progress-header {
  flex-shrink: 0;
  height: 66px;
  display: flex;
  align-items: center;
  padding: 12px 14px;
  gap: 6px;
}
.archive-progress-summary {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  padding: 0;
  color: inherit;
  border: 0;
  background: none;
}
.archive-progress-icon {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 9px;
  color: var(--theme-brand-accent);
  background: var(--theme-brand-soft);
  &.is-finished {
    color: var(--theme-success);
    background: var(--theme-success-soft);
  }
  &.is-warning {
    color: var(--theme-warning);
    background: var(--theme-warning-soft);
  }
}
.archive-progress-heading {
  flex: 1;
  min-width: 0;
  strong {
    display: block;
    font-size: 14px;
    font-weight: 600;
    line-height: 20px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  small {
    display: block;
    color: var(--theme-text-muted);
    font-size: 11px;
    margin-top: 4px;
    font-variant-numeric: tabular-nums;
  }
}
.archive-progress-chevron {
  color: var(--theme-text-muted);
  flex-shrink: 0;
  transition: transform 160ms;
  &.is-collapsed {
    transform: rotate(180deg);
  }
}
.archive-progress-close {
  display: grid;
  place-items: center;
  border: 0;
  background: none;
  color: var(--theme-text-muted);
  width: 28px;
  height: 28px;
  border-radius: var(--theme-radius-sm);
  &:hover {
    background: var(--theme-surface-hover);
    color: var(--theme-text-primary);
  }
}
.archive-progress-dismiss-slot {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
}
.archive-progress-body {
  flex: 1;
  padding: 0 16px 14px;
  overflow-y: auto;
  min-height: 0;
  overscroll-behavior: contain;
  scrollbar-gutter: stable;
}
.archive-progress-meters {
  block-size: 120px;
  padding: 0 16px 12px;
  flex-shrink: 0;
}
.archive-progress-range {
  block-size: 35.2px;
  margin: 0 0 8px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--theme-text-muted);
  overflow-wrap: anywhere;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.archive-compact-activity {
  margin: 0;
  align-self: center;
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--theme-text-secondary);
}
.archive-meter + .archive-meter {
  margin-top: 10px;
}
.archive-meter-label {
  line-height: 16px;
  display: flex;
  gap: 8px;
  align-items: baseline;
  margin-bottom: 5px;
  font-size: 11px;
  color: var(--theme-text-secondary);
  span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  small {
    flex-shrink: 0;
    font-size: inherit;
    font-variant-numeric: tabular-nums;
  }
}
.archive-meter-track {
  height: 4px;
  overflow: hidden;
  border-radius: 3px;
  background: var(--theme-border);
  > span {
    display: block;
    height: 100%;
    background: var(--theme-brand-accent);
    transform-origin: left;
    transition: transform 160ms linear;
    &.is-indeterminate {
      width: 28%;
      animation: archive-reading 1.4s ease-in-out infinite alternate;
    }
  }
}
@keyframes archive-reading {
  from {
    transform: translateX(0);
  }
  to {
    transform: translateX(255%);
  }
}
.archive-progress-steps {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--theme-text-muted);
  font-size: 11px;
  padding: 9px 0 13px;
  border-top: 1px solid var(--theme-border-subtle);
  > span:not(.archive-step-line) {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  i {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: currentColor;
  }
  .active {
    color: var(--theme-brand-accent);
  }
  .done {
    color: var(--theme-success);
  }
  .archive-step-line {
    height: 1px;
    flex: 1;
    background: var(--theme-border);
  }
}
.archive-section-copy {
  flex: 1;
  min-width: 0;
}
.archive-section-heading {
  display: flex;
  gap: 8px;
  align-items: baseline;
}
.archive-section-warning {
  margin: 5px 0 2px;
  color: var(--theme-warning-text);
  font-size: 11px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.archive-progress-stage {
  margin: 0;
  line-height: 1.7;
  overflow-wrap: anywhere;
}
.archive-progress-sections {
  list-style: none;
  margin: 12px 0 0;
  padding: 0;
  max-height: 168px;
  overflow-y: auto;
  li {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 6px 0;
    font-size: 12px;
    color: var(--theme-text-muted);
    small {
      margin-left: auto;
      font-size: 11px;
      font-variant-numeric: tabular-nums;
    }
    &.is-reading {
      color: var(--theme-text-primary);
    }
    &.is-done > svg {
      color: var(--theme-success);
    }
    &.is-partial > svg {
      color: var(--theme-warning);
    }
  }
}
.archive-section-dot {
  width: 5px;
  height: 5px;
  margin: 4px;
  border-radius: 50%;
  background: var(--theme-text-disabled);
  .is-reading & {
    background: var(--theme-brand-accent);
  }
}
.archive-progress-hint {
  margin: 12px 0 0;
  font-size: 11px;
  line-height: 1.7;
  color: var(--theme-text-muted);
}
.archive-progress-error {
  color: var(--theme-danger);
  line-height: 1.7;
  overflow-wrap: anywhere;
}
.archive-progress-warnings {
  margin-top: 10px;
  color: var(--theme-warning-text);
  font-size: 11px;
  line-height: 1.7;
  summary {
    cursor: pointer;
  }
  ul {
    max-height: 130px;
    overflow-y: auto;
    padding-left: 18px;
    overflow-wrap: anywhere;
  }
}
.archive-progress-actions {
  flex-shrink: 0;
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 14px;
  border-top: 1px solid var(--theme-border-subtle);
  button {
    border: 1px solid var(--theme-border);
    border-radius: var(--theme-radius-sm);
    padding: 7px 10px;
    color: var(--theme-text-secondary);
    background: transparent;
    font-size: 12px;
    &:hover {
      background: var(--theme-surface-hover);
    }
    &:disabled {
      cursor: default;
      opacity: 0.6;
    }
    &.is-primary {
      color: var(--theme-text-inverse);
      border-color: var(--theme-brand);
      background: var(--theme-brand);
      &:hover {
        background: var(--theme-brand-hover);
      }
    }
  }
}
.archive-progress-enter-active,
.archive-progress-leave-active {
  transition:
    opacity 160ms,
    transform 160ms;
}
.archive-progress-enter-from,
.archive-progress-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
@media (max-width: 480px) {
  .archive-progress {
    right: 14px;
    bottom: 14px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .archive-progress,
  .archive-progress * {
    transition: none !important;
    animation: none !important;
  }
}
</style>
