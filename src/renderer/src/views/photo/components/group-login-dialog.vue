<template>
  <el-dialog
    :model-value="true"
    title="验证群文件登录"
    width="min(360px, 90vw)"
    align-center
    append-to-body
    class="group-login-dialog"
    @close="close"
  >
    <div class="verification">
      <img v-if="image" :src="image" width="176" height="176" alt="QQ 登录二维码" />
      <p role="status">{{ message }}</p>
      <el-button v-if="retry" @click="start">重新获取二维码</el-button>
    </div>
  </el-dialog>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useUserStore } from '@renderer/store/user.store'
import { normalizeQrCodePayload } from '../../login/login-state.mjs'

const emit = defineEmits(['close', 'verified'])
const user = useUserStore()
const image = ref('')
const message = ref('')
const retry = ref(false)
let version = 0
let timer
const stop = () => {
  version++
  clearTimeout(timer)
  image.value = ''
}
const close = () => {
  stop()
  emit('close')
}
const fail = (text) => {
  stop()
  message.value = text
  retry.value = true
}
const start = async () => {
  stop()
  const current = version
  const active = () => version === current
  retry.value = false
  message.value = '正在获取二维码…'
  const waiting = '请用当前账号的手机 QQ 扫码'
  try {
    const qr = normalizeQrCodePayload(await window.QzoneAPI.getAuthQRCode())
    if (!active()) return
    if (!qr) return fail('暂时无法获取二维码')
    image.value = qr.img
    message.value = waiting
    const poll = async () => {
      try {
        const { code, data } = await window.QzoneAPI.checkLoginState({
          qrsig: qr.qrsig,
          pt_login_sig: qr.pt_login_sig
        })
        if (!active()) return
        if (Number(code) === 0 && data) {
          image.value = ''
          message.value = '正在验证账号…'
          const result = await user.renewGroupLogin(data, active)
          if (!active()) return
          if (result === 'verified') emit('verified')
          else if (result === 'mismatch') fail('扫码账号与当前账号不同，请使用原账号扫码。')
          else fail('未能验证群文件登录，请稍后重试。')
          return
        }
        if (![66, 67].includes(Number(code))) return fail('二维码已失效，请重新获取。')
        message.value = Number(code) === 67 ? '请在手机 QQ 上确认登录' : waiting
        timer = setTimeout(poll, 1500)
      } catch {
        if (active()) fail('验证未完成，请检查网络后重试。')
      }
    }
    await poll()
  } catch {
    if (active()) fail('暂时无法获取二维码')
  }
}
onMounted(start)
onBeforeUnmount(stop)
</script>

<style scoped>
.verification {
  display: grid;
  justify-items: center;
  gap: 16px;
  text-align: center;
  color: var(--theme-text-secondary);
}
.verification img {
  padding: 8px;
  background: white;
  border-radius: 10px;
}
</style>
