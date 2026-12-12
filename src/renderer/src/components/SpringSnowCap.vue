<template>
  <component
    :is="row ? 'span' : 'button'"
    ref="button"
    :type="row ? undefined : 'button'"
    class="spring-snow-cap"
    :class="['spring-snow-cap--' + place, { 'login-star-snow': place === 'star' }]"
  />
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { mountSnowCap } from '../../../../website/assets/holiday/spring-snow.mjs'
import '../../../../website/assets/holiday/spring-snow.css'

const props = defineProps({
  place: { type: String, required: true },
  row: { type: Object, default: null }
})
const button = ref(null)
let stop
onMounted(() => {
  stop = mountSnowCap(button.value, props.place, props.row)
})
onBeforeUnmount(() => stop?.())
</script>
