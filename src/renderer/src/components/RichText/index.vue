<template>
  <span class="rich-text">
    <template v-for="(segment, index) in parsedSegments" :key="index">
      <!-- 普通文本 -->
      <span v-if="segment.type === 'text'" class="text-segment">{{ segment.content }}</span>

      <!-- @提及 -->
      <template v-else-if="segment.type === 'mention'">
        <el-tooltip v-if="interactiveMentions" :content="`QQ: ${segment.uin}`" placement="top">
          <button
            type="button"
            class="mention-segment"
            :aria-label="`查看 ${segment.nick} 的空间`"
            @click="handleMentionClick(segment)"
          >
            @<QzoneDisplayName :name="segment.nick" />
          </button>
        </el-tooltip>
        <span v-else class="mention-preview"
          >@<QzoneDisplayName :name="segment.nick === segment.uin ? 'QQ 用户' : segment.nick"
        /></span>
      </template>

      <!-- 表情 -->
      <img
        v-else-if="segment.type === 'emoji' && !failed.has(segment.code)"
        :src="segment.url"
        alt="[表情]"
        :title="segment.code"
        class="emoji-segment"
        @error="failed.add(segment.code)"
      />
      <span v-else>[表情]</span>
    </template>
  </span>
</template>

<script setup>
import QzoneDisplayName from '@renderer/components/QzoneDisplayName/index.vue'
import { computed, ref } from 'vue'
import { parseRichText } from '@renderer/utils/formatters'

const props = defineProps({
  text: {
    type: String,
    default: ''
  },
  interactiveMentions: { type: Boolean, default: true }
})

const emit = defineEmits(['mention-click'])

// 解析文本
const parsedSegments = computed(() => {
  return parseRichText(props.text)
})

// 处理@提及点击
const handleMentionClick = (mention) => {
  emit('mention-click', mention)
}

const failed = ref(new Set())
</script>

<style scoped>
.rich-text {
  display: inline;
  white-space: pre-line;
  word-break: break-word;
  line-height: inherit;
}

.text-segment {
  color: inherit;
  display: inline;
  vertical-align: baseline;
}

.mention-preview {
  color: var(--theme-info);
}

.mention-segment {
  display: inline;
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--theme-info);
  font: inherit;
  font-weight: 500;
  cursor: pointer;
  transition:
    color var(--ds-dur-fast) var(--ds-ease-soft),
    background-color var(--ds-dur-fast) var(--ds-ease-soft);
  padding: 0 2px;
  border-radius: 2px;
}

.mention-segment:hover {
  color: var(--theme-info-text);
  background: var(--theme-info-soft);
}

.mention-segment:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .mention-segment {
    transition: none;
  }
}

.emoji-segment {
  display: inline-block;
  width: 1em;
  height: 1em;
  vertical-align: -0.12em;
  margin: 0 1px;
  line-height: 1;
  object-fit: contain;
}

.emoji-fallback {
  display: inline;
  color: var(--theme-text-muted);
  font-size: 12px;
}
</style>
