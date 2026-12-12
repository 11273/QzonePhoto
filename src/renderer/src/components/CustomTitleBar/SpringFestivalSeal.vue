<template>
  <span class="spring-seal">
    <button
      ref="button"
      type="button"
      class="spring-seal-button no-drag"
      title="点击放烟花，长按抽福签（Shift + Enter）"
      aria-label="春，点击放烟花，长按或按 Shift + Enter 抽福签"
      aria-keyshortcuts="Shift+Enter"
    ></button>
    <span ref="status" class="spring-seal-status" role="status" aria-atomic="true"></span>
  </span>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { claimDesktopWelcome } from '@renderer/theme/spring-welcome.mjs'
import { mountSpringCelebration } from '../../../../../website/assets/holiday/spring-celebration.mjs'
import '../../../../../website/assets/holiday/spring-celebration.css'

const button = ref(null)
const status = ref(null)
const router = useRouter()
let celebration
let justLoggedIn = false
function welcome() {
  if (!celebration || document.hidden) return
  const page = router.currentRoute.value.path
  const campaign = document.documentElement.dataset.holidayCampaign
  const action = claimDesktopWelcome(campaign, page, justLoggedIn)
  justLoggedIn = false
  if (action && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    celebration.welcome(action)
  }
}

const stop = router.afterEach((to, from, failure) => {
  if (failure) return
  celebration?.dismiss()
  justLoggedIn = from.path === '/login' && to.path === '/index'
  welcome()
})
onMounted(() => {
  celebration = mountSpringCelebration(button.value, status.value, { desktop: true })
  document.addEventListener('visibilitychange', welcome)
  void router.isReady().then(welcome)
})
onBeforeUnmount(() => {
  stop()
  document.removeEventListener('visibilitychange', welcome)
  celebration?.destroy()
  celebration = null
})
</script>

<style scoped>
.spring-seal {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  -webkit-app-region: no-drag;
  pointer-events: auto;
}

.spring-seal-button {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: color-mix(in srgb, var(--spring-etch) 63%, var(--brand-logo-color));
  -webkit-app-region: no-drag;
  pointer-events: auto;
  touch-action: manipulation;
  cursor: pointer;
}
/* 沿用原春字笔画，字框随标题刻线取色。 */
.spring-seal-button::before,
.spring-seal-button::after {
  content: '';
  grid-area: 1 / 1;
  pointer-events: none;
  transition: transform 120ms var(--theme-ease);
}
.spring-seal-button::before {
  width: 21px;
  height: 22px;
  border: 1px solid color-mix(in srgb, currentColor 68%, transparent);
  border-radius: 4px 3px;
  background: color-mix(in srgb, currentColor 5%, transparent);
}
.spring-seal-button::after {
  width: 15px;
  height: 16px;
  background: currentColor;
  mask: var(--spring-chun) center / contain no-repeat;
}
.spring-seal-button:is(:hover, :focus-visible) {
  color: var(--theme-brand-text);
}
.spring-seal-button:active::before,
.spring-seal-button:active::after {
  transform: scale(0.94);
}
.spring-seal-button:focus-visible {
  outline: 2px solid var(--theme-focus);
  outline-offset: -1px;
}
.spring-seal-status {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

@media (prefers-reduced-motion: reduce) {
  .spring-seal-button::before,
  .spring-seal-button::after,
  .spring-seal-button:active::before,
  .spring-seal-button:active::after {
    transition: none;
    transform: none;
  }
}
</style>
