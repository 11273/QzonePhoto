import { computed, ref, watch } from 'vue'
import { birthdayLabel } from '@shared/memory-index.mjs'

export function useBirthdays(account) {
  const reminders = ref({})
  const key = () => 'qzone.birthday.' + account()
  function refresh() {
    try {
      const data = JSON.parse(localStorage.getItem(key()) || '{}')
      reminders.value = Object.fromEntries(
        Object.entries(data).filter(
          ([id, v]) =>
            /^\d{5,12}$/.test(id) && v?.month > 0 && v.month <= 12 && v.day > 0 && v.day <= 31
        )
      )
    } catch {
      reminders.value = {}
    }
  }
  watch(account, refresh, { immediate: true })
  function change(id, card) {
    if (!account() || !/^\d{5,12}$/.test(id)) return false
    const next = { ...reminders.value }
    if (card)
      next[id] = { name: card.nickname || '好友', month: card.birthmonth, day: card.birthday }
    else delete next[id]
    try {
      localStorage.setItem(key(), JSON.stringify(next))
      reminders.value = next
      return true
    } catch {
      return false
    }
  }
  const upcoming = computed(() =>
    Object.entries(reminders.value)
      .map(([uin, r]) => ({ ...r, uin, label: birthdayLabel(r.month, r.day) }))
      .filter((r) => r.label)
  )
  return { reminders, refresh, change, upcoming }
}
