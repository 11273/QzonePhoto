<template>
  <!--
    通用评论列表 + 回复树。
    使用方负责把不同 API（photo getFeeds / shuoshuo emotion_msglist）的字段
    normalize 成统一 shape 再传进来：

    Comment {
      id?: string,
      uin: string,
      author: string,
      text: string,
      time: string,        // 已格式化的时间字符串
      deviceName?: string, // 评论者设备（可选；通常来自 shuoshuo enrichment）
      responses?: Array<Reply>
    }
    Reply {
      id?: string,
      uin: string,
      author: string,
      text: string,
      time: string,
      targetUin?: string,
      targetNick?: string
    }
  -->
  <div v-if="normalizedComments.length > 0" class="feed-comments">
    <div
      v-for="comment in normalizedComments"
      :key="comment.id || comment.uin + comment.time"
      class="comment-item"
    >
      <div class="comment-row">
        <el-tooltip :content="`QQ: ${comment.uin}`" placement="top">
          <button
            type="button"
            class="comment-avatar-button"
            title="在应用内查看空间"
            @click="emit('author-click', comment)"
          >
            <img
              :src="getAvatarUrl(comment.uin)"
              :alt="comment.author"
              class="comment-avatar"
              @error="onAvatarError"
            />
          </button>
        </el-tooltip>
        <div class="comment-content">
          <div class="comment-header">
            <el-tooltip :content="`QQ: ${comment.uin}`" placement="top">
              <button
                type="button"
                class="comment-author"
                :aria-label="`查看 ${comment.author} 的空间`"
                @click="emit('author-click', comment)"
              >
                <QzoneDisplayName :name="comment.author" />
              </button>
            </el-tooltip>
            <span v-if="comment.time" class="comment-time">{{ comment.time }}</span>
            <span
              v-if="comment.deviceName"
              class="comment-device"
              :title="`来自 ${comment.deviceName}`"
            >
              <Smartphone :size="10" />{{ comment.deviceName }}
            </span>
          </div>
          <RichText
            :text="comment.text"
            class="comment-text-content"
            @mention-click="(m) => emit('mention-click', m)"
          />

          <div v-if="comment.responses && comment.responses.length > 0" class="comment-responses">
            <div
              v-for="reply in comment.responses"
              :key="reply.id || reply.uin + reply.time"
              class="response-row"
            >
              <div class="response-content">
                <div class="response-header">
                  <el-tooltip :content="`QQ: ${reply.uin}`" placement="top">
                    <button
                      type="button"
                      class="response-author"
                      :aria-label="`查看 ${reply.author} 的空间`"
                      @click="emit('author-click', reply)"
                    >
                      <QzoneDisplayName :name="reply.author" />
                    </button>
                  </el-tooltip>
                  <span v-if="reply.targetNick || reply.targetUin" class="response-target">
                    回复
                    <button
                      v-if="reply.targetUin"
                      type="button"
                      class="target-name"
                      :aria-label="`查看回复对象 ${replyTargetLabel(reply)} 的空间`"
                      @click="
                        emit('mention-click', { uin: reply.targetUin, name: reply.targetNick })
                      "
                    >
                      {{ reply.targetNick ? `@${reply.targetNick}` : `QQ：${reply.targetUin}` }}
                    </button>
                    <span v-else class="target-name"
                      >@<QzoneDisplayName :name="reply.targetNick"
                    /></span>
                  </span>
                  <span v-if="reply.time" class="response-time">{{ reply.time }}</span>
                </div>
                <RichText
                  :text="reply.text"
                  class="response-text-content"
                  @mention-click="(m) => emit('mention-click', m)"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import QzoneDisplayName from '@renderer/components/QzoneDisplayName/index.vue'
import { computed } from 'vue'
import RichText from '@renderer/components/RichText/index.vue'
import { getQQAvatarUrl } from '@renderer/utils/formatters'
import {
  normalizeCommentDisplayName,
  normalizeCommentDisplayText
} from '@renderer/utils/feedCommentText'
import { Smartphone } from '@lucide/vue'

const props = defineProps({
  comments: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['mention-click', 'author-click'])

const replyTargetLabel = (reply) => reply.targetNick || `QQ ${reply.targetUin}`

const cleanComment = (item) => ({
  ...item,
  author: normalizeCommentDisplayName(item?.author) || String(item?.uin || ''),
  targetNick: normalizeCommentDisplayName(item?.targetNick),
  text: normalizeCommentDisplayText(item?.text),
  responses: Array.isArray(item?.responses) ? item.responses.map(cleanComment) : []
})

const normalizedComments = computed(() => props.comments.map(cleanComment))

const getAvatarUrl = (uin) => getQQAvatarUrl(uin)

const onAvatarError = (event) => {
  const image = event.currentTarget || event.target
  if (!image) return
  // 当前地址本身已经是 QQ 头像兜底；失败后移除 src，避免远程 GIF 再失败形成循环。
  image.removeAttribute('src')
  image.classList.add('is-avatar-placeholder')
}
</script>

<style lang="scss" scoped>
.feed-comments {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  flex-basis: 100%;
  margin-top: 6px;
  background: var(--theme-surface-soft);
  border: 1px solid var(--theme-border-subtle);
  border-radius: var(--theme-radius-md);
  padding: 10px 12px;
}

.comment-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.comment-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.comment-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--theme-surface-hover);
  object-fit: cover;
}

.comment-avatar-button {
  display: block;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  cursor: pointer;
  transition: transform var(--theme-duration-fast) var(--theme-ease);

  &:hover {
    transform: scale(1.06);
  }
}

.comment-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.comment-header {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.comment-author {
  padding: 0;
  appearance: none;
  border: 0;
  background: transparent;
  font-family: inherit;
  color: var(--theme-info);
  font-weight: 500;
  font-size: 12px;
  cursor: pointer;
  transition: color var(--theme-duration-fast) var(--theme-ease);

  &:hover {
    color: var(--theme-info-text);
  }

  &:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
    border-radius: 2px;
  }
}

.comment-time {
  color: var(--theme-text-subtle);
  font-size: 11px;
  flex-shrink: 0;
  white-space: nowrap;
}

.comment-device {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: var(--theme-text-subtle);
  font-size: 10px;
  max-width: 120px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.comment-text-content {
  display: block !important;
  color: var(--theme-text-primary);
  font-size: 13px;
  line-height: 1.55;
  word-break: break-word;
  text-align: left;
  white-space: pre-line !important;

  :deep(.rich-text) {
    display: block;
    text-align: left;
    white-space: pre-line;
  }
}

/* ========== 回复树（层级 2） ========== */
.comment-responses {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 6px;
  padding: 8px 10px;
  background: var(--theme-surface-soft);
  border-left: 2px solid var(--theme-info-border);
  border-radius: 0 var(--theme-radius-sm) var(--theme-radius-sm) 0;
}

.response-row {
  display: block;
  min-width: 0;
}

.response-content {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.response-header {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11px;
}

.response-author {
  padding: 0;
  appearance: none;
  border: 0;
  background: transparent;
  font: inherit;
  color: var(--theme-info);
  font-weight: 500;
  cursor: pointer;

  &:hover {
    color: var(--theme-info-text);
  }

  &:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
    border-radius: 2px;
  }
}

/* 修复：评论中的评论不要左右分栏，昵称与内容保持自然流 */
.response-target {
  color: var(--theme-text-subtle);
  .target-name {
    color: var(--theme-info);
  }

  button.target-name {
    border: 0;
    padding: 0;
    background: none;
    font: inherit;
    cursor: pointer;

    &:hover {
      color: var(--theme-info-text);
    }

    &:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
      border-radius: 2px;
    }
  }
}

.response-time {
  color: var(--theme-text-subtle);
}

.response-text-content {
  display: block !important;
  color: var(--theme-text-secondary);
  font-size: 12px;
  line-height: 1.5;
  text-align: left;
  width: 100%;
  word-break: break-word;
  white-space: pre-line !important;

  :deep(.rich-text) {
    display: block;
    text-align: left;
    white-space: pre-line;
  }

  :deep(.text-segment) {
    white-space: pre-line;
  }
}

@media (prefers-reduced-motion: reduce) {
  .comment-avatar-button,
  .comment-author,
  .response-author,
  .target-name {
    transition: none !important;
  }

  .comment-avatar-button:hover {
    transform: none !important;
  }
}
</style>
