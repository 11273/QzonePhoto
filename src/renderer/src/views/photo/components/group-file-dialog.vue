<template>
  <el-dialog
    v-model="visible"
    title="群文件详情"
    width="min(500px, 90vw)"
    align-center
    append-to-body
    class="group-file-dialog"
    @closed="emit('close')"
  >
    <div class="file-body">
      <h3><QzoneDisplayName :name="file.name" /></h3>
      <p class="location">{{ path }}</p>
      <dl class="file-facts">
        <dt>上传人</dt>
        <dd>
          <GroupIdentity
            v-if="file.ownerUin"
            :uin="file.ownerUin"
            :name="file.owner"
            @enter="enterOwner"
          /><template v-else><QzoneDisplayName :name="file.owner || '未知'" /></template>
        </dd>
        <dt>文件大小</dt>
        <dd>{{ formatBytes(file.size) }}</dd>
        <dt>更新时间</dt>
        <dd>
          {{ file.time ? formatDateWithYear(file.time) + ' ' + formatTime(file.time) : '未知' }}
        </dd>
        <dt>下载次数</dt>
        <dd>{{ file.downloads ?? '未知' }}</dd>
        <template v-if="file.expires">
          <dt>有效期至</dt>
          <dd>{{ formatDateWithYear(file.expires) }}</dd>
        </template>
      </dl>
    </div>
    <template #footer>
      <el-button @click="copyToClipboard(file.name, '文件名')">
        <Copy :size="14" aria-hidden="true" />复制文件名
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import QzoneDisplayName from '@renderer/components/QzoneDisplayName/index.vue'
import { ref } from 'vue'
import { Copy } from '@lucide/vue'
import GroupIdentity from './group-identity.vue'
import { copyToClipboard } from '@renderer/utils'
import { formatBytes, formatDateWithYear, formatTime } from '@renderer/utils/formatters'

defineProps({
  file: { type: Object, required: true },
  path: { type: String, required: true }
})
const emit = defineEmits(['close', 'enter'])
const visible = ref(true)
const enterOwner = (person) => {
  visible.value = false
  emit('enter', person)
}
</script>

<style scoped>
.file-body {
  max-height: 62vh;
  overflow: auto;
  overscroll-behavior: contain;
  color: var(--theme-text-primary);
  overflow-wrap: anywhere;
  font-size: 13px;
  user-select: text;
}
h3 {
  font-size: 16px;
  margin: 0;
}
.location,
.file-facts dt {
  color: var(--theme-text-muted);
}
.location {
  margin: 4px 0 16px;
}
.file-facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  align-items: center;
  gap: 12px 24px;
  margin: 0;
  padding-top: 16px;
  border-top: 1px solid var(--theme-border-subtle);
  font-variant-numeric: tabular-nums;
}
.file-facts dd {
  margin: 0;
}
.el-button svg {
  margin-right: 6px;
}
</style>
