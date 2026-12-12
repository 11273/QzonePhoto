<template>
  <el-dialog
    v-model="visible"
    append-to-body
    align-center
    destroy-on-close
    width="min(610px,90vw)"
    :title="peer ? '共同回忆' : '空间旧貌'"
    @closed="clear"
  >
    <section class="memories">
      <div class="memory-intro">
        <p>
          {{
            peer
              ? '从你和这位好友的空间、群归档里，找出双方参与的记录。'
              : '对比历次离线保存时的签名、个人说明和主人寄语。'
          }}
          选择归档文件夹中的「动态记录.json」，文件仅在本地读取。
        </p>
        <input ref="picker" type="file" accept=".json" multiple hidden @change="readArchives" />
        <AppActionButton ui-size="compact" :disabled="busy" @click="picker.click()">{{
          busy ? '读取中…' : imports.length ? '继续添加' : '选择归档'
        }}</AppActionButton>
      </div>
      <p v-if="warning" role="alert">{{ warning }}</p>
      <template v-if="imports.length">
        <div class="memory-summary">
          <span>已选 {{ imports.length }} 份归档 · {{ rows.length }} 条记录</span>
          <button type="button" @click="clear">清空选择</button>
        </div>
        <p v-if="!rows.length">
          {{
            peer
              ? '这几份归档中没有可确认的共同记录。请检查是否保存了评论和点赞名单。'
              : '所选归档没有可比较的资料。请在离线保存时勾选「保存空间资料」。'
          }}
        </p>
        <div v-else class="memory-timeline">
          <p v-if="peer">
            按原内容日期排列。{{ earliest ? '最早一条可见记录为 ' + earliest + '。' : '' }}
          </p>
          <article v-for="(item, i) in rows.slice(0, limit)" :key="i">
            <time>{{ item.date || '日期未知' }}</time>
            <div>
              <strong>{{ item.title }}</strong> <small>{{ item.action }}</small>
              <p>{{ item.summary }}</p>
              <p v-for="(reply, index) in item.replies" :key="index" class="memory-reply">
                {{ reply }}
              </p>
            </div>
          </article>
          <div v-if="rows.length > limit" ref="more" aria-hidden="true"></div>
        </div>
      </template>
    </section>
    <template #footer>
      <AppActionButton
        ui-size="compact"
        variant="primary"
        :disabled="!rows.length || busy"
        @click="save"
        >导出文字版 HTML</AppActionButton
      >
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, shallowRef, watch } from 'vue'
import AppActionButton from '@renderer/components/AppActionButton/index.vue'
import { gatherMemories, profileHistory, memoryHtml } from '@shared/memory-index.mjs'
import { useUserStore } from '@renderer/store/user.store'
import { resolveSelfQzoneUin } from '@renderer/utils/qzone-identity'

const visible = defineModel({ type: Boolean })
const props = defineProps({ peer: { type: String, default: '' } })
const user = useUserStore()
const account = computed(() => resolveSelfQzoneUin(user))
const picker = ref()
const more = ref()
const busy = ref(false)
const limit = ref(40)
const imports = shallowRef([])
const warning = ref('')
let generation = 0
const rows = computed(() =>
  props.peer
    ? gatherMemories(imports.value, account.value, props.peer)
    : profileHistory(imports.value, account.value)
)
const earliest = computed(() => rows.value.findLast((row) => row.date)?.date)
watch(more, (el, _, cleanup) => {
  if (!el) return
  const observer = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting) limit.value += 40
  })
  observer.observe(el)
  cleanup(() => observer.disconnect())
})
function clear() {
  generation++
  imports.value = []
  limit.value = 40
  busy.value = false
  warning.value = ''
}
watch([account, () => props.peer], clear)
async function readArchives(event) {
  const files = [...event.target.files]
  event.target.value = ''
  if (!files.length) return
  const id = ++generation
  const next = imports.value.slice()
  busy.value = true
  let skipped = 0
  for (const file of files) {
    try {
      const data = JSON.parse(await file.text())
      if (id !== generation) return
      const owner = String(data?.owner?.uin || '')
      const relevant =
        owner === account.value || (props.peer && (owner === props.peer || data?.owner?.groupId))
      if (!relevant || !Array.isArray(data?.records)) {
        skipped++
        continue
      }
      if (
        !next.some(
          (a) =>
            a.createdAt &&
            a.createdAt === data.createdAt &&
            a.owner?.uin === owner &&
            a.owner?.groupId === data.owner.groupId
        )
      )
        next.push(data)
    } catch {
      skipped++
    }
  }
  if (id !== generation) return
  imports.value = next
  busy.value = false
  warning.value = skipped ? skipped + ' 份文件无法识别或与当前账号无关，已跳过。' : ''
}
function save() {
  const title = props.peer ? '共同回忆' : '空间旧貌'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([memoryHtml(rows.value, title)], { type: 'text/html;charset=UTF-8' })
  )
  a.download = title + '.html'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
</script>

<style scoped>
.memories {
  font-size: 13px;
  color: var(--ds-text-secondary);
  line-height: 1.7;
}
.memories p {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.memory-intro,
.memory-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 8px 0 14px;
}
.memory-summary {
  border-top: 1px solid var(--ds-border-light);
}
.memory-summary button {
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.memory-timeline {
  max-height: 48vh;
  overflow: auto;
  padding: 0 9px 0 0;
}
article {
  display: grid;
  grid-template-columns: 89px 1fr;
  gap: 12px;
  padding: 14px 0;
  border-bottom: 1px solid var(--ds-border-light);
}
time {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
article strong {
  color: var(--ds-text-primary);
  overflow-wrap: anywhere;
}
article small {
  margin-inline-start: 6px;
}
.memory-reply {
  padding-left: 12px;
  border-left: 2px solid var(--ds-border-light);
}
</style>
