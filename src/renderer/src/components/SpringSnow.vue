<template>
  <div class="spring-snow" :class="{ 'is-paused': paused }" aria-hidden="true">
    <i
      v-for="(flake, index) in flakes"
      :key="flake.id"
      :class="['spring-flake', 'spring-flake--' + flake.kind]"
      :style="flake.style"
      @animationend.self="flakes[index] = makeFlake(index)"
    ></i>
  </div>
</template>

<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'

const paused = ref(document.hidden)
let nextId = 0
const range = (from, to) => from + Math.random() * (to - from)
const depths = ['powder', 'crystal', 'cluster']
const initialDepth = Math.floor(Math.random() * depths.length)

// Spread the flakes through the window. Each slot moves only after its previous flake has melted.
function makeFlake(index, initial = false) {
  const row = Math.floor(index / 6)
  const kind = depths[(initialDepth + index + row) % depths.length]
  const size =
    kind === 'crystal' ? range(10, 16) : kind === 'cluster' ? range(3.5, 6.5) : range(1.8, 3.6)
  const life = range(15, 29)
  return {
    id: nextId++,
    kind,
    style: {
      left: (((index % 6) + range(0.08, 0.92)) * 100) / 6 + '%',
      top: (row + range(0.03, 0.87)) * 29 + '%',
      '--size': size.toFixed(1) + 'px',
      '--ink': range(0.23, 0.47).toFixed(2),
      '--fall': Math.round(range(26, 72)) + 'px',
      '--drift': Math.round(range(-26, 26)) + 'px',
      '--angle': Math.round(range(-65, 65)) + 'deg',
      '--life': life.toFixed(2) + 's',
      '--delay': (initial ? -range(0.06, 0.96) * life : range(0, 2)).toFixed(2) + 's'
    }
  }
}
const flakes = ref(Array.from({ length: 18 }, (_, i) => makeFlake(i, true)))
const syncVisibility = () => {
  paused.value = document.hidden
}
onMounted(() => document.addEventListener('visibilitychange', syncVisibility))
onBeforeUnmount(() => document.removeEventListener('visibilitychange', syncVisibility))
</script>

<style scoped>
.spring-snow {
  position: fixed;
  inset: 36px 0 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
  contain: strict;
}
.spring-flake {
  position: absolute;
  width: var(--size);
  height: var(--size);
  animation: spring-snow-melt var(--life) linear var(--delay) both;
}
.spring-flake--crystal {
  background: linear-gradient(135deg, var(--spring-snow) 20%, var(--spring-ice));
  mask: var(--spring-snowflake) center / contain no-repeat;
}
.spring-flake--cluster {
  background:
    radial-gradient(circle at 34% 48%, var(--spring-snow) 14%, transparent 48%),
    radial-gradient(circle at 63% 60%, var(--spring-ice) 18%, transparent 50%),
    radial-gradient(circle at 59% 32%, var(--spring-snow) 9%, transparent 38%);
}
.spring-flake--powder {
  border-radius: 50%;
  background: radial-gradient(circle, var(--spring-snow) 15%, transparent 74%);
}
@keyframes spring-snow-melt {
  0% {
    opacity: 0;
    transform: translate(0, -5px) rotate(var(--angle)) scale(0.66);
  }
  18% {
    opacity: calc(var(--ink) * var(--spring-snow-light, 1));
  }
  46% {
    transform: translate(calc(var(--drift) * 0.47), calc(var(--fall) * 0.43))
      rotate(calc(var(--angle) + 19deg)) scale(1);
  }
  64% {
    opacity: calc(var(--ink) * var(--spring-snow-light, 1));
    transform: translate(calc(var(--drift) * 0.65), calc(var(--fall) * 0.62))
      rotate(calc(var(--angle) + 27deg)) scale(0.98);
  }
  100% {
    opacity: 0;
    transform: translate(var(--drift), var(--fall)) rotate(calc(var(--angle) + 42deg)) scale(0.42);
  }
}
.is-paused .spring-flake {
  animation-play-state: paused;
}
@media (prefers-reduced-motion: reduce) {
  .spring-flake {
    animation: none;
    opacity: calc(var(--ink) * 0.65);
    transform: rotate(var(--angle));
  }
}
@media (prefers-reduced-transparency: reduce) {
  .spring-snow {
    display: none;
  }
}
</style>
