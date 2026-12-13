<template>
  <component
    :is="interactive ? 'button' : 'span'"
    class="group-identity"
    :class="{ 'is-group': group }"
    :type="interactive ? 'button' : undefined"
    :title="qzoneLabel(label) + (interactive ? ' · 进入空间' : '')"
    :aria-label="interactive ? '查看' + label + '的空间' : undefined"
    :aria-hidden="group || undefined"
    :style="{ '--avatar-size': size + 'px' }"
    @click="open"
  >
    <span class="identity-avatar" aria-hidden="true">
      <img
        v-if="src && !failed"
        :key="src"
        :src="src"
        loading="lazy"
        decoding="async"
        alt=""
        @error="failed = true"
      />
      <template v-else>{{ Array.from(label)[0] }}</template>
    </span>
    <span v-if="!group && !compact" class="identity-text">
      <span class="identity-label"><QzoneDisplayName :name="label" /></span>
      <small v-if="subtitle"><QzoneDisplayName :name="subtitle" /></small>
    </span>
  </component>
</template>

<script setup>
import QzoneDisplayName from '@renderer/components/QzoneDisplayName/index.vue'
import { computed, ref, watch } from 'vue'
import { qzoneLabel } from '@shared/qzone-text.mjs'
import { groupAvatarUrl } from '@shared/qq-group'
import { getQQAvatarUrl } from '@renderer/utils/formatters'

const props = defineProps({
  uin: [String, Number],
  name: String,
  subtitle: String,
  group: Boolean,
  compact: Boolean,
  size: { type: Number, default: 22 }
})
const emit = defineEmits(['enter'])
const id = computed(() => String(props.uin || '').replace(/^o/, ''))
const interactive = computed(() => !props.group && !!src.value)
const label = computed(
  () => props.name || (props.group ? '群' : interactive.value ? 'QQ ' + id.value : '群成员')
)
const src = computed(() => {
  const key = id.value
  if (!/^[1-9]\d{4,11}$/.test(key)) return ''
  return props.group ? groupAvatarUrl(key) : getQQAvatarUrl(key, 100)
})
const failed = ref(false)
watch(src, () => {
  failed.value = false
})
const open = () => {
  if (interactive.value) emit('enter', { uin: id.value, name: label.value, img: src.value })
}
</script>

<style scoped>
.group-identity {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  min-width: 0;
  padding: 0;
  background: none;
  border: 0;
  color: inherit;
  font: inherit;
  vertical-align: middle;
  border-radius: var(--theme-radius-sm);
}
button.group-identity {
  cursor: pointer;
}
button.group-identity:hover {
  color: var(--theme-brand-accent);
}
button.group-identity:focus-visible {
  outline: 2px solid var(--theme-focus);
  outline-offset: 2px;
}
.identity-avatar {
  display: grid;
  place-items: center;
  width: var(--avatar-size);
  height: var(--avatar-size);
  flex: none;
  border-radius: 50%;
  overflow: hidden;
  background: var(--theme-brand-soft);
  color: var(--theme-brand-accent);
  font-size: calc(var(--avatar-size) * 0.45);
  font-weight: 600;
}
.is-group {
  flex: none;
}
.is-group .identity-avatar {
  border-radius: var(--theme-radius-md);
}
.identity-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.identity-text {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 3px;
  min-width: 0;
  text-align: start;
}
.identity-text small {
  color: var(--theme-text-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.identity-label {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
