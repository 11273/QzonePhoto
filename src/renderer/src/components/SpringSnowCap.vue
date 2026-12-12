<template>
  <button
    ref="button"
    type="button"
    class="spring-snow-cap"
    :class="['spring-snow-cap--' + place, { 'login-star-snow': place === 'star' }]"
  ></button>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { mountSnowCap } from '../../../../website/assets/holiday/spring-snow.mjs'
import '../../../../website/assets/holiday/spring-snow.css'

const props = defineProps({
  place: { type: String, required: true }
})
const button = ref(null)
let stop
onMounted(() => {
  stop = mountSnowCap(
    button.value,
    props.place,
    Number(document.documentElement.dataset.springSnow) || 0
  )
})
onBeforeUnmount(() => stop?.())
</script>
