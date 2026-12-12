<template>
  <AppActionButton
    ui-size="compact"
    data-holiday-action="archive"
    :title="action"
    :aria-label="action"
    @click="archive.busy ? archive.show() : (visible = true)"
  >
    <FileDown :size="14" aria-hidden="true" />
    <span>{{ action }}</span>
  </AppActionButton>
  <SpaceArchiveDialog
    v-model="visible"
    :active-key="source.key"
    :active-label="source.label"
    :loaded-count="items.length"
    :group-name="group.name"
    :group-sources="sources"
    @save="start"
  />
</template>

<script setup>
import { computed, ref } from 'vue'
import { FileDown } from '@lucide/vue'
import AppActionButton from '@renderer/components/AppActionButton/index.vue'
import { useArchiveStore } from '@renderer/store/archive.store'
import { useUserStore } from '@renderer/store/user.store'
import { resolveSelfQzoneUin } from '@renderer/utils/qzone-identity'
import { groupArchiveSources, saveGroupArchive } from '@renderer/utils/groupArchive'
import SpaceArchiveDialog from './space-archive-dialog.vue'

const props = defineProps({
  group: { type: Object, required: true },
  section: { type: String, required: true },
  items: { type: Array, required: true },
  album: { type: Object, default: null },
  folderPath: { type: String, default: '' }
})
const archive = useArchiveStore()
const user = useUserStore()
const visible = ref(false)
const action = computed(() => (archive.busy ? '查看保存进度' : '离线保存'))
const sources = computed(() => groupArchiveSources(props.album))
const source = computed(() => sources.value.find((item) => item.section === props.section))
const start = (options) =>
  saveGroupArchive({
    ...options,
    api: window.QzoneAPI,
    store: archive,
    currentAccount: () => resolveSelfQzoneUin(user),
    group: { id: props.group.id, name: props.group.name },
    album: props.album && { ...props.album },
    loaded: options.scope === 'loaded' ? JSON.parse(JSON.stringify(props.items)) : [],
    folderPath: props.folderPath
  })
</script>
