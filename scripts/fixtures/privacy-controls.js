import { createApp, h, nextTick } from 'vue'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import '@renderer/styles/design-tokens.css'
import '@renderer/styles/themes/qzone-dark.css'
import TitleBar from '@renderer/components/CustomTitleBar/index.vue'
import { usePrivacyStore } from '@renderer/store/privacy.store'

// Isolated session only: no account credentials, files, updater or feedback backend.
window.api = { invoke: async () => ({ version: '2.9.0', apiBaseUrl: '' }), on: () => () => {} }
window.QzoneAPI = {
  demoMode: true,
  update: new Proxy(
    {},
    { get: (_, key) => (key.startsWith('on') ? () => () => {} : async () => ({})) }
  )
}
const pinia = createPinia()
const app = createApp({ render: () => h(TitleBar) })
  .use(pinia)
  .use(ElementPlus)
app.mount('#app')
const privacy = usePrivacyStore(pinia)
window.privacyControlsReady = nextTick().then(() => true)
window.privacySnapshot = () => ({
  mode: privacy.privacyMode,
  remember: privacy.rememberPrivacyMode,
  saved: JSON.parse(localStorage.getItem('global-privacy-preference') || 'null'),
  label: document.querySelector('.global-privacy-btn')?.textContent.trim()
})
window.privacyPress = async (milliseconds) => {
  const button = document.querySelector('.global-privacy-btn')
  button.dispatchEvent(
    new PointerEvent('pointerdown', {
      button: 0,
      isPrimary: true,
      clientX: 1,
      clientY: 1,
      bubbles: true
    })
  )
  if (milliseconds) await new Promise((resolve) => setTimeout(resolve, milliseconds))
  button.dispatchEvent(new PointerEvent('pointerup', { button: 0, isPrimary: true, bubbles: true }))
  button.dispatchEvent(new MouseEvent('click', { button: 0, detail: 1, bubbles: true }))
  await nextTick()
  return window.privacySnapshot()
}
window.privacyNewSession = () => sessionStorage.clear()
