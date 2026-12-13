<template>
  <el-tooltip content="已删除的好友" placement="top" :show-after="250">
    <button type="button" class="recovery-entry" aria-label="已删除的好友" @click="visible = true">
      <History :size="15" />
    </button>
  </el-tooltip>
  <el-dialog
    v-model="visible"
    append-to-body
    align-center
    destroy-on-close
    width="min(510px,92vw)"
    title="已删除的好友"
    class="friend-recovery"
  >
    <div class="recovery-body">
      <LoadingState v-if="pending" text="正在查询好友记录…" />
      <EmptyState
        v-else-if="error"
        :title="login ? '需要验证当前账号' : '查询失败'"
        :description="error"
        size="small"
      >
        <el-button @click="read(login)">{{ login ? '验证登录' : '重试' }}</el-button>
      </EmptyState>
      <EmptyState
        v-else-if="!periods.length"
        title="暂无可恢复的好友"
        description="QQ 好友恢复系统未提供可恢复的记录。"
        size="small"
      />
      <template v-else>
        <el-select v-model="days" aria-label="删除时间范围" class="period-select">
          <el-option
            v-for="row in periods"
            :key="row.days"
            :value="row.days"
            :label="'近 ' + periodNames[row.days] + ' · ' + row.uins.length + ' 人'"
          />
        </el-select>
        <p>按删除时间范围查询，同一位好友可能出现在多个范围内。</p>
        <ul v-if="accounts.length" class="deleted-list">
          <li v-for="(id, i) in accounts" :key="id">
            <UserRound :size="16" aria-hidden="true" />
            <span>{{ privacy.privacyMode ? '已隐藏的好友 ' + (i + 1) : 'QQ ' + id }}</span>
          </li>
        </ul>
        <p v-else>该时间范围内暂无可恢复的好友。</p>
      </template>
    </div>
    <template #footer>
      <div class="recovery-footer">
        <span>此处仅供查看，恢复操作在腾讯官网完成。</span>
        <AppActionButton ui-size="compact" @click="openOfficial"
          ><ExternalLink :size="14" />前往官网恢复</AppActionButton
        >
      </div>
    </template>
  </el-dialog>
</template>
<script setup>
import { ref, computed, watch } from 'vue'
import { History, ExternalLink, UserRound } from '@lucide/vue'
import { ElMessage } from 'element-plus'
import EmptyState from '@renderer/components/EmptyState/index.vue'
import LoadingState from '@renderer/components/LoadingState/index.vue'
import AppActionButton from '@renderer/components/AppActionButton/index.vue'
import { usePrivacyStore } from '@renderer/store/privacy.store'
import { useUserStore } from '@renderer/store/user.store'
const user = useUserStore()
const privacy = usePrivacyStore()
const visible = ref(false)
const pending = ref(false)
const login = ref(false)
const error = ref('')
const periods = ref([])
const days = ref(0)
const periodNames = {
  3: '3 天',
  7: '1 周',
  14: '2 周',
  28: '4 周',
  91: '3 个月',
  182: '6 个月',
  364: '12 个月'
}
const accounts = computed(() => periods.value.find((p) => p.days === days.value)?.uins || [])
let generation = 0
watch([visible, () => user.Uin], ([open]) => {
  generation++
  periods.value = []
  pending.value = false
  login.value = false
  error.value = ''
  if (open) read(false)
})
async function read(verify) {
  if (pending.value) return
  pending.value = true
  const current = ++generation
  try {
    if (verify) {
      await window.QzoneAPI.verifyGroupLogin('recovery')
      verify = false
    }
    if (current !== generation) return
    const result = await window.QzoneAPI.getSpaceHistory(
      { kind: 'recovery' },
      { skipAuthCheck: true, background: true }
    )
    if (current !== generation) return
    if (result?.code !== 0 || !Array.isArray(result.items)) throw result
    error.value = ''
    login.value = false
    periods.value = result.items
    days.value = result.items.at(-1)?.days || 0
  } catch (e) {
    if (current !== generation) return
    login.value = verify || Number(e?.code) === -41001
    error.value = login.value
      ? '好友恢复系统需要单独验证。请使用当前 QQ 空间账号登录。'
      : '暂时无法读取，请稍后重试。'
  } finally {
    if (current === generation) pending.value = false
  }
}
const openOfficial = async () => {
  try {
    await window.QzoneAPI.shell.openExternal('https://huifu.qq.com/')
  } catch {
    ElMessage.error('暂时无法打开 QQ 好友恢复系统')
  }
}
</script>
<style scoped>
.recovery-entry {
  display: grid;
  place-items: center;
  flex: 0 0 28px;
  height: 30px;
  border-radius: 8px;
  background: none;
  border: 1px solid var(--theme-border-subtle);
  color: var(--theme-text-secondary);
  cursor: pointer;
}
.recovery-entry:hover {
  color: var(--theme-brand-accent);
  background: var(--theme-surface-hover);
}
.recovery-body {
  min-height: 210px;
  max-height: 48vh;
  overflow: auto;
}
.recovery-footer,
.deleted-list li {
  display: flex;
  align-items: center;
  gap: 10px;
}
.recovery-footer {
  justify-content: space-between;
  flex-wrap: wrap;
}
p,
.recovery-footer {
  color: var(--theme-text-muted);
  font-size: 12px;
}
.period-select {
  max-width: 210px;
}
.deleted-list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 6px;
  margin: 0;
  padding: 0;
}
.deleted-list li {
  color: var(--theme-text-primary);
  padding: 10px;
  background: var(--theme-surface-soft);
  border-radius: 8px;
  user-select: text;
}
</style>
