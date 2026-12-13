<template>
  <el-dialog
    v-model="visible"
    :title="groupSources ? '保存群内容到本地' : '保存到本地'"
    width="560px"
    class="space-archive-dialog"
    :class="{ 'is-group-archive': !!groupSources }"
    append-to-body
    :close-on-click-modal="false"
  >
    <p v-if="groupSources" class="archive-destination" :title="groupName">
      当前群 · {{ groupName }}
    </p>
    <p v-else class="archive-destination">
      {{ friendMode ? '保存当前好友的可见内容' : '留存自己的空间内容' }}，断网后也能查看。
    </p>
    <el-radio-group v-model="scope" class="archive-scope" aria-label="保存范围">
      <el-radio value="loaded" border
        ><strong>当前栏目已加载内容</strong
        ><small
          >{{ activeLabel }} · {{ loadedCount }} {{ groupSources ? '项' : '条' }}</small
        ></el-radio
      >
      <el-radio value="history" border
        ><strong>{{ groupSources ? '按栏目读取群内容' : '选择内容，继续读取历史' }}</strong
        ><small>{{
          groupSources ? '可多选，自动读取后续页面' : '按栏目保存当前可读取的记录'
        }}</small></el-radio
      >
    </el-radio-group>
    <fieldset v-if="contentChoices.length" class="archive-content-options">
      <legend>附带内容</legend>
      <p v-if="!groupSources">文字、时间、头像和表情始终保留</p>
      <el-checkbox-group
        v-model="includedContent"
        aria-label="附带内容"
        class="archive-content-checks"
      >
        <el-checkbox v-for="option in contentChoices" :key="option.key" :value="option.key">{{
          option.label
        }}</el-checkbox>
      </el-checkbox-group>
      <el-checkbox v-if="!groupSources" v-model="includeProfile" class="archive-profile">
        保存空间资料（签名、个人说明等，选留言板时含主人寄语）
      </el-checkbox>
    </fieldset>
    <p v-if="scope === 'history'" class="archive-section-title">选择栏目</p>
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
        <div
          v-if="source.bounded && selected.includes(source.key)"
          class="archive-source-limit"
          :class="{ 'is-invalid': !!limitErrors[source.key] }"
        >
          <el-input
            :ref="(input) => setLimitInput(source.key, input)"
            v-model="limits[source.key]"
            :aria-label="`${source.label}读取条数`"
            :name="`archive-limit-${source.key}`"
            inputmode="numeric"
            autocomplete="off"
            placeholder="例如 2000"
            :aria-invalid="!!limitErrors[source.key]"
            :aria-describedby="`archive-limit-error-${source.key}`"
            size="small"
            @blur="touched[source.key] = true"
            ><template #suffix>条</template></el-input
          >
          <div class="archive-limit-quick" :aria-label="`${source.label}快捷数量`">
            <button
              v-for="count in [100, 500, 1000]"
              :key="count"
              type="button"
              :data-limit="count"
              :aria-label="`${source.label}最多 ${count} 条`"
              :aria-pressed="Number(limits[source.key]) === count"
              @click="limits[source.key] = count"
            >
              {{ count }}
            </button>
          </div>
          <p
            :id="`archive-limit-error-${source.key}`"
            class="archive-limit-error"
            :role="limitErrors[source.key] ? 'alert' : undefined"
          >
            {{ limitErrors[source.key] || '' }}
          </p>
        </div>
      </div>
    </el-checkbox-group>
    <p v-if="groupSources" class="archive-range-hint">{{ groupHint }}</p>
    <p v-else class="archive-range-hint">
      {{
        scope === 'loaded'
          ? `保存点击开始时「${activeLabel}」已加载的 ${loadedCount} 条，之后切换页面不改变本次范围。`
          : `持续更新的栏目可输入 1–${MAX_ARCHIVE_ITEMS} 条，也可快捷选择，到达上限后自动保存。主页、日志和留言等读取全部可见记录。`
      }}
    </p>
    <p class="archive-local-hint">整理期间可以继续使用客户端，完成后自动保存所选内容。</p>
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
import { ARCHIVE_CONTENT_OPTIONS } from '@shared/archive-content.mjs'
import {
  archiveReadLimit,
  isArchiveReadLimit,
  MAX_ARCHIVE_ITEMS,
  archiveSourceOptions,
  defaultArchiveSources
} from '@renderer/utils/spaceArchive'
const visible = defineModel({ type: Boolean, default: false })
const props = defineProps({
  activeKey: { type: String, default: 'home' },
  activeLabel: { type: String, default: '我的主页' },
  loadedCount: { type: Number, default: 0 },
  groupSources: { type: Array, default: null },
  groupName: { type: String, default: '' },
  friendMode: Boolean
})
const emit = defineEmits(['save'])
const scope = ref('history')
const selected = ref([])
const includeProfile = ref(false)
const includedContent = ref(ARCHIVE_CONTENT_OPTIONS.map((option) => option.key))
const limits = ref({})
const touched = ref({})
const attempted = ref(false)
const limitInputs = {}
const setLimitInput = (key, input) => {
  if (input) limitInputs[key] = input
  else delete limitInputs[key]
}
const options = computed(
  () => props.groupSources || archiveSourceOptions({ friendMode: props.friendMode })
)
const activeKeys = computed(() => (scope.value === 'loaded' ? [props.activeKey] : selected.value))
const contentChoices = computed(() => {
  if (
    !props.groupSources ||
    activeKeys.value.some((key) => ['groupFeeds', 'groupRelated'].includes(key))
  )
    return ARCHIVE_CONTENT_OPTIONS
  return activeKeys.value.some((key) => ['groupAlbums', 'groupAlbum', 'groupNotices'].includes(key))
    ? ARCHIVE_CONTENT_OPTIONS.filter((option) => option.key === 'media')
    : []
})
const groupHint = computed(() => {
  if (scope.value === 'loaded') {
    if (props.activeKey === 'groupAlbums')
      return '仅保存已加载的相册简介和封面。要保存册内照片，请选择按栏目读取，或进入单本相册保存。'
    if (props.activeKey === 'groupFiles')
      return '保存当前文件夹已加载的全部条目，忽略搜索筛选。不含子目录内容和文件本身。'
    if (props.activeKey === 'groupAlbum')
      return '仅保存当前相册已经加载的照片和视频。要读取整册，请选择按栏目读取。'
    if (props.activeKey === 'groupMembers') return '保存当前群已加载的全部可见成员，忽略搜索筛选。'
  }
  if (activeKeys.value.some((key) => ['groupFeeds', 'groupRelated'].includes(key)))
    return '动态和互动仅保存网页随记录返回的内容。要保存完整照片，请同时选择相册。'
  return '仅保存所选群中当前账号可见的内容。切换到其他群不影响本次保存。'
})
const limitErrors = computed(() =>
  Object.fromEntries(
    options.value
      .filter(
        (source) =>
          source.bounded &&
          selected.value.includes(source.key) &&
          (attempted.value || touched.value[source.key]) &&
          !isArchiveReadLimit(limits.value[source.key])
      )
      .map((source) => [source.key, `请输入 1–${MAX_ARCHIVE_ITEMS} 的整数`])
  )
)
watch(visible, (open) => {
  if (!open) return
  includeProfile.value = false
  scope.value = props.activeKey === 'friend' ? 'loaded' : 'history'
  selected.value = props.groupSources ? [props.activeKey] : defaultArchiveSources(props)
  includedContent.value = ARCHIVE_CONTENT_OPTIONS.map((option) => option.key)
  attempted.value = false
  touched.value = {}
  limits.value = Object.fromEntries(
    options.value
      .filter((source) => source.bounded)
      .map((source) => [source.key, archiveReadLimit(source.key) || 100])
  )
})
const confirm = () => {
  const keys = activeKeys.value
  if (!keys.length || (scope.value === 'loaded' && !props.loadedCount)) return
  if (scope.value === 'history') {
    attempted.value = true
    const invalid = options.value.find(
      (source) =>
        source.bounded &&
        selected.value.includes(source.key) &&
        !isArchiveReadLimit(limits.value[source.key])
    )
    if (invalid) {
      limitInputs[invalid.key]?.focus()
      return
    }
  }
  visible.value = false
  emit('save', {
    scope: scope.value,
    keys: [...keys],
    includeProfile: !props.groupSources && includeProfile.value,
    limits: { ...limits.value },
    contentOptions: Object.fromEntries(
      ARCHIVE_CONTENT_OPTIONS.map((option) => [
        option.key,
        !contentChoices.value.includes(option) || includedContent.value.includes(option.key)
      ])
    )
  })
}
</script>

<style lang="scss">
.space-archive-dialog {
  .archive-profile {
    max-width: 100%;
    min-height: 24px;
    height: auto;
    margin-top: 4px;
    .el-checkbox__label {
      white-space: normal;
      font-size: 12px;
      line-height: 1.5;
    }
  }
  max-width: calc(100vw - 28px);
  max-height: calc(100dvh - 32px);
  display: flex;
  flex-direction: column;
  margin: 16px auto;
  &.is-group-archive {
    .archive-source-options .el-checkbox {
      min-height: 46px;
      padding-block: 5px;
    }
    .archive-destination {
      margin-bottom: 10px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .archive-source-copy {
      overflow-wrap: anywhere;
    }
    .archive-local-hint {
      margin-top: 6px;
    }
    .archive-content-options {
      margin-block: 0 10px;
      padding-block: 0 4px;
    }
    .archive-source-limit {
      padding: 5px 0;
    }
    .archive-limit-error:empty {
      display: none;
    }
  }
  .el-dialog__body {
    min-height: 0;
    overflow-y: auto;
    scrollbar-gutter: stable;
    overscroll-behavior: contain;
  }
  .archive-destination {
    overflow-wrap: anywhere;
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
  .archive-content-options {
    min-width: 0;
    margin: 4px 0 16px;
    padding: 6px 12px 8px;
    border: 1px solid var(--theme-border-subtle);
    border-radius: var(--theme-radius-sm);
    legend {
      padding: 0 6px;
      font-size: 13px;
      color: var(--theme-text-primary);
    }
    > p {
      margin: 0 0 4px;
      color: var(--theme-text-muted);
      font-size: 11px;
      line-height: 1.6;
    }
  }
  .archive-content-checks {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0 8px;
    .el-checkbox {
      min-width: 0;
      height: auto;
      min-height: 32px;
      margin: 0;
    }
    .el-checkbox__label {
      white-space: normal;
      min-width: 0;
      padding-left: 6px;
      font-size: 12px;
      line-height: 18px;
    }
  }
  .archive-section-title {
    margin: 0 0 4px;
    font-size: 13px;
    color: var(--theme-text-primary);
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
    width: 146px;
    flex-shrink: 0;
    padding: 8px 0;
    .el-input__inner {
      color: var(--theme-text-primary);
      font-variant-numeric: tabular-nums;
    }
    &.is-invalid .el-input__wrapper {
      box-shadow: 0 0 0 1px var(--theme-danger) inset;
    }
  }
  .archive-limit-quick {
    display: flex;
    gap: 4px;
    margin-top: 4px;
    button {
      flex: 1;
      min-width: 0;
      border: 1px solid var(--theme-border);
      border-radius: var(--theme-radius-sm);
      background: transparent;
      color: var(--theme-text-secondary);
      font: inherit;
      font-size: 11px;
      line-height: 18px;
      min-height: 24px;
      font-variant-numeric: tabular-nums;
      padding: 2px 4px;
      cursor: pointer;
      &:hover {
        background: var(--theme-surface-hover);
      }
      &[aria-pressed='true'] {
        color: var(--theme-brand-accent);
        background: var(--theme-brand-soft);
        border-color: var(--theme-brand);
      }
      &:focus-visible {
        outline: 2px solid var(--theme-focus);
        outline-offset: 1px;
      }
    }
  }
  .archive-limit-error {
    height: 17px;
    margin: 2px 0 0;
    line-height: 17px;
    font-size: 11px;
    white-space: nowrap;
    color: var(--theme-danger);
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
    .archive-content-checks {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      .el-checkbox:first-child {
        grid-column: 1/-1;
      }
    }
  }
}
</style>
