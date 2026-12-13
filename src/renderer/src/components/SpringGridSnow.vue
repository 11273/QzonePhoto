<template>
  <div ref="layer" class="spring-grid-snow" aria-hidden="true">
    <SpringSnowCap
      v-for="row in rows"
      :key="row.key"
      place="media"
      :row="row"
      :style="{ top: 'calc(' + row.top + 'px - var(--snow-rim))' }"
    />
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import SpringSnowCap from './SpringSnowCap.vue'

const props = defineProps({
  count: { type: Number, required: true },
  grouped: Boolean,
  size: { type: String, default: '' }
})
const layer = ref(null)
const rows = ref([])
let observer

// 同一相册内的各日期共用列宽。上方已经被照片挡住的列不再积雪。
function measureRows() {
  const container = layer.value.parentElement
  const origin = layer.value.getBoundingClientRect()
  const ledges = []
  let covered = 0
  const groups = props.grouped ? container.children : [container]
  for (const group of groups) {
    const grid = props.grouped ? group.querySelector(':scope > .photo-grid') : group
    if (!grid) continue
    const cells = grid.children
    const start = cells[0] === layer.value ? 1 : 0
    const first = cells[start]
    if (!first || !first.offsetWidth) continue
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
    const tiles = []
    for (let i = start + covered; i < Math.min(cells.length, start + columns); i++) {
      const cell = cells[i]
      if (!cell.matches('.photo-item, .video-card, .friend-photo-card, .album-tile')) break
      const rect = cell.getBoundingClientRect()
      tiles.push({ left: rect.left - origin.left, width: rect.width })
    }
    if (tiles.length) {
      const top = first.getBoundingClientRect().top - origin.top
      const headerHeight = group.querySelector(':scope > .date-header')?.offsetHeight || 0
      ledges.push({ top, headerHeight, tiles, key: JSON.stringify([covered, headerHeight, tiles]) })
      covered += tiles.length
    }
    if (covered >= columns || !props.grouped) break
  }
  return ledges
}

function update() {
  if (!layer.value?.offsetWidth) return
  rows.value = measureRows()
}

onMounted(() => {
  observer = new ResizeObserver(update)
  observer.observe(layer.value)
})
watch(() => [props.size, props.count], update, { flush: 'post' })
onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>

<style>
:is(.photo-timeline, .video-list, .friend-photos-grid, .album-grid):has(> .spring-grid-snow) {
  position: relative;
}
.spring-grid-snow {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
}
</style>
