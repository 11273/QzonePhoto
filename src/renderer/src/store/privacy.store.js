import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

export const usePrivacyStore = defineStore('privacy', () => {
  const privacyMode = ref(true)
  const rememberPrivacyMode = ref(false)
  const preferenceKey = 'global-privacy-preference'

  // 初始化时从sessionStorage恢复状态
  const initPrivacyMode = () => {
    let preferred
    let saved = null
    try {
      preferred = JSON.parse(localStorage.getItem(preferenceKey) || 'null')
    } catch {
      /* Ignore a damaged or unavailable local preference. */
    }
    try {
      saved = sessionStorage.getItem('global-privacy-mode')
    } catch {
      /* Keep the safe default. */
    }
    if (typeof preferred?.mode === 'boolean') {
      rememberPrivacyMode.value = true
      privacyMode.value = preferred.mode
      return
    }
    if (saved !== null) {
      privacyMode.value = saved !== 'false'
    } else {
      // 默认开启隐私模式
      privacyMode.value = true
      try {
        sessionStorage.setItem('global-privacy-mode', 'true')
      } catch {
        /* Storage is optional. */
      }
    }
  }

  // 切换隐私模式
  const togglePrivacyMode = () => {
    privacyMode.value = !privacyMode.value
  }

  // 设置隐私模式
  const setPrivacyMode = (mode) => {
    privacyMode.value = Boolean(mode)
  }

  // A second long press stops persisting; the current session stays unchanged.
  const toggleRememberPrivacyMode = () => {
    if (rememberPrivacyMode.value) localStorage.removeItem(preferenceKey)
    else localStorage.setItem(preferenceKey, JSON.stringify({ mode: privacyMode.value }))
    rememberPrivacyMode.value = !rememberPrivacyMode.value
  }

  // 监听变化并保存到sessionStorage
  watch(
    privacyMode,
    (newMode) => {
      try {
        sessionStorage.setItem('global-privacy-mode', newMode.toString())
      } catch {
        /* Keep toggling usable. */
      }
      if (rememberPrivacyMode.value) {
        try {
          localStorage.setItem(preferenceKey, JSON.stringify({ mode: newMode }))
        } catch {
          /* Storage may be unavailable. */
        }
      }
    },
    { flush: 'sync' }
  )

  // 初始化
  initPrivacyMode()

  return {
    privacyMode,
    rememberPrivacyMode,
    togglePrivacyMode,
    toggleRememberPrivacyMode,
    setPrivacyMode
  }
})
