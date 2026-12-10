import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { archiveTelemetryProperties } from '../../../shared/archive-telemetry.mjs'

// Collection outlives a content pane. Only serializable progress reaches the view;
// the prepared snapshot stays private until the existing download queue accepts it.
export const useArchiveStore = defineStore('archive', () => {
  const job = ref(null)
  const expanded = ref(true)
  const visible = ref(false)
  const busy = computed(() =>
    ['collecting', 'stopping', 'submitting', 'save-error'].includes(job.value?.state)
  )
  let sequence = 0
  let controller
  let pendingPayload
  let accountIsCurrent
  let eventProperties

  const report = (event, stage, status) => {
    try {
      const send = window.QzoneAPI?.app?.reportHealth
      if (!send || !eventProperties) return
      void Promise.resolve(
        send({
          event,
          page: 'main:archive',
          ...(event === 'export_failed'
            ? { success: false, errorCode: `archive_${stage}_failed` }
            : {}),
          properties: { ...eventProperties, stage, status }
        })
      ).catch(() => {})
    } catch {
      // Analytics cannot interrupt collection, navigation or retry.
    }
  }

  const reset = () => {
    sequence++
    controller?.abort()
    controller = null
    pendingPayload = null
    accountIsCurrent = null
    eventProperties = null
    job.value = null
    visible.value = false
  }
  const show = () => {
    visible.value = true
    expanded.value = true
  }
  const begin = ({
    accountUin,
    label,
    rangeLabel = '',
    sections,
    isCurrent,
    scope,
    contentOptions
  }) => {
    if (busy.value) return null
    reset()
    const id = sequence
    const currentController = new AbortController()
    controller = currentController
    accountIsCurrent = isCurrent
    eventProperties = archiveTelemetryProperties({ sections, scope, contentOptions })
    job.value = {
      id,
      accountUin,
      label,
      rangeLabel,
      state: 'collecting',
      stage: '正在准备空间内容',
      count: 0,
      completedSections: 0,
      sections: sections.map(({ key, label, maxItems = 0 }) => ({
        key,
        label,
        count: 0,
        maxItems,
        phase: 'records',
        processed: 0,
        total: null,
        state: 'waiting',
        warnings: []
      })),
      warnings: [],
      taskId: '',
      progress: 0,
      error: ''
    }
    show()
    report('export_started', 'collect', 'started')
    const check = () => {
      if (id === sequence && !isCurrent()) reset()
      currentController.signal.throwIfAborted()
      if (id !== sequence) throw new DOMException('离线保存已结束', 'AbortError')
    }
    return {
      id,
      signal: currentController.signal,
      check,
      shouldStop: () => job.value?.id !== id || job.value.state === 'stopping',
      update: (patch) => {
        check()
        Object.assign(job.value, patch)
      },
      updateSection: (key, patch) => {
        check()
        const section = job.value.sections.find((item) => item.key === key)
        if (section) Object.assign(section, patch)
      }
    }
  }
  const stop = () => {
    if (job.value?.state !== 'collecting') return
    job.value.state = 'stopping'
    job.value.stage = '正在保存已读取的内容'
  }
  const submit = async () => {
    if (!pendingPayload || !job.value || job.value.state === 'submitting') return
    const id = sequence
    const current = () => id === sequence && accountIsCurrent?.()
    if (!current()) return reset()
    job.value.state = 'submitting'
    job.value.stage = '正在加入下载队列'
    job.value.error = ''
    try {
      const result = await window.QzoneAPI.download.startFeedArchive(pendingPayload)
      if (!current()) {
        if (id === sequence) reset()
        return
      }
      if (!result?.taskId) throw new Error(result?.error || '下载任务未创建成功')
      job.value.taskId = result.taskId
      job.value.state = 'queued'
      job.value.stage = '已加入下载队列'
      pendingPayload = null
      controller = null
      accountIsCurrent = null
    } catch (error) {
      if (!current()) {
        if (id === sequence) reset()
        return
      }
      job.value.state = 'save-error'
      job.value.stage = '内容已整理，暂未加入下载'
      job.value.error = error?.message || '请重试保存'
      report('export_failed', 'queue', 'failed')
    }
  }
  const save = async (context, payload) => {
    context.check()
    pendingPayload = JSON.parse(JSON.stringify(payload))
    job.value.warnings = [...new Set(payload.warnings || [])]
    job.value.count = payload.feeds.length
    await submit()
  }
  const fail = (context, error) => {
    if (job.value?.id !== context.id || context.signal.aborted) return
    if (job.value.state !== 'read-error') report('export_failed', 'collect', 'failed')
    job.value.state = 'read-error'
    job.value.stage = '暂未读取到可保存的内容'
    job.value.error = error?.message || '请稍后重新开始'
    controller = null
    accountIsCurrent = null
  }
  const finishEmpty = (context) => {
    context.check()
    job.value.state = 'stopped'
    job.value.stage = '已停止，尚未读取到内容'
    controller = null
    accountIsCurrent = null
  }
  const syncTask = (task, id = job.value?.id) => {
    if (!task || job.value?.id !== id || task.id !== job.value.taskId) return
    job.value.state = task.deleted ? 'removed' : task.status
    job.value.progress = Math.max(0, Math.min(100, Number(task.progress) || 0))
    job.value.stage = task.backup_detail || ''
    job.value.error = task.error || ''
    if (task.archive_warning_count && !job.value.warnings.length)
      job.value.warnings = ['部分内容未读全，已保留可读取的内容，详见离线页面。']
  }

  return {
    job,
    expanded,
    visible,
    busy,
    begin,
    show,
    stop,
    save,
    retry: submit,
    fail,
    finishEmpty,
    reset,
    syncTask
  }
})
