<template>
  <el-dialog
    v-model="visible"
    title="保存到本地"
    width="560px"
    class="space-archive-dialog"
    append-to-body
    :close-on-click-modal="false"
  >
    <p class="archive-destination">
      {{ friendMode ? '保存当前好友的可见内容' : '留存自己的空间内容' }}，断网后也能查看。
    </p>
    <el-radio-group v-model="scope" class="archive-scope" aria-label="保存范围">
      <el-radio value="loaded" border
        ><strong>当前栏目已加载内容</strong
        ><small>{{ activeLabel }} · {{ loadedCount }} 条</small></el-radio
      >
      <el-radio value="history" border
        ><strong>选择内容，继续读取历史</strong><small>按栏目保存当前可读取的记录</small></el-radio
      >
    </el-radio-group>
    <el-checkbox-group
      v-if="scope === 'history'"
      v-model="selected"
      class="archive-source-options"
      aria-label="选择离线栏目"
    >
      <div v-for="source in options" :key="source.key" class="archive-source-row">
        <el-checkbox :value="source.key">
          <span class="archive-source-copy"
            ><strong>{{ source.label }}</strong
            ><small>{{ source.detail }}</small></span
          >
        </el-checkbox>
        <el-select
          v-if="source.bounded && selected.includes(source.key)"
          v-model="limits[source.key]"
          :aria-label="`${source.label}读取条数`"
          class="archive-source-limit"
          size="small"
        >
          <el-option
            v-for="count in [100, 500, 1000]"
            :key="count"
            :value="count"
            :label="`最多 ${count} 条`"
          />
        </el-select>
      </div>
    </el-checkbox-group>
    <p class="archive-range-hint">
      {{
        scope === 'loaded'
          ? `保存点击开始时「${activeLabel}」已加载的 ${loadedCount} 条，之后切换页面不改变本次范围。`
          : '持续更新的栏目按设置条数读取，到达上限后自动保存。主页、日志和留言等读取全部可见记录。'
      }}
    </p>
    <p class="archive-local-hint">
      后台读取，整理好后自动保存，期间可以继续使用。头像、表情、图片和视频会一并保存，读取不到的内容会标注。
    </p>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button
        type="primary"
        :disabled="scope === 'loaded' ? !loadedCount : !selected.length"
        @click="confirm"
        >开始保存</el-button
      >
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import {
  archiveReadLimit,
  archiveSourceOptions,
  defaultArchiveSources
} from '@renderer/utils/spaceArchive'
const visible = defineModel({ type: Boolean, default: false })
const props = defineProps({
  activeKey: { type: String, default: 'home' },
  activeLabel: { type: String, default: '我的主页' },
  loadedCount: { type: Number, default: 0 },
  friendMode: Boolean
})
const emit = defineEmits(['save'])
const scope = ref('history')
const selected = ref([])
const limits = ref({})
const options = computed(() => archiveSourceOptions({ friendMode: props.friendMode }))
watch(visible, (open) => {
  if (!open) return
  scope.value = props.activeKey === 'friend' ? 'loaded' : 'history'
  selected.value = defaultArchiveSources(props)
  limits.value = Object.fromEntries(
    options.value
      .filter((source) => source.bounded)
      .map((source) => [source.key, archiveReadLimit(source.key)])
  )
})
const confirm = () => {
  const keys = scope.value === 'loaded' ? [props.activeKey] : selected.value
  if (!keys.length || (scope.value === 'loaded' && !props.loadedCount)) return
  visible.value = false
  emit('save', { scope: scope.value, keys: [...keys], limits: { ...limits.value } })
}
</script>

<style lang="scss">
.space-archive-dialog {
  max-width: calc(100vw - 28px);
  max-height: calc(100dvh - 32px);
  display: flex;
  flex-direction: column;
  margin: 16px auto;
  .el-dialog__body {
    min-height: 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
    overscroll-behavior: contain;
  }
  .archive-destination {
    margin: 0 0 18px;
    color: var(--theme-text-secondary);
    line-height: 1.7;
  }
  .archive-scope {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    width: 100%;
    margin-bottom: 12px;
  }
  .archive-scope .el-radio {
    margin: 0;
    height: auto;
    min-width: 0;
    padding: 13px 12px;
    align-items: flex-start;
  }
  .archive-scope .el-radio__input {
    margin-top: 2px;
  }
  .archive-scope .el-radio__label {
    padding-left: 9px;
    min-width: 0;
    white-space: normal;
    color: var(--theme-text-primary);
  }
  strong {
    display: block;
    font-size: 13px;
    font-weight: 500;
    color: var(--theme-text-primary);
  }
  small {
    display: block;
    font-size: 11px;
    color: var(--theme-text-secondary);
    line-height: 1.6;
    margin-top: 4px;
  }
  .archive-source-options {
    display: grid;
    gap: 0;
    padding: 2px 0;
  }
  .archive-source-row {
    display: flex;
    align-items: center;
    gap: 10px;
    border-bottom: 1px solid var(--theme-border-subtle);
  }
  .archive-source-options .el-checkbox {
    flex: 1;
    min-width: 0;
    margin: 0;
    height: auto;
    min-height: 55px;
    padding: 9px 4px;
  }
  .archive-source-limit {
    width: 128px;
    flex-shrink: 0;
  }
  .archive-range-hint {
    margin: 12px 0 0;
    color: var(--theme-text-secondary);
    font-size: 11px;
    line-height: 1.7;
  }
  .archive-source-options .el-checkbox__label {
    white-space: normal;
    min-width: 0;
    flex: 1;
  }
  .archive-source-copy {
    display: block;
    min-width: 0;
  }
  .archive-local-hint {
    margin: 15px 0 0;
    color: var(--theme-text-muted);
    font-size: 11px;
    line-height: 1.8;
  }
  @media (max-width: 420px) {
    .archive-scope {
      grid-template-columns: 1fr;
    }
  }
}
</style>
