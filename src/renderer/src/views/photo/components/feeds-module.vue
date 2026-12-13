<template>
  <div class="feeds-module">
    <ModuleHeader :title="activeSourceTitle" :subtitle="headerCountText">
      <template #actions>
        <SpaceHistory
          v-if="activeKey === 'home' && !isFriendContext"
          :visitor="visitor"
          :load-more="loadMoreVisitors"
        />
        <AppActionButton
          v-if="supportsFeedArchive"
          ui-size="compact"
          :disabled="loading && !archiving"
          title="选择要保存的空间内容，断网后也能查看"
          data-holiday-action="archive"
          @click="archiving ? archiveStore.show() : (archiveOptionsVisible = true)"
        >
          <FileDown :size="14" />{{ archiving ? '查看保存进度' : '离线保存' }}
        </AppActionButton>
        <AppActionButton
          v-if="totalMediaCount && activeSource.kind !== 'messageBoard' && activeKey !== 'aboutMe'"
          variant="primary"
          ui-size="compact"
          :disabled="downloadingAll"
          data-holiday-action="download"
          @click="downloadAll"
        >
          <Download :size="14" />
          {{ downloadingAll ? '加入下载…' : `下载全部 ${totalMediaCount}` }}
        </AppActionButton>
        <AppRefreshButton :loading="loading" :disabled="loading" @click="handleRefresh" />
      </template>
    </ModuleHeader>

    <!-- 分类切换：好友动态 / 特别关心 / 与我相关 / 那年今日 -->
    <nav
      ref="sourcesRef"
      class="fm-sources"
      :class="{
        'is-overflowing': sourceScrollState.overflowing,
        'can-scroll-left': sourceScrollState.canScrollLeft,
        'can-scroll-right': sourceScrollState.canScrollRight
      }"
      role="tablist"
      aria-label="动态分类"
      aria-orientation="horizontal"
      @scroll.passive="updateSourceOverflow"
    >
      <button
        v-for="(src, sourceIndex) in sources"
        :key="src.key"
        type="button"
        class="fm-source"
        :class="{ active: src.key === activeKey }"
        role="tab"
        :aria-selected="src.key === activeKey"
        :tabindex="src.key === activeKey ? 0 : -1"
        @click="switchSource(src.key, sourceIndex)"
        @focus="scrollSourceIntoView(sourceIndex)"
        @keydown="handleSourceKeydown($event, sourceIndex)"
      >
        <component :is="src.icon" :size="16" class="fm-source-icon" aria-hidden="true" />
        <span class="fm-source-label">{{ src.label }}</span>
      </button>
    </nav>

    <nav v-if="activeKey === 'aboutMe'" class="fm-fav-filters" aria-label="互动类型">
      <button
        v-for="(label, type) in interactionFilters"
        :key="type"
        type="button"
        class="fm-fav-filter"
        :class="{ active: interactionFilter === type }"
        :aria-pressed="interactionFilter === type"
        @click="interactionFilter = type"
      >
        {{ label }}
      </button>
    </nav>

    <nav v-if="activeKey === 'share'" class="fm-fav-filters" aria-label="分享范围">
      <button
        v-for="entry in shareViews"
        :key="entry.key"
        type="button"
        class="fm-fav-filter"
        :class="{ active: shareScope === entry.key }"
        :aria-pressed="shareScope === entry.key"
        @click="changeShare(entry.key, shareType)"
      >
        {{ entry.label }}
      </button>
      <select
        class="fm-fav-filter"
        aria-label="分享分类"
        :value="shareType"
        @change="changeShare(shareScope, Number($event.target.value))"
      >
        <option v-for="(label, value) in shareTypes" :key="value" :value="value">
          {{ label }}
        </option>
      </select>
    </nav>
    <nav v-if="activeKey === 'blog'" class="fm-fav-filters" aria-label="日志整理">
      <select v-model="blogCategory" class="fm-fav-filter" aria-label="已加载日志分类">
        <option value="">全部分类</option>
        <option v-for="category in blogCategories" :key="category" :value="category">
          {{ category }}
        </option>
      </select>
      <select v-model="blogMonth" class="fm-fav-filter" aria-label="已加载日志月份">
        <option value="">全部月份</option>
        <option v-for="month in blogMonths" :key="month" :value="month">{{ month }}</option>
      </select>
    </nav>
    <nav v-if="activeKey === 'fav'" class="fm-fav-filters" aria-label="收藏分类">
      <button
        v-for="filter in FAVORITE_FILTERS"
        :key="filter.type"
        type="button"
        class="fm-fav-filter"
        :class="{ active: filter.type === favoriteType }"
        :aria-pressed="filter.type === favoriteType"
        @click="switchFavoriteFilter(filter.type)"
      >
        <span>{{ filter.label }}</span>
        <em v-if="favoriteTypeCount(filter.type) !== null">
          {{ formatFilterCount(favoriteTypeCount(filter.type)) }}
        </em>
      </button>
    </nav>

    <div
      v-if="activeKey === 'messageBoard' && messageAudit.count > 0"
      class="fm-audit-notice"
      role="status"
    >
      <span>有 {{ messageAudit.count }} 条留言正在等待审核</span>
      <small>为避免误操作，请前往 QQ 空间官网处理</small>
    </div>

    <!-- 主体：瀑布流卡片 -->
    <el-scrollbar ref="scrollbarRef" class="fm-scroll" @scroll="handleScroll">
      <div class="fm-wrap">
        <div v-if="activeKey === 'messageBoard' && boardIntro" class="fm-board-intro">
          <strong>主人寄语</strong>{{ boardIntro }}
        </div>
        <LoadingState
          v-if="
            (loading && feeds.length === 0) ||
            (activeKey === 'aboutMe' && loadingMore && !filteredFeeds.length)
          "
          :text="`正在加载${activeSourceTitle}...`"
        />

        <div v-else-if="filteredFeeds.length === 0 && !loading" class="fm-empty-wrap">
          <EmptyState
            :icon="MessageCircle"
            :title="emptyStateTitle"
            :description="emptyStateDesc"
            :semantic-role="failureStateIsError ? 'alert' : 'status'"
            :aria-live="failureStateIsError ? 'assertive' : 'polite'"
          />
          <button
            v-if="loadFailureState?.retryable"
            type="button"
            class="fm-retry-btn"
            @click="handleRefresh"
          >
            重新加载
          </button>
          <ContentPartialNotice
            v-if="activeKey === 'aboutMe' && interactionPartialState && !loadFailureState"
            :state="interactionPartialState"
            title="部分来源暂未读全"
            @retry="retryInteractionHistory"
          />
        </div>

        <template v-else-if="activeSource.kind === 'messageBoard'">
          <div class="fm-message-list">
            <article
              v-for="(message, messageIndex) in filteredFeeds"
              :key="message.tid"
              class="mb-card"
            >
              <SeasonalSnowCap
                v-if="activeThemeId === 'spring-festival-dark' && messageIndex === 0"
                place="feed"
              />
              <button
                type="button"
                class="mb-avatar-link"
                @click="openQzoneProfile(message, message.userHome)"
              >
                <img
                  :src="message.avatar || avatarUrl(message.uin)"
                  :alt="message.name"
                  class="mb-avatar"
                  referrerpolicy="no-referrer"
                  @error="onAvatarError($event, message.uin)"
                />
              </button>
              <div class="mb-body">
                <header class="mb-head">
                  <div class="mb-author">
                    <button
                      type="button"
                      class="mb-name"
                      @click="openQzoneProfile(message, message.userHome)"
                    >
                      <QzoneDisplayName :name="message.name || message.uin" />
                    </button>
                    <span v-if="message.secret" class="mb-privacy">仅彼此可见</span>
                  </div>
                  <div class="mb-meta">
                    <span v-if="message.floor" class="mb-floor">第 {{ message.floor }} 楼</span>
                    <span class="mb-time">{{ message.feedstime }}</span>
                  </div>
                </header>
                <div v-if="message.contentParts.length" class="mb-content-flow">
                  <template
                    v-for="(part, index) in message.contentParts"
                    :key="`${message.tid}-part-${index}`"
                  >
                    <RichText
                      v-if="part.type === 'text'"
                      class="mb-content"
                      :text="part.text"
                      @mention-click="onCommentAuthorClick"
                    />
                    <button
                      v-else-if="part.type === 'image'"
                      class="mb-image"
                      type="button"
                      :style="messageImageStyle(part)"
                      @click="openPreview(message, part.mediaIndex || 0)"
                    >
                      <img
                        :src="part.thumb"
                        :alt="part.alt"
                        loading="lazy"
                        referrerpolicy="no-referrer"
                        @error="onMessageImageError"
                      />
                    </button>
                  </template>
                </div>
                <div v-if="message.signature" class="mb-signature">
                  {{ message.signature }}
                </div>
                <div v-if="message.replies.length" class="mb-replies">
                  <div class="mb-replies-head">
                    <span>{{ message.replies.length }} 条回复</span>
                    <button
                      v-if="messageReplyOverflow(message)"
                      type="button"
                      @click="toggleMessageReplies(message.tid)"
                    >
                      {{ isMessageRepliesExpanded(message.tid) ? '收起' : '展开全部' }}
                    </button>
                  </div>
                  <div
                    v-for="reply in visibleMessageReplies(message)"
                    :key="reply.id"
                    class="mb-reply"
                  >
                    <button type="button" class="mb-reply-author" @click="openQzoneProfile(reply)">
                      <QzoneDisplayName :name="reply.author || reply.uin" />
                    </button>
                    <span v-if="reply.targetName || reply.targetUin" class="mb-reply-target">
                      回复 {{ reply.targetName || `QQ ${reply.targetUin}` }}
                    </span>
                    <RichText
                      class="mb-reply-text"
                      :text="reply.text"
                      @mention-click="onCommentAuthorClick"
                    />
                    <span v-if="reply.time" class="mb-reply-time">{{ reply.time }}</span>
                  </div>
                </div>
              </div>
            </article>
          </div>

          <div v-if="loadingMore" class="fm-loading">
            <el-icon class="is-loading"><Loading /></el-icon>
            加载更多留言…
          </div>
          <ContentPartialNotice
            v-else-if="loadFailureState && filteredFeeds.length > 0"
            :state="loadFailureState"
            :title="`${activeSourceTitle}只显示了已经读取的内容`"
            @retry="loadPage()"
          />
          <div v-else-if="!hasMore" class="fm-end">已加载全部留言</div>
        </template>

        <template v-else>
          <!-- 瀑布流（column-count），卡片自适应高度，最大化空间利用 -->
          <div class="fm-masonry">
            <article
              v-for="(feed, feedIndex) in filteredFeeds"
              :key="feed.tid"
              class="fc-card"
              :class="{
                'is-compact-card':
                  (feed.media?.length || 0) <= 1 && (feed.contentText?.length || 0) < 180,
                'is-top-feed': feed.isTop
              }"
            >
              <SeasonalSnowCap
                v-if="activeThemeId === 'spring-festival-dark' && feedIndex === 0"
                :key="activeKey"
                place="feed"
              />
              <header class="fc-header">
                <button
                  type="button"
                  class="fc-avatar-link"
                  @click="openQzoneProfile(feed, feed.userHome)"
                >
                  <img
                    :src="feed.avatar || avatarUrl(feed.uin)"
                    :alt="feed.name"
                    class="fc-avatar"
                    referrerpolicy="no-referrer"
                    @error="onAvatarError($event, feed.uin)"
                  />
                </button>
                <div class="fc-author">
                  <button
                    type="button"
                    class="fc-name"
                    @click="openQzoneProfile(feed, feed.userHome)"
                  >
                    <QzoneDisplayName class="fc-name-rich" :name="feed.name || feed.uin" />
                  </button>
                  <div class="fc-author-meta">
                    <span v-if="feed.appType" class="fc-type-chip" :data-type="feed.appType">
                      {{ feed.appType }}
                    </span>
                    <span v-if="feed.yearLabel" class="fc-year-chip">
                      {{ feed.yearLabel }}
                    </span>
                    <span v-if="feed.isTop" class="fc-top-chip">
                      <Pin :size="10" />
                      已置顶
                    </span>
                    <span class="fc-time" :title="formatTime(feed.abstime)">
                      {{ feed.feedstime || formatTime(feed.abstime) }}
                    </span>
                  </div>
                </div>
                <div v-if="activeKey !== 'aboutMe'" class="fc-card-actions">
                  <button
                    type="button"
                    class="fc-dl-btn fc-dl-btn-header"
                    :disabled="isFeedCopying(feed.tid)"
                    title="复制正文、原始媒体地址、点赞信息和完整评论"
                    @click="copyFeedContent(feed)"
                  >
                    <ClipboardCopy :size="13" />
                    {{ isFeedCopying(feed.tid) ? '提取中' : '复制' }}
                  </button>
                  <button
                    v-if="feed.media.length"
                    type="button"
                    class="fc-dl-btn fc-dl-btn-header is-download"
                    :disabled="isFeedDownloading(feed.tid)"
                    :aria-label="`下载这条动态的 ${feed.media.length} 个媒体`"
                    :title="`下载这条动态的 ${feed.media.length} 个媒体`"
                    data-holiday-action="download"
                    @click="downloadFeed(feed)"
                  >
                    <Download :size="13" />
                    {{ isFeedDownloading(feed.tid) ? '加入中' : feed.media.length }}
                  </button>
                  <el-dropdown
                    v-if="canManageFeed(feed)"
                    trigger="click"
                    placement="bottom-end"
                    popper-class="feed-actions-popper fm-feed-actions-popper"
                    @command="handleFeedCommand($event, feed)"
                    @click.stop
                  >
                    <button
                      type="button"
                      class="fc-more-btn"
                      :disabled="isFeedMutating(feed)"
                      :aria-label="isFeedMutating(feed) ? '正在处理动态' : '更多动态操作'"
                      :title="isFeedMutating(feed) ? '正在处理…' : '更多操作'"
                      @click.stop
                    >
                      <el-icon v-if="isFeedMutating(feed)" class="is-loading"><Loading /></el-icon>
                      <MoreHorizontal v-else :size="15" />
                    </button>
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item command="toggle-top" :disabled="isFeedMutating(feed)">
                          <PinOff v-if="feed.isTop" :size="14" />
                          <Pin v-else :size="14" />
                          <span>{{ feed.isTop ? '取消置顶' : '置顶动态' }}</span>
                        </el-dropdown-item>
                        <el-dropdown-item
                          command="delete"
                          :disabled="isFeedMutating(feed)"
                          class="feed-delete-menu-item"
                          divided
                        >
                          <Trash2 :size="14" />
                          <span>删除这条动态</span>
                        </el-dropdown-item>
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </div>
              </header>

              <div v-if="feed.actionText" class="fc-action">
                <component
                  :is="feed.actionIcon || interactionIcons[feed.interaction?.kind]"
                  v-if="feed.actionIcon || interactionIcons[feed.interaction?.kind]"
                  :size="13"
                  class="fc-action-icon"
                />
                <QzoneDisplayName :name="feed.actionText" />
              </div>

              <template v-if="feed.interaction">
                <div v-if="feed.interaction.text" class="fc-content fc-content-rich">
                  <RichText :text="feed.interaction.text" @mention-click="onCommentAuthorClick" />
                </div>
                <button
                  v-if="canViewInteractionOriginal(feed)"
                  type="button"
                  class="fc-link-card fc-interaction-original"
                  @click="interactionOriginal = feed"
                >
                  <span class="fc-link-body">
                    <strong>查看原动态</strong>
                    <RichText
                      v-if="feed.interaction.original.content"
                      :text="feed.interaction.original.content"
                      :interactive-mentions="false"
                    />
                  </span>
                  <ChevronRight :size="15" aria-hidden="true" />
                </button>
                <p v-else-if="feed.interaction.kind" class="fc-interaction-unavailable">
                  原动态暂不可查看
                </p>
              </template>
              <div v-if="!feed.interaction && feed.contentText" class="fc-content fc-content-rich">
                <RichText :text="feed.contentText" @mention-click="onCommentAuthorClick" />
              </div>

              <button
                v-if="!feed.interaction && feed.linkCard"
                type="button"
                class="fc-link-card"
                :disabled="!feed.linkCard.url"
                @click="openExternalLink(feed.linkCard.url)"
              >
                <img
                  v-if="feed.linkCard.thumbnail"
                  :src="feed.linkCard.thumbnail"
                  :alt="feed.linkCard.title"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
                <span class="fc-link-body">
                  <strong><QzoneDisplayName :name="feed.linkCard.title" /></strong>
                  <span v-if="feed.linkCard.description"
                    ><QzoneDisplayName :name="feed.linkCard.description"
                  /></span>
                  <small v-if="feed.linkCard.source"
                    ><QzoneDisplayName :name="feed.linkCard.source"
                  /></small>
                  <small v-if="feed.isShare && !feed.linkCard.url">仅有分享信息</small>
                </span>
                <ExternalLink v-if="feed.linkCard.url" :size="16" aria-hidden="true" />
              </button>

              <div
                v-if="!feed.interaction && feed.media.length"
                class="fc-media"
                :class="`fc-media-n${Math.min(feed.media.length, 9)}`"
              >
                <button
                  v-for="(media, idx) in feed.media.slice(0, 9)"
                  :key="idx"
                  type="button"
                  class="fc-media-item"
                  :class="{ 'is-video': isVideoMedia(media) }"
                  :aria-label="`${isVideoMedia(media) ? '播放视频' : '查看图片'} ${idx + 1}，共 ${feed.media.length} 个媒体`"
                  @mouseenter="scheduleMediaHoverPreview(feed, media, idx)"
                  @mouseleave="stopMediaHoverPreview(feed, idx)"
                  @focus="scheduleMediaHoverPreview(feed, media, idx)"
                  @blur="stopMediaHoverPreview(feed, idx)"
                  @click="openPreview(feed, idx)"
                >
                  <img
                    v-if="getMediaThumb(feed, media, idx)"
                    :src="getMediaThumb(feed, media, idx)"
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                    referrerpolicy="no-referrer"
                    @error="onMediaThumbError(feed, idx, media)"
                  />
                  <div v-else class="fc-thumb-fallback">
                    <el-icon>
                      <VideoPlay v-if="isVideoMedia(media)" />
                      <Picture v-else />
                    </el-icon>
                  </div>
                  <HoverVideoPreview
                    v-if="isVideoMedia(media)"
                    :active="hoverPreviewKey === mediaHoverKey(feed, idx)"
                    :src="mediaPreviewSource(media)"
                    :poster="getMediaThumb(feed, media, idx)"
                  />
                  <div
                    v-if="isVideoMedia(media) && hoverPreviewKey !== mediaHoverKey(feed, idx)"
                    class="fc-video-overlay"
                    aria-hidden="true"
                  >
                    <span class="fc-video-play">
                      <Play :size="18" :stroke-width="2.6" />
                    </span>
                    <span v-if="formatDuration(media.duration)" class="fc-video-duration">
                      {{ formatDuration(media.duration) }}
                    </span>
                  </div>
                  <div v-if="privacyStore.privacyMode" class="fc-privacy qz-privacy-overlay">
                    <el-icon class="qz-privacy-icon"><Hide /></el-icon>
                    <span class="qz-privacy-text">隐私保护</span>
                  </div>
                  <span v-if="idx === 8 && feed.media.length > 9" class="fc-more-overlay">
                    +{{ feed.media.length - 9 }}
                  </span>
                </button>
              </div>

              <!-- 少量点赞者直接展示姓名；长名单按需展开 -->
              <div
                v-if="!feed.interaction && (feed.likers?.length || feed.likeCount)"
                v-auto-likers="feed"
                class="fc-likers"
              >
                <ThumbsUp :size="11" class="fc-likers-icon" />
                <span class="fc-likers-count">{{ likeTotal(feed) }} 人点赞</span>
                <div
                  v-if="
                    likePreview(feed).length &&
                    !(likeTotal(feed) > 8 && likesExpandedByTid[feed.tid])
                  "
                  class="fc-likers-people"
                >
                  <button
                    v-for="liker in likePreview(feed)"
                    :key="liker.uin"
                    type="button"
                    class="fc-liker-detail"
                    :aria-label="`查看 ${likerLabel(liker)} 的空间`"
                    @click="openQzoneProfile(liker)"
                  >
                    <img
                      :src="avatarUrl(liker.uin)"
                      :alt="likerLabel(liker)"
                      referrerpolicy="no-referrer"
                      @error="onAvatarError($event, liker.uin)"
                    />
                    <span>{{ likerLabel(liker) }}</span>
                  </button>
                </div>
                <span v-if="likeState(feed)?.priming" class="fc-likers-rest" role="status">
                  正在补全昵称…
                </span>
                <span v-else-if="likeState(feed)?.loading" class="fc-likers-rest" role="status">
                  正在加载点赞者…
                </span>
                <button
                  v-else-if="
                    likeTotal(feed) > 8 &&
                    (allLikers(feed).length > 0 || feed.likerFetchable !== false)
                  "
                  type="button"
                  class="fc-likers-toggle"
                  :aria-expanded="!!likesExpandedByTid[feed.tid]"
                  @click="toggleLikers(feed)"
                >
                  {{
                    likesExpandedByTid[feed.tid]
                      ? '收起名单'
                      : feed.likeListComplete === false && feed.likerFetchable === false
                        ? `查看已显示的 ${allLikers(feed).length} 位`
                        : !needsLikerDetails(feed)
                          ? `查看全部 ${likeTotal(feed)} 位点赞者`
                          : likePreview(feed).length
                            ? '继续查看点赞者'
                            : '查看点赞者'
                  }}
                </button>
                <button
                  v-else-if="
                    feed.likerFetchable !== false && allLikers(feed).length < likeTotal(feed)
                  "
                  type="button"
                  class="fc-likers-toggle"
                  @click="ensureLikers(feed, true)"
                >
                  查看点赞者
                </button>
                <button
                  v-if="likeState(feed)?.error"
                  type="button"
                  class="fc-likers-toggle"
                  @click="ensureLikers(feed, true)"
                >
                  {{ likeState(feed).error }} · 重试补全
                </button>
                <span
                  v-if="feed.likeListComplete === false && feed.likerFetchable === false"
                  class="fc-likers-rest"
                >
                  还有点赞者暂时无法显示
                </span>
              </div>
              <div
                v-if="!feed.interaction && likesExpandedByTid[feed.tid] && likeTotal(feed) > 8"
                class="fc-likers-detail"
              >
                <button
                  v-for="liker in visibleLikers(feed)"
                  :key="liker.uin"
                  type="button"
                  class="fc-liker-detail"
                  :aria-label="`查看 ${likerLabel(liker)} 的空间`"
                  @click="openQzoneProfile(liker)"
                >
                  <img
                    :src="avatarUrl(liker.uin)"
                    :alt="likerLabel(liker)"
                    referrerpolicy="no-referrer"
                    @error="onAvatarError($event, liker.uin)"
                  />
                  <span>{{ likerLabel(liker) }}</span>
                </button>
                <button
                  v-if="visibleLikers(feed).length < allLikers(feed).length"
                  type="button"
                  class="fc-likers-toggle"
                  @click="showMoreLikers(feed.tid)"
                >
                  再显示
                  {{ Math.min(40, allLikers(feed).length - visibleLikers(feed).length) }} 位
                </button>
              </div>

              <footer v-if="!feed.interaction" class="fc-footer">
                <div class="fc-stats">
                  <span v-if="feed.likeCount > 0" class="fc-stat" :class="{ liked: feed.isLiked }">
                    <ThumbsUp :size="13" /> {{ feed.likeCount }}
                  </span>
                  <span v-if="feed.cmtCount > 0" class="fc-stat">
                    <MessageCircle :size="13" /> {{ feed.cmtCount }}
                  </span>
                  <span v-if="feed.fwdCount > 0" class="fc-stat">
                    <Repeat2 :size="13" /> {{ feed.fwdCount }}
                  </span>
                  <span
                    v-if="feed.viewCount > 0"
                    class="fc-stat"
                    :title="`${feed.viewCount} 次浏览`"
                  >
                    <Eye :size="13" /> {{ formatBigNum(feed.viewCount) }}
                  </span>
                  <span v-if="feed.deviceName" class="fc-stat" :title="`来自 ${feed.deviceName}`">
                    <Smartphone :size="13" /> <QzoneDisplayName :name="feed.deviceName" />
                  </span>
                </div>
              </footer>

              <!-- 评论预览；展开后加载官网可见的评论和回复 -->
              <div
                v-if="
                  !feed.interaction &&
                  (visibleComments(feed).length ||
                    canExpandMore(feed) ||
                    feed.commentsComplete === false)
                "
                class="fc-comments-wrap"
              >
                <FeedComment
                  v-if="visibleComments(feed).length"
                  :comments="visibleComments(feed)"
                  @author-click="onCommentAuthorClick"
                  @mention-click="onCommentAuthorClick"
                />
                <button
                  v-if="canExpandMore(feed)"
                  class="fc-cmt-more"
                  :disabled="commentsByTid[commentKey(feed)]?.loading"
                  :aria-expanded="!!commentsByTid[commentKey(feed)]?.open"
                  @click="toggleComments(feed)"
                >
                  <el-icon v-if="commentsByTid[commentKey(feed)]?.loading" class="is-loading"
                    ><Loading
                  /></el-icon>
                  <ChevronDown v-else :size="13" />
                  {{
                    commentsByTid[commentKey(feed)]?.loading
                      ? '加载评论…'
                      : commentsByTid[commentKey(feed)]?.open
                        ? commentsByTid[commentKey(feed)]?.expanded
                          ? feed.isShare && !visibleComments(feed).length
                            ? '暂无评论'
                            : '收起评论'
                          : '继续加载评论'
                        : `查看全部评论${feed.cmtCount ? `（${feed.cmtCount}）` : ''}`
                  }}
                </button>
                <button
                  v-if="
                    commentsByTid[commentKey(feed)]?.open &&
                    !commentsByTid[commentKey(feed)]?.expanded
                  "
                  type="button"
                  class="fc-cmt-more"
                  @click="collapseComments(feed)"
                >
                  收起评论
                </button>
                <div
                  v-if="commentsByTid[commentKey(feed)]?.error"
                  class="fc-cmt-error"
                  role="alert"
                >
                  {{ commentsByTid[commentKey(feed)].error }}
                </div>
                <div
                  v-else-if="feed.commentsComplete === false && feed.commentsFetchable === false"
                  class="fc-cmt-error"
                  role="status"
                >
                  还有评论或回复暂时无法显示
                </div>
              </div>
            </article>
          </div>

          <div v-if="loadingMore" class="fm-loading">
            <el-icon class="is-loading"><Loading /></el-icon>
            加载更多…
          </div>
          <ContentPartialNotice
            v-else-if="loadFailureState && filteredFeeds.length > 0"
            :state="loadFailureState"
            :title="`${activeSourceTitle}只显示了已经读取的内容`"
            @retry="loadPage()"
          />
          <ContentPartialNotice
            v-else-if="activeKey === 'aboutMe' && interactionPartialState"
            :state="interactionPartialState"
            title="部分来源暂未读全"
            @retry="retryInteractionHistory"
          />
          <div v-else-if="!hasMore" class="fm-end">
            {{ activeKey === 'aboutMe' ? '已加载当前可读取的互动' : '已加载全部内容' }}
          </div>
        </template>
      </div>
    </el-scrollbar>

    <SpaceArchiveDialog
      v-model="archiveOptionsVisible"
      :active-key="activeKey === 'share' ? shareScope : activeKey"
      :active-label="activeSourceTitle"
      :loaded-count="feeds.length"
      :friend-mode="isFriendContext"
      @save="archiveSpaceContent"
    />

    <el-dialog
      :model-value="!!interactionOriginal"
      title="原动态"
      append-to-body
      align-center
      destroy-on-close
      width="min(600px, 90vw)"
      :close-on-press-escape="!previewVisible"
      @update:model-value="
        (open) => {
          if (!open) interactionOriginal = null
        }
      "
    >
      <div v-if="interactionOriginal" class="interaction-original-body">
        <div class="fc-author-meta">
          <QzoneDisplayName :name="interactionOriginal.interaction.original.name || '原动态'" />
          <span v-if="interactionOriginal.interaction.original.time">
            {{ formatTime(interactionOriginal.interaction.original.time) }}
          </span>
        </div>
        <div
          v-if="interactionOriginal.interaction.original.content"
          class="fc-content fc-content-rich"
        >
          <RichText
            :text="interactionOriginal.interaction.original.content"
            :interactive-mentions="false"
          />
        </div>
        <div v-if="interactionOriginal.media.length" class="interaction-original-media">
          <button
            v-for="(media, index) in interactionOriginal.media"
            :key="index"
            type="button"
            class="fc-media-item"
            :aria-label="`预览原动态的第 ${index + 1} 个媒体`"
            :disabled="privacyStore.privacyMode"
            @click="openPreview(interactionOriginal, index)"
          >
            <img
              v-if="!privacyStore.privacyMode && getMediaThumb(interactionOriginal, media, index)"
              :src="getMediaThumb(interactionOriginal, media, index)"
              alt=""
              loading="lazy"
              referrerpolicy="no-referrer"
            />
            <component :is="privacyStore.privacyMode ? Hide : VideoPlay" v-else />
          </button>
        </div>
        <p
          v-if="
            !interactionOriginal.interaction.original.content && !interactionOriginal.media.length
          "
        >
          QQ 空间只返回了原动态入口。
        </p>
      </div>
      <template #footer>
        <AppActionButton
          v-if="interactionOriginal?.interaction.original.url"
          ui-size="compact"
          @click="openExternalLink(interactionOriginal.interaction.original.url)"
        >
          <ExternalLink :size="14" />在 QQ 空间查看
        </AppActionButton>
      </template>
    </el-dialog>

    <MediaPreview
      :visible="previewVisible"
      :items="previewItems"
      :initial-index="previewIndex"
      :download-item="downloadPreviewItem"
      @update:visible="previewVisible = $event"
    />
  </div>
</template>

<script setup>
import QzoneDisplayName from '@renderer/components/QzoneDisplayName/index.vue'
import { resolveVideoDownloadSource } from '@shared/video-download-source.mjs'
import { ref, reactive, computed, inject, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { parseSharePage, shareTypes } from '@renderer/utils/spaceShares'
import { Loading, Hide, Picture, VideoPlay } from '@element-plus/icons-vue'
import LoadingState from '@renderer/components/LoadingState/index.vue'
import EmptyState from '@renderer/components/EmptyState/index.vue'
import MediaPreview from '@renderer/components/MediaPreview/index.vue'
import { buildMediaDetailRows } from '@renderer/utils/mediaDetails'
import { resolveVideoCoverSource } from '@renderer/utils/video-playback.mjs'
import HoverVideoPreview from '@renderer/components/HoverVideoPreview/index.vue'
import AppActionButton from '@renderer/components/AppActionButton/index.vue'
import AppRefreshButton from '@renderer/components/AppRefreshButton/index.vue'
import ModuleHeader from '@renderer/components/ModuleHeader/index.vue'
import ContentPartialNotice from '@renderer/components/ContentPartialNotice/index.vue'
import {
  MessageCircle,
  Repeat2,
  ThumbsUp,
  Download,
  Eye,
  Smartphone,
  ChevronDown,
  ChevronRight,
  Users,
  Star,
  AtSign,
  History,
  Clock3,
  Bookmark,
  Share2,
  Home,
  MessagesSquare,
  Newspaper,
  ExternalLink,
  Play,
  ClipboardCopy,
  MoreHorizontal,
  Pin,
  PinOff,
  Trash2,
  FileDown
} from '@lucide/vue'
import FeedComment from '@renderer/components/FeedComment/index.vue'
import RichText from '@renderer/components/RichText/index.vue'
import { useUserStore } from '@renderer/store/user.store'
import { usePrivacyStore } from '@renderer/store/privacy.store'
import {
  createPaginationGuard,
  isNearScrollEnd,
  retryPageRequest,
  shouldContinuePagination
} from '@renderer/utils/paginationGuard'
import { buildFeedExportText, countFeedComments } from '@renderer/utils/feedExport'
import {
  FAVORITE_FILTERS,
  favoriteFilterFor,
  normalizeFavoriteTypeCounts
} from '@renderer/utils/favoriteFilters'
import { normalizeBlogRecord, safeWebUrl } from '@renderer/utils/blogRecords'
import SpaceArchiveDialog from './space-archive-dialog.vue'
import { normalizeArchiveContent, excludedArchiveContent } from '@shared/archive-content.mjs'
import {
  collectArchiveSection,
  archiveSectionPayload,
  archiveSourceOptions,
  archiveReadLimit,
  archivePageResult
} from '@renderer/utils/spaceArchive'
import {
  parseArchiveDocument,
  normalizeArchiveBlogComments,
  messageArchiveMarkup,
  archiveProfileFields
} from '@renderer/utils/archiveDocuments'
import { messageReplyTarget, mergeMessageBoardPages } from '@renderer/utils/messageBoardRecords'
import { normalizeShuoshuoComments as normalizeShuoshuoCommentItems } from '@renderer/utils/feedShuoshuoComments'
import {
  areCommentRepliesComplete,
  canExpandFeedComments,
  collectAllComments,
  collectAllLikers,
  countCommentTree,
  hasLikerDisplayName,
  interactionFailureHint,
  mergeCommentRoots,
  mergeLikers
} from '@renderer/utils/feedInteractions'
import {
  normalizeQzoneUin,
  resolveQzoneHostUin,
  resolveSelfQzoneUin
} from '@renderer/utils/qzone-identity'
import {
  batchSummaryText,
  batchTaskIds,
  finishDownloadBatch,
  openDownloadBatchOptions
} from '@renderer/utils/downloadBatch'
import { CONTENT_LOAD_STATUS, classifyContentLoadFailure } from '@shared/content-load-state'
import { feedMutationErrorText, feedMutationResult } from '@renderer/utils/feed-mutations.mjs'
import { loadLastYearFeedRange } from '@shared/last-year-feed-state'
import {
  collectHomeArchive,
  collectArchiveInteractions,
  collectShuoshuoArchive,
  mergeArchiveFeeds,
  expandArchiveLongText,
  feedArchivePayload
} from '@renderer/utils/feedArchive'
import { inertFragment } from '@renderer/utils/inertFragment'
import { qzoneText } from '@shared/qzone-text.mjs'
import SpaceHistory from './space-history.vue'
import { visitorMetrics } from '@shared/visitor-records.mjs'
import { useArchiveStore } from '@renderer/store/archive.store'
import {
  interactionKindFromText,
  interactionPostReference,
  interactionTypes,
  mergeInteractionFeeds
} from '@shared/interaction-history.mjs'
import {
  initialInteractionPager,
  loadInteractionPage,
  retryInteractionSources
} from '@renderer/utils/interactionHistory'

const userStore = useUserStore()
const privacyStore = usePrivacyStore()
const archiveStore = useArchiveStore()
const archiving = computed(() => archiveStore.busy)
const archiveOptionsVisible = ref(false)
const supportsFeedArchive = typeof window.QzoneAPI?.download?.startFeedArchive === 'function'
const emit = defineEmits(['enter-friend'])
const activeThemeId = inject('activeThemeId', null)
const leftRef = inject('leftRef', ref(null))
const hostUinOverride = inject('hostUinOverride', null)
const isFriendContext = computed(() => !!hostUinOverride?.value)
const selfUin = computed(() => resolveSelfQzoneUin(userStore))
const activeHostUin = computed(() => resolveQzoneHostUin(hostUinOverride?.value, userStore))

const PAGE_SIZE = 10
const LAST_YEAR_MIN = 2010
const MESSAGE_REPLY_PREVIEW_COUNT = 4
const shareScope = ref('share')
const shareType = ref(0)
const shareViews = [
  { key: 'share', label: '我的分享' },
  { key: 'friendShares', label: '好友分享' }
]
const blogCategory = ref('')
const blogMonth = ref('')
const boardIntro = ref('')
const interactionFilters = { all: '全部', ...interactionTypes }
const interactionIcons = {
  like: ThumbsUp,
  comment: MessageCircle,
  reply: MessagesSquare,
  mention: AtSign
}
const interactionFilter = ref('all')
const interactionOriginal = ref(null)
const interactionPartialState = ref(null)
const canViewInteractionOriginal = (feed) =>
  Boolean(
    feed.interaction?.original?.url || feed.interaction?.original?.content || feed.media.length
  )
const readBoardIntro = (info) => {
  const raw =
    typeof info === 'string'
      ? info
      : info?.authorInfo || info?.content || info?.msg || info?.message || info?.info
  if (typeof raw !== 'string') return ''
  return qzoneText(inertFragment(raw.replace(/<br\s*\/?>/gi, '\n')).textContent).trim()
}
const changeShare = async (key, type) => {
  if (shareScope.value === key && shareType.value === type) return
  shareScope.value = key
  shareType.value = type
  await handleRefresh()
}
const favoriteType = ref(FAVORITE_FILTERS[0].type)
const activeFavoriteFilter = computed(() => favoriteFilterFor(favoriteType.value))
const favoriteTypeCount = (type) => {
  const value = favoriteTypeCounts[Number(type)]
  return Number.isFinite(Number(value)) ? Number(value) : null
}
const formatFilterCount = (value) => (Number(value) > 999 ? '999+' : String(Number(value) || 0))

// ============= 数据源配置 =============
//   key:     内部标识
//   label:   tab 文字 & 标题
//   icon:    lucide 图标
//   countKey: 对应 cgi_get_feeds_count 的字段（用于角标）
//   loader:  调用哪个 API，传入 (pager, reset) 返回 { code, hasMore, pager, feeds, emptyHint }
const createSources = ({
  hostUin,
  friendMode,
  favorite,
  background = false,
  beforeRequest = () => {},
  onRead = () => {}
}) => {
  const auth = friendMode ? { skipAuthCheck: true } : undefined
  const read = (method, payload, meta = auth) => {
    beforeRequest()
    onRead(method, payload)
    return window.QzoneAPI[method](payload, background ? { ...meta, background: true } : meta)
  }
  return [
    {
      key: 'home',
      label: friendMode ? '好友主页' : '我的主页',
      icon: Home,
      countKey: 'myFeeds_new_cnt',
      emptyTitle: friendMode ? '暂时看不到好友主页动态' : '我的主页还没有动态',
      emptyDesc: friendMode
        ? '当前账号没有读取到可见动态；可能近期没有内容，也可能受 QQ 空间可见范围限制'
        : '发表说说后会在这里展示',
      kind: 'html',
      initialPager: () => ({ start: 0, count: PAGE_SIZE }),
      load: (p) =>
        read(
          'getHomeFeeds',
          {
            hostUin: hostUin,
            start: p.start,
            count: PAGE_SIZE
          },
          friendMode ? { skipAuthCheck: true } : undefined
        )
    },
    {
      key: 'friend',
      label: '好友动态',
      icon: Users,
      countKey: 'friendFeeds_new_cnt',
      emptyTitle: '当前没有读取到好友动态',
      emptyDesc: '可能近期没有新内容，也可能部分动态不在当前账号的可见范围',
      initialPager: () => ({ pagenum: 1, begintime: 0, externparam: 'undefined', dayspac: 0 }),
      load: (p) =>
        read('getFriendFeeds', {
          scope: 0,
          pagenum: p.pagenum,
          begintime: p.begintime,
          externparam: p.externparam,
          dayspac: p.dayspac,
          count: PAGE_SIZE
        })
    },
    {
      key: 'special',
      label: '特别关心',
      icon: Star,
      countKey: 'specialCareFeeds_new_cnt',
      emptyTitle: '当前没有读取到特别关心动态',
      emptyDesc: '可能尚未设置特别关心、近期没有新内容，或相关动态当前不可见',
      initialPager: () => ({ pagenum: 1, begintime: 0, externparam: 'undefined', dayspac: 0 }),
      load: (p) =>
        read('getFriendFeeds', {
          scope: 7,
          pagenum: p.pagenum,
          begintime: p.begintime,
          externparam: p.externparam,
          dayspac: p.dayspac,
          count: PAGE_SIZE
        })
    },
    {
      key: 'aboutMe',
      label: '与我相关',
      icon: AtSign,
      countKey: 'aboutHostFeeds_new_cnt',
      emptyTitle: '暂无可见的互动记录',
      emptyDesc: '这里显示 QQ 空间网页端和移动端当前可读取的记录',
      kind: 'interaction',
      initialPager: initialInteractionPager,
      load: (p, isCurrent) =>
        loadInteractionPage(p, {
          read,
          normalizeWeb: normalizeWebInteraction,
          pageSize: PAGE_SIZE,
          isCurrent
        })
    },
    {
      key: 'lastYear',
      label: '那年今日',
      icon: History,
      countKey: null,
      emptyTitle: '那年今日还没有内容',
      emptyDesc: '没有读取到可见的往年今日内容；可能当日没有动态，或内容已不在当前可见范围',
      initialPager: () => ({
        done: false,
        year: new Date().getFullYear() - 1,
        count: PAGE_SIZE,
        mode: 1
      }),
      load: (p) => {
        const firstYear = p.year || new Date().getFullYear() - 1
        const mode = p.mode || 1
        const count = p.count || PAGE_SIZE
        return loadLastYearFeedRange({
          fetchYear: (params, meta) => read('getLastYearFeeds', params, meta),
          firstYear,
          minYear: LAST_YEAR_MIN,
          count,
          mode
        })
      }
    },
    {
      key: 'scheduled',
      label: '定时说说',
      icon: Clock3,
      countKey: null,
      emptyTitle: '没有待发布的定时说说',
      emptyDesc: '定时说说会在这里按计划发布时间展示',
      kind: 'shuoshuo',
      initialPager: () => ({ pos: 0, num: PAGE_SIZE, total: 0 }),
      load: (p) =>
        read('getScheduledShuoshuo', {
          pos: p.pos ?? 0,
          num: p.num ?? PAGE_SIZE
        })
    },
    {
      key: 'fav',
      label: '我的收藏',
      icon: Bookmark,
      countKey: null,
      emptyTitle: '收藏夹还是空的',
      emptyDesc: '在 QQ 空间网页端把好玩的说说 / 日志 / 分享加入收藏，会出现在这里',
      // 这里是收藏分类筛选参数，不是 fav_list 条目自身的 type。
      initialPager: () => ({ start: 0, type: favorite }),
      load: (p) =>
        read(
          'getFavList',
          {
            type: p.type ?? 0,
            start: p.start ?? 0,
            num: PAGE_SIZE
          },
          { skipAuthCheck: true }
        )
    },
    {
      key: 'share',
      label: '分享',
      icon: Share2,
      countKey: null,
      emptyTitle: '还没有分享',
      emptyDesc: '你在 QQ 空间分享的网页、日志和其他内容会显示在这里',
      initialPager: () => ({
        page: 1,
        friends: !background && shareScope.value === 'friendShares',
        type: background ? 0 : shareType.value
      }),
      load: async ({ page = 1, friends = false, type = 0 }) => {
        const result = parseSharePage(
          await read('getShareList', { page, friends, type }),
          page,
          hostUin,
          avatarUrl,
          friends,
          type
        )
        if (result.pager) Object.assign(result.pager, { friends, type })
        return result
      }
    },
    {
      key: 'blog',
      label: friendMode ? '好友日志' : '我的日志',
      icon: Newspaper,
      countKey: null,
      emptyTitle: friendMode ? '暂时看不到好友日志' : '还没有日志',
      emptyDesc: friendMode
        ? '当前账号没有读取到可见日志；可能尚未发布，也可能受 QQ 空间可见范围限制'
        : '在 QQ 空间发布的日志会在这里展示摘要',
      kind: 'blog',
      initialPager: () => ({ pos: 0, num: 15, total: 0 }),
      load: (p) =>
        read(
          'getBlogList',
          {
            hostUin: hostUin,
            pos: p.pos ?? 0,
            num: p.num ?? 15
          },
          friendMode ? { skipAuthCheck: true } : undefined
        )
    },
    {
      key: 'messageBoard',
      label: '留言板',
      icon: MessagesSquare,
      countKey: null,
      emptyTitle: friendMode ? '暂时看不到好友留言' : '留言板还没有内容',
      emptyDesc: friendMode
        ? '当前账号没有读取到可见留言；可能尚无留言，也可能受留言可见范围限制'
        : '公开或仅彼此可见的留言会在这里按楼层展示',
      kind: 'messageBoard',
      initialPager: () => ({ start: 0, num: PAGE_SIZE, total: 0 }),
      load: (p) =>
        read(
          'getMessageBoard',
          {
            hostUin: hostUin,
            start: p.start ?? 0,
            num: p.num ?? PAGE_SIZE
          },
          friendMode ? { skipAuthCheck: true } : undefined
        )
    }
  ].filter((source) => {
    if (!friendMode) return true
    return source.key === 'home' || source.key === 'blog' || source.key === 'messageBoard'
  })
}
const sources = computed(() =>
  createSources({
    hostUin: activeHostUin.value,
    friendMode: isFriendContext.value,
    favorite: favoriteType.value
  })
)
const activeKey = ref('home')
const sourcesRef = ref(null)
const sourceScrollState = reactive({
  overflowing: false,
  canScrollLeft: false,
  canScrollRight: false
})
let sourceResizeObserver = null
const activeSource = computed(
  () => sources.value.find((s) => s.key === activeKey.value) || sources.value[0]
)
const activeSourceTitle = computed(() =>
  activeKey.value === 'share'
    ? shareScope.value === 'friendShares'
      ? '好友分享'
      : '我的分享'
    : activeKey.value === 'fav' && favoriteType.value !== 0
      ? `${activeFavoriteFilter.value.label}收藏`
      : activeSource.value.label
)
const emptyStateTitle = computed(() =>
  loadFailureState.value
    ? loadFailureState.value.title
    : activeKey.value === 'aboutMe' && interactionFilter.value !== 'all'
      ? `暂未找到${interactionTypes[interactionFilter.value]}记录`
      : activeKey.value === 'share'
        ? '暂无可见的分享'
        : activeKey.value === 'blog' && (blogMonth.value || blogCategory.value)
          ? '当前筛选没有匹配的日志'
          : activeKey.value === 'fav' && favoriteType.value !== 0
            ? `还没有${activeFavoriteFilter.value.label}收藏`
            : activeSource.value.emptyTitle
)
const emptyDescriptionOverride = ref('')
const emptyStateDesc = computed(() =>
  loadFailureState.value
    ? loadFailureState.value.description
    : activeKey.value === 'aboutMe' && interactionFilter.value !== 'all'
      ? '可以切回「全部」查看其他互动。'
      : activeKey.value === 'share'
        ? '可以切换分享范围或类型'
        : activeKey.value === 'blog' && (blogMonth.value || blogCategory.value)
          ? '请更换分类或月份'
          : emptyDescriptionOverride.value
            ? emptyDescriptionOverride.value
            : activeKey.value === 'fav' && favoriteType.value !== 0
              ? '可以切换其他分类，或回到「全部」查看收藏'
              : activeSource.value.emptyDesc
)

const feeds = ref([])
const messageBoardRawRecords = ref([])
const messageBoardTotal = ref(0)
const messageAudit = reactive({ count: 0, enabled: false })
const favoriteTotal = ref(0)
const favoriteTypeCounts = reactive({})
const blogTotal = ref(0)
const pager = ref(activeSource.value.initialPager())
const feedsCounts = reactive({}) // { friendFeeds_new_cnt, specialCareFeeds_new_cnt, ... }
const badgeCount = (key) => {
  const src = sources.value.find((s) => s.key === key)
  if (!src?.countKey) return 0
  return Number(feedsCounts[src.countKey] || 0)
}
const loading = ref(false)
const loadingMore = ref(false)
const hasMore = ref(true)
const loadFailureState = ref(null)
const failureStateIsError = computed(
  () => loadFailureState.value?.status === CONTENT_LOAD_STATUS.ERROR
)
const loadRetryAfter = ref(0)
const scrollbarRef = ref(null)
const requestSeq = ref(0)
const notifiedLoadErrors = new Set()
const pageGuard = createPaginationGuard({ cooldownMs: 3000, maxFailures: 3 })

const previewVisible = ref(false)
const previewItems = ref([])
const previewIndex = ref(0)

const brokenThumbs = reactive(new Set())
const thumbRetryIndexes = reactive({})
const downloadingAll = ref(false)
const downloadingFeedIds = ref(new Set())
const copyingFeedIds = ref(new Set())
const mutatingFeedIds = ref(new Set())
const feedMutationKey = (feed) => String(feed?.feedKey || feed?.tid || '')
const isFeedMutating = (feed) => mutatingFeedIds.value.has(feedMutationKey(feed))
const setFeedMutating = (feed, value) => {
  const key = feedMutationKey(feed)
  const next = new Set(mutatingFeedIds.value)
  if (value) next.add(key)
  else next.delete(key)
  mutatingFeedIds.value = next
}
const canManageFeed = (feed) =>
  !isFriendContext.value &&
  activeSource.value?.kind === 'html' &&
  normalizeQzoneUin(feed?.uin) === selfUin.value &&
  !!feedMutationKey(feed)

const toggleFeedTop = async (feed) => {
  if (!canManageFeed(feed) || isFeedMutating(feed)) return
  const removing = !!feed.isTop
  try {
    await ElMessageBox.confirm(
      removing
        ? '取消后，这条动态将恢复到原来的时间顺序。确定取消置顶吗？'
        : '置顶后，这条动态会优先显示在你的 QQ 空间主页。确定置顶吗？',
      removing ? '取消置顶' : '置顶动态',
      {
        confirmButtonText: removing ? '确定取消' : '确定置顶',
        cancelButtonText: '返回',
        type: 'warning',
        distinguishCancelAndClose: true
      }
    )
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') console.error('[FeedsModule] 置顶确认失败', error)
    return
  }

  setFeedMutating(feed, true)
  try {
    const response = await window.QzoneAPI.setFeedTop({
      hostUin: selfUin.value,
      key: feed.topDataId || feed.feedKey,
      action: removing ? 'cancel' : 'set',
      needChange: ![0, 1].includes(Number(feed.appid)) ? 1 : 0
    })
    const result = feedMutationResult(response)
    if (!result.success) throw new Error(feedMutationErrorText('置顶', result))

    if (!removing) feeds.value.forEach((item) => (item.isTop = false))
    feed.isTop = !removing
    if (!removing) {
      feeds.value = [feed, ...feeds.value.filter((item) => item !== feed)]
      scrollbarRef.value?.setScrollTop?.(0)
    }
    ElMessage.success(removing ? '已取消置顶' : '置顶成功')
  } catch (error) {
    console.error('[FeedsModule] 动态置顶操作失败', error)
    ElMessage.error(error?.message || feedMutationErrorText('置顶'))
  } finally {
    setFeedMutating(feed, false)
  }
}

const deleteOwnFeed = async (feed) => {
  if (!canManageFeed(feed) || isFeedMutating(feed)) return
  const feedAppid = Number(feed.appid)
  const confirmText = [2, 202, 311].includes(feedAppid)
    ? '删除后，原文及其评论也会一并删除，且无法恢复。确定删除吗？'
    : feedAppid === 4
      ? '这只会删除主页里的动态记录，相册中的原照片不会被删除。确定删除吗？'
      : '删除后，这条主页动态将无法恢复。确定删除吗？'
  try {
    await ElMessageBox.confirm(confirmText, '删除动态', {
      confirmButtonText: '确定删除',
      cancelButtonText: '返回',
      type: 'warning',
      distinguishCancelAndClose: true
    })
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') console.error('[FeedsModule] 删除确认失败', error)
    return
  }

  setFeedMutating(feed, true)
  try {
    const response = await window.QzoneAPI.deleteFeed({
      hostUin: selfUin.value,
      skey: feed.feedKey,
      time: feed.abstime,
      typeid: feed.typeid || 0,
      flag: feed.flag || 0,
      appid: feed.appid || 4,
      topicId: feed.topicId || '',
      scope: feed.scope || 0,
      platformId: feed.platformId || ''
    })
    const result = feedMutationResult(response, { allowAlreadyDeleted: true })
    if (!result.success) throw new Error(feedMutationErrorText('删除', result))

    feeds.value = feeds.value.filter((item) => item !== feed)
    delete commentsByTid[commentKey(feed)]
    delete likersByKey[likeKey(feed)]
    pushStats()
    ElMessage.success('动态已删除')
  } catch (error) {
    console.error('[FeedsModule] 删除动态失败', error)
    ElMessage.error(error?.message || feedMutationErrorText('删除'))
  } finally {
    setFeedMutating(feed, false)
  }
}

const handleFeedCommand = (command, feed) => {
  if (command === 'toggle-top') return toggleFeedTop(feed)
  if (command === 'delete') return deleteOwnFeed(feed)
}
const likesExpandedByTid = reactive({})
const likesShownByTid = reactive({})
const likersByKey = reactive({})
const pendingLikers = new Map()
const pendingLikerPrimers = new Map()
let likerRequestQueue = Promise.resolve()
const likeKey = (feed) => `${activeKey.value}:${feed.uin}:${feed.tid}`
const likeState = (feed) => likersByKey[likeKey(feed)]
const likerLabel = (liker) => liker.name || `QQ ${liker.uin}`
const allLikers = (feed) => likeState(feed)?.likers || feed.likers || []
const likeTotal = (feed) => likeState(feed)?.total ?? feed.likeCount ?? 0
const likePreview = (feed) => allLikers(feed).filter(hasLikerDisplayName).slice(0, 8)
const hasUnresolvedLikerNames = (feed) =>
  allLikers(feed)
    .slice(0, 8)
    .some((liker) => !hasLikerDisplayName(liker))
const needsLikerDetails = (feed) =>
  feed?.likerFetchable !== false && likeTotal(feed) > 0 && allLikers(feed).length < likeTotal(feed)
const enqueueLikerRequest = (requestPage) => {
  const task = likerRequestQueue.catch(() => {}).then(requestPage)
  likerRequestQueue = task
    .catch(() => {})
    .then(() => new Promise((resolve) => setTimeout(resolve, 350)))
  return task
}
const ensureLikerSlot = (feed) => {
  const key = likeKey(feed)
  if (!likersByKey[key]) {
    likersByKey[key] = reactive({
      loading: false,
      priming: false,
      complete: false,
      error: '',
      total: feed.likeCount,
      likers: mergeLikers([], feed.likers)
    })
  }
  return likersByKey[key]
}
const fetchLikerPage = (feed, beginUin = '0', { beforeRequest = () => {}, auth } = {}) => {
  const authOption =
    auth || (normalizeQzoneUin(feed.uin) !== selfUin.value ? { skipAuthCheck: true } : undefined)
  return enqueueLikerRequest(() =>
    retryPageRequest(
      async () => {
        await beforeRequest()
        const result = await window.QzoneAPI.getFeedLikers(
          {
            hostUin: feed.uin,
            tid: feed.tid,
            appid: feed.appid,
            unikey: feed.likeUnikey,
            beginUin,
            count: 60
          },
          authOption
        )
        if (Number(result?.code) !== 0) {
          const error = new Error(result?.message || '点赞者加载失败')
          error.code = result?.code
          throw error
        }
        return result
      },
      { attempts: 2, delayMs: 400 }
    )
  )
}
// 首屏 HTML 偶尔只带 QQ 号。卡片进入视口后用官方名单首屏补齐昵称，
// 但不在后台一次拉完几百位点赞者，完整名单仍在用户展开时继续加载。
const primeLikerNames = async (feed) => {
  if (feed?.likerFetchable === false || !hasUnresolvedLikerNames(feed)) return true
  const key = likeKey(feed)
  const slot = ensureLikerSlot(feed)
  if (pendingLikers.has(key)) return pendingLikers.get(key)
  if (pendingLikerPrimers.has(key)) return pendingLikerPrimers.get(key)
  const loadSeq = requestSeq.value
  slot.priming = true
  const load = (async () => {
    try {
      const response = await fetchLikerPage(feed, '0')
      if (loadSeq !== requestSeq.value) return false
      slot.likers = mergeLikers(slot.likers, response?.likers || [])
      slot.total = Math.max(slot.total || 0, Number(response?.total) || 0, slot.likers.length)
      feed.likers = slot.likers
      const hasMore = response?.hasMore
      const reachedEnd = hasMore === false || hasMore === 0 || hasMore === '0'
      if (reachedEnd && slot.total > 0 && slot.likers.length >= slot.total) {
        slot.complete = true
        feed.likeListComplete = true
      }
      return !hasUnresolvedLikerNames(feed)
    } catch {
      // 背景补昵称失败时保留当前名单；展开名单仍会显示可理解的错误和重试入口。
      return false
    } finally {
      if (loadSeq === requestSeq.value) slot.priming = false
    }
  })()
  pendingLikerPrimers.set(key, load)
  load.finally(() => {
    if (pendingLikerPrimers.get(key) === load) pendingLikerPrimers.delete(key)
  })
  return load
}
const ensureLikers = async (feed, retry = false) => {
  if (!feed?.likeCount && !feed?.likers?.length) return true
  if (feed?.likerFetchable === false) return feed?.likeListComplete !== false
  const key = likeKey(feed)
  const slot = ensureLikerSlot(feed)
  if (slot.complete) return true
  if (pendingLikers.has(key)) return pendingLikers.get(key)
  if (slot.error && !retry) return false
  if (pendingLikerPrimers.has(key)) await pendingLikerPrimers.get(key)
  slot.loading = true
  slot.error = ''
  const loadSeq = requestSeq.value
  const load = (async () => {
    try {
      const result = await collectAllLikers({
        initial: slot.likers,
        expected: slot.total,
        requestPage: (beginUin) => fetchLikerPage(feed, beginUin),
        onPage: (likers, total) => {
          if (loadSeq !== requestSeq.value) return
          slot.likers = likers
          slot.total = total
        }
      })
      if (loadSeq !== requestSeq.value) return false
      slot.likers = result.likers
      slot.total = result.total
      slot.complete = result.complete
      if (result.complete) {
        feed.likers = result.likers
        feed.likeCount = result.total
      } else {
        slot.error = result.likers.length
          ? '还有点赞者暂时无法显示'
          : '点赞人数可见，名单暂不可查看'
      }
      return result.complete
    } catch (error) {
      if (loadSeq === requestSeq.value) {
        slot.error = interactionFailureHint('点赞者', error, {
          friendMode: isFriendContext.value
        })
      }
      return false
    } finally {
      if (loadSeq === requestSeq.value) slot.loading = false
    }
  })()
  pendingLikers.set(key, load)
  load.finally(() => {
    if (pendingLikers.get(key) === load) pendingLikers.delete(key)
  })
  return load
}
const toggleLikers = async (feed) => {
  likesExpandedByTid[feed.tid] = !likesExpandedByTid[feed.tid]
  if (!likesShownByTid[feed.tid]) likesShownByTid[feed.tid] = 40
  if (likesExpandedByTid[feed.tid] && needsLikerDetails(feed)) await ensureLikers(feed, true)
}
const visibleLikers = (feed) => allLikers(feed).slice(0, likesShownByTid[feed.tid] || 40)
const showMoreLikers = (tid) => {
  likesShownByTid[tid] = (likesShownByTid[tid] || 40) + 40
}
const vAutoLikers = {
  mounted(el, binding) {
    const feed = binding.value
    const shouldPrimeNames = hasUnresolvedLikerNames(feed)
    const shouldLoadSmallList = Number(feed?.likeCount) <= 8 && needsLikerDetails(feed)
    if (feed?.likerFetchable === false || (!shouldPrimeNames && !shouldLoadSmallList)) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return
        observer.disconnect()
        const primed = shouldPrimeNames ? primeLikerNames(feed) : Promise.resolve(true)
        if (shouldLoadSmallList) primed.finally(() => ensureLikers(feed))
      },
      { rootMargin: '160px' }
    )
    el.__autoLikerObserver = observer
    observer.observe(el)
  },
  unmounted(el) {
    el.__autoLikerObserver?.disconnect()
  }
}
// 评论按动态缓存，收起时保留已加载结果；expanded 表示已拉到统计数或接口末尾。
const commentsByTid = reactive({})
const pendingComments = new Map()
const commentKey = (feed) => `${activeKey.value}:${feed.uin}:${feed.tid}`
const messageRepliesExpanded = reactive({})

// ============= 访客 =============

const avatarUrl = (uin) => (uin ? `https://qlogo4.store.qq.com/qzone/${uin}/${uin}/100` : '')

const visitor = reactive({
  loaded: false,
  loading: false,
  error: '',
  recent: [],
  blockedCount: null,
  albumBlocked: null,
  totalViews: null,
  todayViews: null,
  trend: [],
  incoming: [],
  outgoing: [],
  incomingPage: 0,
  outgoingPage: 0,
  incomingTotalPages: 1,
  outgoingTotalPages: 1,
  incomingTotal: null,
  outgoingTotal: null,
  incomingLoaded: false,
  outgoingLoaded: false,
  incomingError: '',
  outgoingError: '',
  listLoading: false,
  listError: ''
})

const visitorItemKey = (item) =>
  String(item?.key || item?.uin || item?.id || `${item?.name || ''}-${item?.time || ''}`)
const isTruthyFlag = (value) => value === true || value === 1 || value === '1'
const normalizeVisitorItem = (item = {}) => {
  if (item.anonymous) return item
  const uin = String(item.uin || item.visitoruin || item.visitor_uin || item.id || '')
  const suppliedAvatar = toHttps(
    item.img || item.imgurl || item.avatar || item.avatar_url || item.face || item.face_url || ''
  )
  return {
    uin,
    name: item.name || item.nick || item.nickname || '',
    // 完整访客接口通常只返回 QQ 号；src/platform_src 是来源编号，并非头像地址。
    key: item.key || uin + '-' + (item.time || 0),
    img: suppliedAvatar || avatarUrl(uin),
    time: Number(item.time || item.visittime || item.visitTime || item.visit_time) || 0,
    count: Number(item.count || item.visitcount || item.visitCount || item.visit_count) || 0,
    haveNewFeeds: isTruthyFlag(item.haveNewFeeds ?? item.have_new_feeds),
    isFriend: isTruthyFlag(item.isFriend ?? item.is_friend)
  }
}
const mergeVisitorItems = (current, next) => {
  const seen = new Set(current.map(visitorItemKey))
  return [
    ...current,
    ...next.filter((item) => {
      const key = visitorItemKey(item)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
  ]
}

const fetchVisitorDirection = async (direction, { reset = false } = {}) => {
  const incoming = direction !== 'outgoing'
  const listKey = incoming ? 'incoming' : 'outgoing'
  const pageKey = incoming ? 'incomingPage' : 'outgoingPage'
  const totalPagesKey = incoming ? 'incomingTotalPages' : 'outgoingTotalPages'
  const totalKey = incoming ? 'incomingTotal' : 'outgoingTotal'
  const loadedKey = incoming ? 'incomingLoaded' : 'outgoingLoaded'
  const errorKey = incoming ? 'incomingError' : 'outgoingError'
  const currentPage = reset ? 0 : Number(visitor[pageKey] || 0)
  if (!reset && currentPage >= Number(visitor[totalPagesKey] || 1)) return false
  const nextPage = currentPage + 1
  const res = await window.QzoneAPI.getVisitorMore({
    mask: incoming ? 7 : 5,
    page: nextPage
  })
  if (!res || res.code !== 0) {
    const error = new Error(res?.message || '完整访客记录加载失败')
    error.code = res?.code
    throw error
  }
  const normalized = (Array.isArray(res.items) ? res.items : []).map(normalizeVisitorItem)
  for (const entry of normalized) if (entry.anonymous) entry.key += '-' + nextPage
  visitor[listKey] = reset
    ? mergeVisitorItems([], normalized)
    : mergeVisitorItems(visitor[listKey], normalized)
  visitor[pageKey] = Math.max(nextPage, Number(res.page) || nextPage)
  visitor[totalPagesKey] = Math.max(visitor[pageKey], Number(res.totalPages) || 1)
  const reportedTotal = Math.max(0, Number(res.total) || 0)
  visitor[totalKey] =
    visitor[listKey].length || reportedTotal === 0
      ? Math.max(reportedTotal, visitor[listKey].length)
      : null
  visitor[loadedKey] = true
  visitor[errorKey] = ''
  if (incoming && res.blockedCount != null) visitor.blockedCount = res.blockedCount
  return normalized.length > 0
}

const loadMoreVisitors = async (direction, { reset = false } = {}) => {
  if (visitor.listLoading || visitor.loading) return
  visitor.listLoading = true
  visitor.listError = ''
  const errorKey = direction === 'outgoing' ? 'outgoingError' : 'incomingError'
  visitor[errorKey] = ''
  pushVisitorStats()
  try {
    await fetchVisitorDirection(direction, { reset })
  } catch (error) {
    visitor[errorKey] = classifyContentLoadFailure(error, {
      label: direction === 'outgoing' ? '我看过谁记录' : '谁看过我记录'
    }).description
    visitor.listError = visitor[errorKey]
  } finally {
    visitor.listLoading = false
    pushVisitorStats()
  }
}

const readSettledVisitorData = (result, label) => {
  if (result.status === 'rejected') return { data: null, failure: result.reason }
  const response = result.value
  if (Number(response?.code ?? 0) !== 0) return { data: null, failure: response }
  if (!response?.data || typeof response.data !== 'object' || Array.isArray(response.data)) {
    return {
      data: null,
      failure: new Error(`QQ 空间返回的${label}数据不完整`)
    }
  }
  return { data: response.data, failure: null }
}

const fetchVisitor = async () => {
  if (visitor.loading || visitor.listLoading) return
  visitor.loading = true
  visitor.error = ''
  visitor.listError = ''
  visitor.incomingError = ''
  visitor.outgoingError = ''
  visitor.blockedCount = null
  pushVisitorStats()
  try {
    const [allModsResult, incomingResult, outgoingResult] = await Promise.allSettled([
      window.QzoneAPI.getVisitorDetail({ mask: 1, mod: 1 }),
      fetchVisitorDirection('incoming', { reset: true }),
      fetchVisitorDirection('outgoing', { reset: true })
    ])
    const allModsState = readSettledVisitorData(allModsResult, '访客统计')
    const all = allModsState.data
    visitor.recent = (Array.isArray(all?.items) ? all.items : []).map(normalizeVisitorItem)
    visitor.trend = Array.isArray(all?.calvisitcount) ? all.calvisitcount.slice(-30) : []
    const metrics = visitorMetrics(all)
    visitor.totalViews = metrics.views
    visitor.todayViews = metrics.today
    visitor.blockedCount = metrics.spaceBlocked ?? visitor.blockedCount
    visitor.albumBlocked = metrics.albumBlocked
    visitor.loaded =
      !!all ||
      incomingResult.status === 'fulfilled' ||
      outgoingResult.status === 'fulfilled' ||
      visitor.loaded
    if (!all) {
      visitor.error = classifyContentLoadFailure(allModsState.failure, {
        label: '访客统计'
      }).description
    }
    if (incomingResult.status === 'rejected') {
      visitor.incomingError = classifyContentLoadFailure(incomingResult.reason, {
        label: '谁看过我记录'
      }).description
    }
    if (outgoingResult.status === 'rejected') {
      visitor.outgoingError = classifyContentLoadFailure(outgoingResult.reason, {
        label: '我看过谁记录'
      }).description
    }
    visitor.listError = visitor.incomingError || visitor.outgoingError
  } catch (error) {
    visitor.error = classifyContentLoadFailure(error, { label: '访客记录' }).description
  } finally {
    visitor.loading = false
    pushVisitorStats()
  }
}

// ============= appid 映射 =============
const APP_TYPE_MAP = {
  311: '说说',
  4: '相册',
  2: '日志',
  202: '分享',
  334: '转发',
  537: '视频',
  349: '游戏',
  35: '日志'
}

const AD_APP_IDS = new Set(['6600'])
const isJunk = (raw) => {
  if (!raw || !raw.html) return true
  if (AD_APP_IDS.has(String(raw.appid))) return true
  if (!raw.uin || raw.uin === '0' || raw.uin === 0) return true
  if (/class="[^"]*f-single-biz/.test(raw.html)) return true
  return false
}

// ============= normalize =============
const HTTP_RE = /^http:\/\//
const toHttps = (u) => {
  if (typeof u !== 'string') return ''
  const normalized = u
    .trim()
    .replace(/&amp;/g, '&')
    .replace(/\^\|\|\^/g, '_')
  if (/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//i.test(normalized)) return normalized
  return u
    .trim()
    .replace(/&amp;/g, '&')
    .replace(/\^\|\|\^/g, '_')
    .replace(/^\/\//, 'https://')
    .replace(HTTP_RE, 'https://')
}
const isImageUrl = (url) => {
  if (!url || typeof url !== 'string') return false
  if (url.startsWith('data:') || url.startsWith('/') || url.startsWith('javascript:')) return false
  if (!/^https?:\/\//i.test(url)) return false
  if (/h5\.qzone\.qq\.com\/page\/photo/i.test(url) || /[?&]init=photo\./i.test(url)) return false
  if (/user\.qzone\.qq\.com/i.test(url)) return false
  if (/qzone_v6\/img\/feed\/loading/.test(url)) return false
  if (/\/ac\/b\.gif(?:[?#]|$)/i.test(url)) return false
  if (/qzonestyle\.gtimg\.cn\/qzone\/em\//.test(url)) return false
  if (/qlogo\d?\.store\.qq\.com/.test(url)) return false
  return (
    /(?:qpic\.cn|photo\.store\.qq\.com|gtimg\.cn)/i.test(url) ||
    /\.(?:jpe?g|png|webp|gif)(?:[?#]|$)/i.test(url)
  )
}
const mediaKey = (url) =>
  String(url || '')
    .replace(/[?&](?:width|height|w|h|size|s)=\d+/g, '')
    .replace(/\/(?:\d{2,4}|m|b)(?=\/|\?|$)/g, '')
const qzoneSizeScore = (url) => {
  const text = String(url || '').toLowerCase()
  const sizes = [...text.matchAll(/\/(\d{2,4})(?=\/|\?|#|$)/g)].map((match) => Number(match[1]))
  const size = sizes[sizes.length - 1] || 0
  if (!size) return 0
  if (size >= 2000) return 8
  if (size >= 1600) return 7
  if (size >= 1280) return 6
  if (size >= 1024) return 5
  if (size >= 800) return 4
  if (size >= 640) return 2
  if (size >= 400) return -1
  if (size >= 280) return -2
  if (size >= 200) return -4
  return -6
}
const originScore = (url) => {
  const text = String(url || '').toLowerCase()
  let score = 0
  if (/(?:raw|origin|original|large|big|orignal)/.test(text)) score += 8
  if (/\/0(?:[?#]|$)/.test(text)) score += 5
  if (/\/(?:b|2000|1600)(?:[/?#]|$)/.test(text)) score += 4
  if (/(?:small|thumb|s_|\/m(?:[/?#]|$)|\/100(?:[/?#]|$)|\/200(?:[/?#]|$))/.test(text)) score -= 5
  score += qzoneSizeScore(text)
  return score
}
const toQzoneOriginalUrl = (url) => {
  const safeUrl = toHttps(url)
  if (!safeUrl) return ''
  if (!/\/psc\?\//i.test(safeUrl)) return safeUrl
  // Qzone feeds often expose list thumbnails as `...!/m&...` or `...!/c&...`.
  // The same signed URL accepts `/b` for the original image.
  return safeUrl.replace(/!\/(?:m|c|r)(?=&|$)/i, '!/b')
}
const uniqueImageUrls = (urls = []) => [...new Set(urls.map(toHttps).filter(isImageUrl))]
const pickOrigin = (urls) =>
  uniqueImageUrls(
    urls
      .map(toHttps)
      .filter(isImageUrl)
      .flatMap((url) => [toQzoneOriginalUrl(url), url])
  ).sort((a, b) => originScore(b) - originScore(a))[0] || ''
const collectMediaCandidates = (el) => {
  const urls = []
  const push = (value) => {
    if (!value) return
    String(value)
      .split(/[\s,]+/)
      .forEach((part) => {
        const url = toHttps(part.replace(/^url\(["']?/, '').replace(/["']?\)$/, ''))
        if (isImageUrl(url)) urls.push(url)
      })
  }

  const attrs = [
    'src',
    'data-src',
    'data-original',
    'data-origin',
    'data-originurl',
    'data-url',
    'data-picurl',
    'data-pic',
    'data-pickey',
    'data-bigurl',
    'data-raw',
    'data-lazyload',
    'data-ks-lazyload',
    'origin',
    'rel',
    'href'
  ]
  attrs.forEach((name) => push(el.getAttribute?.(name)))
  push(el.getAttribute?.('style')?.match(/url\(([^)]+)\)/)?.[1])
  return urls
}
const normalizeMediaList = (items) => {
  const map = new Map()
  items.forEach((item, index) => {
    const itemUrls = Array.isArray(item.urls) ? item.urls : [item.urls]
    const sourceUrls = uniqueImageUrls([
      item.thumb,
      item.pre,
      item.origin,
      item.url,
      item.raw,
      ...itemUrls
    ])
    const origin = pickOrigin(sourceUrls)
    const fallbackUrls = uniqueImageUrls([item.thumb, item.pre, ...sourceUrls, origin])
    const finalThumb = fallbackUrls[0] || origin
    if (!finalThumb && !origin) return
    const key = mediaKey(origin || finalThumb) || `${origin || finalThumb}-${index}`
    const previous = map.get(key)
    const next = {
      id: item.id || key,
      name: item.name || `photo_${index + 1}`,
      thumb: finalThumb,
      origin: origin || finalThumb,
      url: origin || finalThumb,
      pre: finalThumb,
      raw: origin || finalThumb,
      urls: fallbackUrls,
      type: 'image',
      is_video: false,
      modifytime: item.modifytime || 0
    }
    if (!previous || originScore(next.origin) > originScore(previous.origin)) map.set(key, next)
  })
  return [...map.values()]
}
const collectHtmlMedia = (doc) => {
  const summary = doc.querySelector('.qz_summary') || doc
  const mediaRoot = summary.querySelector('.f-ct') || summary
  const media = []

  mediaRoot.querySelectorAll('a.img-item').forEach((anchor, index) => {
    const videoUrl =
      toHttps(anchor.getAttribute('data-v_vidioswfurl')) ||
      toHttps(anchor.getAttribute('data-v_vidiourl')) ||
      toHttps(anchor.closest('.f-video-wrap')?.getAttribute('url3')) ||
      toHttps(anchor.querySelector('video')?.getAttribute('src'))
    const img = anchor.querySelector('img')
    const cover =
      toHttps(anchor.getAttribute('data-v_picinfo_url')) || toHttps(img?.getAttribute('src'))

    if (videoUrl) {
      media.push({
        id:
          anchor.getAttribute('data-v_itemid') ||
          anchor.getAttribute('data-param') ||
          `video_${index + 1}`,
        name: `video_${index + 1}`,
        type: 'video',
        thumb: cover,
        origin: videoUrl,
        url: videoUrl,
        pre: cover,
        raw: videoUrl,
        is_video: true,
        modifytime: 0
      })
      return
    }

    const pickey = anchor.getAttribute('data-pickey') || ''
    const pickeyParts = pickey.split(',').map(toHttps).filter(Boolean)
    const originUrlParts = (anchor.getAttribute('data-originurl') || '')
      .split('|')
      .map(toHttps)
      .filter(Boolean)
    const urls = [
      ...pickeyParts.slice(1),
      ...originUrlParts,
      ...collectMediaCandidates(anchor),
      toHttps(img?.getAttribute('src'))
    ].filter(isImageUrl)

    if (urls.length) {
      media.push(
        ...normalizeMediaList([
          {
            id: pickeyParts[0] || anchor.getAttribute('data-param') || `photo_${index + 1}`,
            name: `photo_${index + 1}`,
            thumb: toHttps(img?.getAttribute('src')) || urls[0],
            origin: pickOrigin(urls),
            urls
          }
        ])
      )
    }
  })

  if (media.length) return media

  const fallbackItems = []
  mediaRoot.querySelectorAll('.pic-content img, .f-ct img').forEach((img) => {
    if (
      img.classList?.contains('user-avatar') ||
      img.classList?.contains('feedemoji') ||
      img.classList?.contains('load_img')
    )
      return
    const url = toHttps(img.getAttribute('src'))
    if (isImageUrl(url)) fallbackItems.push({ urls: [url], thumb: url })
  })
  return normalizeMediaList(fallbackItems)
}

const normalizePlainText = (value) =>
  qzoneText(value)
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t\f\v]+\n/g, '\n')
    .replace(/\n[ \t\f\v]+/g, '\n')
    .replace(/[ \t\f\v]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

const TEXT_BLOCK_TAGS = new Set([
  'address',
  'article',
  'blockquote',
  'div',
  'li',
  'p',
  'section',
  'ul',
  'ol'
])

const getEmojiCodeFromImg = (img) => {
  const src = img?.getAttribute?.('src') || ''
  return src.match(/\/(e\d+)\.gif(?:[?#]|$)/i)?.[1] || ''
}

const getMentionTokenFromAnchor = (anchor) => {
  const text = normalizePlainText(anchor?.textContent || '')
  if (!text.startsWith('@')) return ''

  const href = anchor?.getAttribute?.('href') || ''
  const dataUin = anchor?.dataset?.uin || anchor?.getAttribute?.('uin') || ''
  const hrefUin =
    href.match(/user\.qzone\.qq\.com\/(?:u\/)?(\d+)/)?.[1] ||
    href.match(/[?&#]uin=(\d+)/)?.[1] ||
    href.match(/[?&#]hostUin=(\d+)/)?.[1] ||
    ''
  const uin = normalizeQzoneUin(dataUin || hrefUin)
  if (!uin) return ''

  const nick = text.replace(/^@+/, '').replace(/[{},]/g, '').trim() || uin

  return `@{uin:${uin},nick:${nick},who:1}`
}

const htmlToPlainText = (node) => {
  if (!node) return ''
  let text = ''

  const appendText = (value) => {
    const normalized = String(value || '').replace(/\s+/g, ' ')
    if (!normalized.trim()) return
    text += normalized
  }

  const appendLineBreak = () => {
    text = text.replace(/[ \t\f\v]+$/g, '')
    if (text && !text.endsWith('\n')) text += '\n'
  }

  const walk = (current) => {
    if (!current) return
    if (current.nodeType === Node.TEXT_NODE) {
      appendText(current.nodeValue)
      return
    }
    if (current.nodeType !== Node.ELEMENT_NODE) return

    const tag = current.tagName.toLowerCase()
    if (tag === 'script' || tag === 'style') return
    if (tag === 'br') {
      appendLineBreak()
      return
    }
    if (tag === 'img') {
      const code = getEmojiCodeFromImg(current)
      appendText(code ? `[em]${code}[/em]` : current.getAttribute('alt') || '')
      return
    }
    if (tag === 'a') {
      const mentionToken = getMentionTokenFromAnchor(current)
      if (mentionToken) {
        appendText(mentionToken)
        return
      }
    }

    const isBlock = TEXT_BLOCK_TAGS.has(tag)
    if (isBlock) appendLineBreak()
    current.childNodes.forEach(walk)
    if (isBlock) appendLineBreak()
  }

  walk(node)
  return normalizePlainText(text)
}

const escapeRegExp = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const ABOUT_ACTION_RULES = [
  { verb: '访问了', icon: Eye, targets: ['主页', '空间', '个人档'] },
  {
    verb: '赞了',
    icon: ThumbsUp,
    targets: ['说说', '照片', '相册', '日志', '分享', '视频', '动态']
  },
  {
    verb: '评论了',
    icon: MessageCircle,
    targets: ['说说', '照片', '相册', '日志', '分享', '视频', '动态']
  },
  {
    verb: '回复了',
    icon: MessageCircle,
    targets: ['评论', '说说', '照片', '相册', '日志', '分享', '视频', '动态']
  },
  { verb: '留言了', icon: MessageCircle, targets: ['留言板', '主页', '空间'] },
  {
    verb: '转发了',
    icon: Repeat2,
    targets: ['说说', '照片', '相册', '日志', '分享', '视频', '动态']
  },
  {
    verb: '收藏了',
    icon: Bookmark,
    targets: ['说说', '照片', '相册', '日志', '分享', '视频', '动态']
  },
  {
    verb: '提到了',
    icon: AtSign,
    targets: ['说说', '照片', '相册', '日志', '分享', '视频', '动态']
  },
  { verb: '@了', icon: AtSign, targets: ['说说', '照片', '相册', '日志', '分享', '视频', '动态'] }
]

const extractAboutMeAction = (doc, raw) => {
  const verbs = ABOUT_ACTION_RULES.map((rule) => escapeRegExp(rule.verb)).join('|')
  const targets = [...new Set(ABOUT_ACTION_RULES.flatMap((rule) => rule.targets))]
    .map(escapeRegExp)
    .join('|')
  const actionPattern = new RegExp(`(?:${verbs}).{0,28}(?:${targets})`)
  const normalizeAction = (value) =>
    normalizePlainText(value)
      .replace(/\s+/g, ' ')
      .replace(/你的/g, '我的')
      .replace(new RegExp(`^${escapeRegExp(raw?.nickname || '')}\\s*`), '')
      .trim()

  const candidates = [
    ...doc.querySelectorAll('.feed-info, .qz_feed_plugin, .state, .f-aside, .f-nick, .f-detail')
  ]
    .map((el) => normalizeAction(el.textContent || ''))
    .filter(Boolean)

  candidates.push(normalizeAction(raw?.feedstime || ''))
  candidates.push(normalizeAction(doc.textContent || ''))

  for (const text of candidates) {
    const match = text.match(actionPattern)
    if (match) {
      const actionText = normalizeAction(match[0])
      const rule = ABOUT_ACTION_RULES.find((item) => actionText.includes(item.verb))
      const target = rule?.targets.find((item) => actionText.includes(item)) || ''
      return {
        text: actionText,
        verb: rule?.verb || '',
        target,
        icon: rule?.icon || AtSign
      }
    }
  }
  return null
}

const normalize = (raw, { sourceKey = activeKey.value, doc = inertFragment(raw.html) } = {}) => {
  const userLink = doc.querySelector('a[href*="user.qzone.qq.com/"]')
  const parsedUin =
    (userLink?.getAttribute('href') || '').match(/user\.qzone\.qq\.com\/(\d+)/)?.[1] || ''
  const parsedAvatar = userLink?.querySelector('img')?.getAttribute('src') || ''

  const contentNode = doc.querySelector('.qz_info_cut, .f-info')?.cloneNode(true)
  if (contentNode) {
    contentNode
      .querySelectorAll('a[data-cmd="qz_toggle"], img.load_img')
      .forEach((el) => el.remove())
    contentNode.querySelectorAll('img').forEach((img) => {
      const orig = img.getAttribute('src') || ''
      if (!orig || orig.startsWith('/') || orig.startsWith('data:')) {
        img.remove()
        return
      }
      img.src = toHttps(orig)
      img.setAttribute('referrerpolicy', 'no-referrer')
    })
    contentNode.querySelectorAll('a').forEach((a) => {
      const h = a.getAttribute('href')
      if (h && h !== 'javascript:;') {
        a.setAttribute('target', '_blank')
        a.setAttribute('rel', 'noopener')
      }
    })
  }

  const media = collectHtmlMedia(doc)

  const likeBtn = doc.querySelector('.qz_like_btn_v3')
  const likeCount = parseInt(likeBtn?.dataset?.likecnt || '0', 10) || 0
  const isLiked = likeBtn?.dataset?.islike === '1'
  const likeUnikey = likeBtn?.dataset?.unikey || likeBtn?.dataset?.curkey || ''
  const likers = [...doc.querySelectorAll('.f-like-list .user-list a')]
    .map((a) => {
      const href = a.getAttribute('href') || ''
      const m = href.match(/user\.qzone\.qq\.com\/(\d+)/)
      const uin = m ? m[1] : ''
      const nameCandidates = [
        a.dataset?.nick,
        a.dataset?.nickname,
        a.getAttribute('title'),
        a.querySelector('img')?.getAttribute('alt'),
        a.textContent
      ]
        .map((value) => normalizePlainText(value || ''))
        .filter(Boolean)
      const name =
        nameCandidates.find(
          (candidate) =>
            candidate !== uin &&
            candidate !== `QQ ${uin}` &&
            !/^(进入|访问|查看).*(空间|主页)$/.test(candidate)
        ) ||
        nameCandidates[0] ||
        ''
      return { uin, name }
    })
    .filter((l) => l.uin)

  let viewCount = 0
  doc.querySelectorAll('.state, .qz_feed_plugin').forEach((el) => {
    const m = (el.textContent || '').match(/浏览\s*(\d+)\s*次/)
    if (m) viewCount = Math.max(viewCount, parseInt(m[1], 10))
  })
  const deviceName = normalizePlainText(doc.querySelector('.phone-style')?.textContent || '')

  const replyBtn = doc.querySelector('.qz_btn_reply em')
  const retweetBtn = doc.querySelector('.qz_retweet_btn em')
  const cmtCount =
    parseInt(replyBtn?.textContent || '0', 10) || parseInt(raw.commentcnt || '0', 10) || 0
  const fwdCount =
    parseInt(retweetBtn?.textContent || '0', 10) || parseInt(raw.relycnt || '0', 10) || 0

  const appid = Number(raw.appid) || 0
  const typeid = Number(raw.typeid) || 0

  const feedMeta = doc.querySelector('i[name="feed_data"]')
  const topicId = feedMeta?.getAttribute('data-topicid') || ''
  const feedKey =
    raw.key ||
    feedMeta?.getAttribute('data-fkey') ||
    doc.querySelector('.f-item[data-key]')?.getAttribute('data-key') ||
    ''
  const topMarker = doc.querySelector('.f-single-top')
  const topDataId =
    raw.dataid ||
    raw.dataId ||
    feedMeta?.getAttribute('data-dataid') ||
    doc.querySelector('.f-item[data-dataid]')?.getAttribute('data-dataid') ||
    topMarker?.getAttribute('data-dataid') ||
    ''
  const isTop = Number(raw.istop ?? raw.isTop ?? topMarker?.getAttribute('data-istop') ?? 0) === 1

  // 非说说（appid != 311）的评论 li 通常已经在 feeds3 html 里，提前解出来
  const inlineComments = parseCommentsHtml(raw.html || '')

  const appType = media.some((item) => item.type === 'video' || item.is_video)
    ? '视频'
    : APP_TYPE_MAP[appid] || ''
  const plainContent = htmlToPlainText(contentNode)
  const richText = /@\{uin:|\[em\]e\d+\[\/em\]/.test(plainContent) ? plainContent : ''
  const actionMeta = sourceKey === 'aboutMe' ? extractAboutMeAction(doc, raw) : null
  const feedYear = Number(raw.abstime) ? new Date(Number(raw.abstime) * 1000).getFullYear() : 0

  return {
    tid: feedKey || `${raw.uin}-${raw.abstime}`,
    feedKey,
    topicId,
    topDataId,
    isTop,
    inlineComments,
    uin: String(raw.uin || parsedUin || ''),
    name: raw.nickname || userLink?.textContent?.trim() || '',
    avatar: toHttps(raw.logimg || parsedAvatar || ''),
    userHome: raw.userHome || `https://user.qzone.qq.com/${raw.uin || parsedUin || ''}`,
    abstime: Number(raw.abstime) || 0,
    feedstime: raw.feedstime || '',
    appid,
    typeid,
    scope: Number(raw.scope) || 0,
    flag: Number(raw.flag) || 0,
    platformId: feedMeta?.getAttribute('data-platformid') || '',
    appType,
    yearLabel: sourceKey === 'lastYear' && feedYear ? `${feedYear} 的今天` : '',
    actionText: actionMeta?.text || '',
    actionVerb: actionMeta?.verb || '',
    actionTarget: actionMeta?.target || '',
    actionIcon: actionMeta?.icon || null,
    // QQ 空间返回的 HTML 只能用于本地解析，不能直接注入 Electron 渲染器。
    // 富文本标记由 RichText 组件按受限规则渲染，其他内容降级为纯文本。
    contentText: richText || plainContent,
    contentHtml: '',
    media,
    images: media.map((item) => item.origin || item.thumb),
    likeCount,
    isLiked,
    likeUnikey,
    likers,
    viewCount,
    deviceName,
    cmtCount,
    fwdCount
  }
}

const normalizeWebInteraction = (raw) => {
  if (isJunk(raw)) return null
  const doc = inertFragment(raw.html)
  const feed = normalize(raw, { sourceKey: 'aboutMe', doc })
  const meta = doc.querySelector('i[name="feed_data"]')
  const heading = htmlToPlainText(doc.querySelector('.f-aside .f-nick, .f-aside, .feed-info'))
  const action = feed.actionText || heading
  const kind = interactionKindFromText(action)
  const appid = Number(meta?.dataset.subappid) || (Number(raw.appid) === 311 ? 311 : 0)
  const original = interactionPostReference({
    owner: meta?.dataset.origuin || (kind ? meta?.dataset.uin : ''),
    id: meta?.dataset.origtid || (kind ? meta?.dataset.tid : ''),
    appid
  })
  const originalContent = htmlToPlainText(
    doc.querySelector(
      '.f-ct-passive .qz_info_cut, .f-ct-passive .f-summary, .f-ct-passive blockquote'
    )
  )
  const body =
    feed.contentText === feed.actionText || feed.contentText === heading ? '' : feed.contentText
  const comment = (feed.inlineComments || []).find(
    (item) => normalizeQzoneUin(item.uin) === normalizeQzoneUin(feed.uin)
  )
  const commentText = comment?.text || comment?.content || ''
  const originalName =
    original.owner === selfUin.value
      ? normalizePlainText(userStore.userInfo?.nick || userStore.userInfo?.nickname || '')
      : ''
  return {
    ...feed,
    tid: JSON.stringify(['web', feed.tid, feed.uin, feed.abstime, kind]),
    contentText: originalContent,
    actionText: action,
    appType: interactionTypes[kind] || feed.appType,
    commentsFetchable: false,
    likerFetchable: false,
    interaction: {
      kind,
      source: 'web',
      eventId: comment?.id ? String(comment.id) : '',
      text: kind === 'like' ? '' : commentText || (body === originalContent ? '' : body),
      original: {
        ...original,
        name: originalName,
        content: originalContent,
        media: feed.media,
        time: Number(meta?.dataset.abstime) || 0
      }
    }
  }
}

// 收藏列表 normalize：fav_list 返回的字段跟 feed 不一样，直接读 JSON
//  - 收藏没有点赞 / 评论 / 转发等互动数（仅是用户的私人收藏）
//  - shuoshuo_info / share_info / blog_info / 等子对象拿原作者
const FAV_TYPE_LABEL = {
  0: '收藏',
  1: '网页',
  2: '照片',
  3: '日志',
  4: '照片',
  5: '说说',
  6: '文字',
  7: '分享'
}
const firstStringField = (item, fields) =>
  fields.map((field) => item?.[field]).find((value) => typeof value === 'string' && value.trim()) ||
  ''

const objectImageStrings = (item) =>
  Object.values(item || {})
    .filter((value) => typeof value === 'string')
    .map(toHttps)
    .filter(isImageUrl)

const ORIGIN_IMAGE_FIELDS = [
  'picrawurl',
  'rawurl',
  'raw_url',
  'originurl',
  'origin_url',
  'origin',
  'picoriginurl',
  'picOriginUrl',
  'url4',
  'url3',
  'picbigurl',
  'bigurl',
  'big_url',
  'largeurl',
  'large_url',
  'hd_pic',
  'big_pic',
  'hdurl',
  'hd_url',
  'raw'
]
const THUMB_IMAGE_FIELDS = [
  'smallurl',
  'small_url',
  'thumb',
  'thumburl',
  'thumb_url',
  'picsmall',
  'url1',
  'url2',
  'url',
  'pre',
  'preview'
]
const mediaFromUnknownList = (list = [], time = 0) => {
  const values = Array.isArray(list) ? list : Object.values(list || {})
  return normalizeMediaList(
    values
      .map((item, index) => {
        if (typeof item === 'string') return { urls: [item], thumb: item, modifytime: time }
        if (!item || typeof item !== 'object') return null
        const origin = firstStringField(item, ORIGIN_IMAGE_FIELDS)
        const thumb = firstStringField(item, THUMB_IMAGE_FIELDS)
        const urls = [
          ...new Set([origin, thumb, ...objectImageStrings(item)].map(toHttps).filter(isImageUrl))
        ]
        return {
          id: item.pic_id || item.lloc || item.id || item.key || '',
          name: item.name || item.desc || `photo_${index + 1}`,
          thumb: thumb || urls[0] || '',
          origin: origin || pickOrigin(urls),
          urls,
          modifytime: time
        }
      })
      .filter(Boolean)
  )
}

const normalizeVideoDurationSeconds = (value, sourceKey = '') => {
  const duration = Number(value) || 0
  if (duration <= 0) return 0
  if (/time/i.test(sourceKey) && duration >= 1000) return Math.round(duration / 1000)
  return Math.round(duration)
}

const mediaFromShuoshuoVideos = (list = [], time = 0) => {
  const values = Array.isArray(list) ? list : Object.values(list || {})
  return values
    .map((item, index) => {
      if (!item || typeof item !== 'object') return null
      const url = toHttps(item.url3 || item.video_url || item.videourl || item.url || '')
      if (!url) return null
      const cover = toHttps(item.url1 || item.pic_url || item.cover || item.cover_url || '')
      const id = item.video_id || item.vid || item.lloc || `video_${index + 1}`
      const rawDuration = item.video_time || item.videotime || item.playtime || item.duration || 0
      const durationSource = item.video_time || item.videotime ? 'video_time' : 'duration'
      return {
        id,
        name: item.name || id || `video_${index + 1}`,
        type: 'video',
        thumb: cover,
        origin: url,
        url,
        pre: cover,
        raw: url,
        is_video: true,
        duration: normalizeVideoDurationSeconds(rawDuration, durationSource),
        modifytime: time
      }
    })
    .filter(Boolean)
}

const withQzoneImageSize = (url, size) => {
  const safeUrl = toHttps(url)
  if (!safeUrl || /[?#]/.test(safeUrl)) return safeUrl
  const parts = safeUrl.split('/')
  if (parts.length < 4) return safeUrl
  parts.pop()
  return `${parts.join('/')}/${size}`
}

const isFavoriteCollectorImage = (url) => /shp\.qpic\.cn\/collector\//i.test(String(url || ''))

const mediaFromFavoriteImages = (raw, time = 0) => {
  const favTypeKey = Number(raw?.type) || 0
  const thumbs = Array.isArray(raw?.img_list) ? raw.img_list : []
  const origins = Array.isArray(raw?.origin_img_list) ? raw.origin_img_list : []
  const length = Math.max(thumbs.length, origins.length)
  if (!length) return mediaFromUnknownList(raw?.photo_list || raw?.photo_info?.photos || [], time)

  return normalizeMediaList(
    Array.from({ length }, (_, index) => {
      let thumb = thumbs[index] || origins[index] || ''
      let origin = origins[index] || thumb
      // 官方收藏页 type=2 会把 native photo 的尺寸段改为 /400 和 /800。
      if (favTypeKey === 2 || isFavoriteCollectorImage(thumb) || isFavoriteCollectorImage(origin)) {
        thumb = withQzoneImageSize(thumb, '400')
        origin = withQzoneImageSize(origin, '800')
      }
      return {
        id: `${raw?.id || 'fav'}_${index}`,
        name: `photo_${index + 1}`,
        thumb,
        origin,
        urls: [origin, thumb],
        modifytime: time
      }
    })
  )
}

const normalizeFav = (raw) => {
  const favTypeKey = Number(raw.type) || 0
  const photoInfo = raw.photo_info || raw.album_info || raw.photo_list?.[0] || {}
  const info =
    favTypeKey === 5
      ? raw.shuoshuo_info || {}
      : favTypeKey === 7
        ? raw.share_info || {}
        : favTypeKey === 3
          ? raw.blog_info || {}
          : favTypeKey === 4
            ? photoInfo
            : raw.shuoshuo_info || raw.share_info || raw.blog_info || photoInfo || {}
  const ownerUin = info.owner_uin || info.uin || raw.custom_uin || ''
  const ownerName =
    info.owner_nam || info.owner_name || info.nickname || raw.custom_name || raw.title || ''
  const media = mediaFromFavoriteImages(raw, Number(raw.create_time) || 0)
  const text = normalizePlainText(
    raw.abstract ||
      raw.desp ||
      raw.text ||
      raw.shuoshuo_info?.reason ||
      raw.shuoshuo_info?.detail_shuoshuo_info?.content ||
      raw.share_info?.reason ||
      raw.blog_info?.title ||
      raw.title ||
      ''
  )
  // 给 fav type 一个中文标签，复用 fc-type-chip 视觉
  const appType = FAV_TYPE_LABEL[favTypeKey] || '收藏'
  return {
    tid: raw.id || `fav-${ownerUin}-${raw.create_time}`,
    topicId: '',
    inlineComments: [],
    uin: String(ownerUin),
    name: ownerName,
    avatar: avatarUrl(ownerUin),
    userHome: ownerUin ? `https://user.qzone.qq.com/${ownerUin}` : '',
    abstime: Number(raw.create_time) || 0,
    feedstime: formatTime(raw.create_time),
    appid: 0,
    typeid: favTypeKey,
    appType,
    yearLabel: '',
    actionText: raw.favorite_name ? `${raw.favorite_name}收藏了${appType}` : '',
    actionVerb: raw.favorite_name ? '收藏了' : '',
    actionTarget: appType,
    actionIcon: raw.favorite_name ? Bookmark : null,
    contentText: text,
    contentHtml: '',
    media,
    images: media.map((item) => item.origin || item.thumb),
    likeCount: 0,
    isLiked: false,
    likers: [],
    viewCount: 0,
    deviceName: '',
    cmtCount: 0,
    fwdCount: 0,
    isFav: true
  }
}

const normalizeShuoshuoComments = (items = []) => normalizeShuoshuoCommentItems(items, formatTime)

const normalizeShuoshuo = (
  raw,
  {
    sourceKey = activeKey.value,
    hostUin = activeHostUin.value,
    fallbackName = userStore.userInfo?.nickname || ''
  } = {}
) => {
  const uin = String(raw.uin || raw.owner_uin || hostUin || '')
  const time = Number(
    raw.timer_send_time ||
      raw.send_time ||
      raw.publish_time ||
      raw.created_time ||
      raw.create_time ||
      raw.abstime ||
      0
  )
  const media = [
    ...mediaFromUnknownList(raw.pic || raw.pics || raw.piclist || raw.photo || [], time),
    ...mediaFromShuoshuoVideos(raw.video || raw.videos || [], time)
  ]
  const comments = normalizeShuoshuoComments(raw.commentlist)
  return {
    tid: raw.tid || raw.id || `${uin}-${time}`,
    topicId: raw.tid ? `${uin}_${raw.tid}__1` : '',
    inlineComments: comments,
    uin,
    name: raw.name || raw.nick || raw.nickname || fallbackName,
    avatar: avatarUrl(uin),
    userHome: `https://user.qzone.qq.com/${uin}`,
    abstime: time,
    feedstime: formatTime(time),
    appid: 311,
    typeid: Number(raw.typeid) || 0,
    appType:
      sourceKey === 'scheduled'
        ? '定时说说'
        : media.some((item) => item.type === 'video' || item.is_video)
          ? '视频'
          : '说说',
    yearLabel: '',
    actionText: '',
    actionVerb: '',
    actionTarget: '',
    actionIcon: null,
    contentText: normalizePlainText(raw.content || ''),
    contentHtml: '',
    media,
    images: media.map((item) => item.origin || item.thumb),
    likeCount: Number(raw.praise_num || raw.praisenum || 0),
    isLiked: raw.isliked === 1 || raw.isliked === '1',
    likeUnikey: raw.tid ? `http://user.qzone.qq.com/${uin}/mood/${raw.tid}` : '',
    likers: [],
    viewCount: Number(raw.visitorCount || raw['visitorCount '] || 0),
    deviceName: raw.source_name || raw.source || raw.deviceName || '',
    cmtCount: Number(raw.cmtnum || raw.commentnum || comments.length || 0),
    fwdCount: Number(raw.fwdnum || raw.forwardnum || 0)
  }
}

const decodeHtmlText = (value) => {
  const source = String(value || '')
  if (!source) return ''
  const doc = inertFragment(source.replace(/<br\s*\/?>/gi, '\n'))
  return normalizePlainText(doc.textContent || source)
}

const messageImageName = (url, index) => {
  try {
    const parsed = new URL(toHttps(url))
    const filename = parsed.pathname.split('/').filter(Boolean).pop() || ''
    return filename || `message_image_${index + 1}`
  } catch {
    return `message_image_${index + 1}`
  }
}

const normalizeMessageImageUrl = (url) => {
  const safeUrl = toHttps(String(url || '').trim())
  if (!safeUrl || !isImageUrl(safeUrl)) return ''
  return safeUrl
}

const parseMessageContent = (value, seed = {}) => {
  const source = String(value || '')
  if (!source) return { text: '', parts: [], media: [] }

  const parts = []
  const media = []
  const imageRe = /\[img(?:,(\d{1,5}),(\d{1,5}))?\]([\s\S]*?)\[\/img\]/gi
  let lastIndex = 0
  let match

  const pushText = (text) => {
    const cleanText = decodeHtmlText(text)
    if (cleanText) parts.push({ type: 'text', text: cleanText })
  }

  while ((match = imageRe.exec(source))) {
    if (match.index > lastIndex) pushText(source.slice(lastIndex, match.index))

    const url = normalizeMessageImageUrl(match[3])
    if (url) {
      const width = Number(match[1]) || 0
      const height = Number(match[2]) || 0
      const mediaIndex = media.length
      const origin = toQzoneOriginalUrl(url)
      const imageMedia = {
        id: `${seed.id || 'msgb'}_image_${mediaIndex}`,
        name: messageImageName(origin || url, mediaIndex),
        type: 'image',
        thumb: url,
        origin: origin || url,
        url: origin || url,
        pre: url,
        raw: origin || url,
        urls: [origin || url, url].filter(Boolean),
        width,
        height,
        is_video: false,
        modifytime: seed.time || 0
      }
      media.push(imageMedia)
      parts.push({
        type: 'image',
        mediaIndex,
        thumb: imageMedia.thumb,
        alt: imageMedia.name,
        width,
        height
      })
    }
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < source.length) pushText(source.slice(lastIndex))

  return {
    text: parts
      .filter((part) => part.type === 'text')
      .map((part) => part.text)
      .join('\n')
      .trim(),
    parts,
    media
  }
}

const parseQzoneDateTime = (value) => {
  if (!value) return 0
  if (typeof value === 'number') return value > 100000000000 ? Math.floor(value / 1000) : value
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?/)
  if (!match) return 0
  const [, year, month, day, hour, minute, second = '0'] = match
  return Math.floor(
    new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second)
    ).getTime() / 1000
  )
}

const normalizeMessageReply = (reply, parentId) => {
  const time = parseQzoneDateTime(reply?.pubtime || reply?.time || reply?.replytime || 0)
  const content = parseMessageContent(
    reply?.ubbContent || reply?.content || reply?.htmlContent || '',
    {
      id: parentId,
      time
    }
  )
  const target = messageReplyTarget(reply)
  return {
    id: reply?.id || `${parentId}-${reply?.uin || ''}-${reply?.time || reply?.pubtime || ''}`,
    uin: String(reply?.uin || reply?.owner_uin || ''),
    author: decodeHtmlText(reply?.nickname || reply?.nick || reply?.name || ''),
    text: content.text,
    media: content.media,
    publishedAt: time,
    time: time ? formatTime(time) : '',
    targetUin: target.uin,
    targetName: decodeHtmlText(target.name)
  }
}

const normalizeMessageBoard = (raw, meta = {}) => {
  const time = parseQzoneDateTime(raw.pubtime)
  const uin = String(raw.uin || '')
  const content = parseMessageContent(raw.ubbContent || raw.htmlContent || '', {
    id: raw.id || `${uin}-${raw.pubtime || ''}`,
    time
  })
  const index = Number(meta.index) || 0
  const total = Number(meta.total) || 0
  const start = Number(meta.start) || 0
  return {
    tid: raw.id || `msgb-${uin}-${raw.pubtime || start}-${index}`,
    topicId: '',
    inlineComments: [],
    uin,
    name: decodeHtmlText(raw.nickname || ''),
    avatar: avatarUrl(uin),
    userHome: uin ? `https://user.qzone.qq.com/${uin}` : '',
    abstime: time,
    feedstime: time ? formatTime(time) : decodeHtmlText(raw.pubtime || ''),
    appid: 0,
    typeid: Number(raw.type) || 0,
    appType: '留言',
    yearLabel: '',
    actionText: '',
    actionVerb: '',
    actionTarget: '',
    actionIcon: null,
    contentText: content.text,
    contentParts: content.parts,
    contentHtml: '',
    archiveMarkup: raw.ubbContent || raw.htmlContent || '',
    media: content.media,
    images: content.media.map((item) => item.origin || item.thumb),
    likeCount: 0,
    isLiked: false,
    likers: [],
    viewCount: 0,
    deviceName: '',
    cmtCount: Array.isArray(raw.replyList) ? raw.replyList.length : 0,
    fwdCount: 0,
    floor: total ? Math.max(1, total - start - index) : 0,
    secret: Number(raw.secret) === 1,
    signature: decodeHtmlText(raw.signature || ''),
    capacity: Number(raw.capacity) || 0,
    effect: Number(raw.effect) || 0,
    pasterId: raw.pasterid || '',
    bmp: String(raw.bmp || '').trim(),
    replies: (Array.isArray(raw.replyList) ? raw.replyList : []).map((reply) =>
      normalizeMessageReply(reply, raw.id)
    )
  }
}

// ============= 时间 / 数字 =============
const pad = (n) => String(n).padStart(2, '0')
const formatTime = (sec) => {
  if (!sec) return ''
  const d = new Date(Number(sec) * 1000)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const formatBigNum = (n) => {
  if (!n && n !== 0) return ''
  if (n < 10000) return String(n)
  return (n / 10000).toFixed(n < 100000 ? 1 : 0) + '万'
}
const isVideoMedia = (media) =>
  media?.type === 'video' ||
  media?.is_video === true ||
  media?.is_video === 1 ||
  media?.is_video === '1' ||
  !!media?.videourl ||
  !!media?.videoUrl
const hoverPreviewKey = ref('')
let hoverPreviewTimer = null
const mediaHoverKey = (feed, index) =>
  `${activeKey.value}:${feed?.tid || feed?.id || feed?.abstime || 'feed'}:${index}`
const mediaPreviewSource = (media) =>
  media?.origin ||
  media?.raw ||
  media?.videoUrl ||
  media?.videourl ||
  media?.video_url ||
  media?.video_play_url ||
  media?.video_download_url ||
  media?.url ||
  media?.src ||
  ''
const canUseHoverPreview = () =>
  !privacyStore.privacyMode &&
  !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches &&
  !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches
const clearHoverPreviewTimer = () => {
  if (!hoverPreviewTimer) return
  clearTimeout(hoverPreviewTimer)
  hoverPreviewTimer = null
}
const scheduleMediaHoverPreview = (feed, media, index) => {
  clearHoverPreviewTimer()
  if (!isVideoMedia(media) || !mediaPreviewSource(media) || !canUseHoverPreview()) return
  const key = mediaHoverKey(feed, index)
  hoverPreviewTimer = window.setTimeout(() => {
    hoverPreviewTimer = null
    hoverPreviewKey.value = key
  }, 520)
}
const stopMediaHoverPreview = (feed, index) => {
  clearHoverPreviewTimer()
  if (hoverPreviewKey.value === mediaHoverKey(feed, index)) hoverPreviewKey.value = ''
}
const formatDuration = (seconds) => {
  const totalSeconds = Math.floor(Number(seconds) || 0)
  if (totalSeconds <= 0) return ''
  const mins = Math.floor(totalSeconds / 60)
  const secs = totalSeconds % 60
  return mins > 0 ? `${mins}:${String(secs).padStart(2, '0')}` : `${secs}s`
}

onUnmounted(() => {
  clearHoverPreviewTimer()
  hoverPreviewKey.value = ''
})
const getMediaThumbKey = (feed, media, index) =>
  `${feed?.tid || feed?.abstime || 'feed'}-${media?.id || media?.origin || media?.thumb || index}`
const getMediaThumbCandidates = (media) => {
  if (isVideoMedia(media)) {
    return uniqueImageUrls([resolveVideoCoverSource(media)])
  }
  const mediaUrls = Array.isArray(media?.urls) ? media.urls : [media?.urls]
  return uniqueImageUrls([
    media?.thumb,
    media?.pre,
    ...mediaUrls,
    media?.origin,
    media?.url,
    media?.raw
  ])
}
const getMediaThumb = (feed, media, index) => {
  const key = getMediaThumbKey(feed, media, index)
  if (brokenThumbs.has(key)) return ''
  const candidates = getMediaThumbCandidates(media)
  return candidates[thumbRetryIndexes[key] || 0] || ''
}
const onMediaThumbError = (feed, index, media) => {
  const key = getMediaThumbKey(feed, media, index)
  const candidates = getMediaThumbCandidates(media)
  const nextIndex = (thumbRetryIndexes[key] || 0) + 1
  if (nextIndex < candidates.length) {
    thumbRetryIndexes[key] = nextIndex
    return
  }
  brokenThumbs.add(key)
}
const isMessageRepliesExpanded = (tid) => !!messageRepliesExpanded[tid]
const messageReplyOverflow = (message) =>
  (message?.replies?.length || 0) > MESSAGE_REPLY_PREVIEW_COUNT
const visibleMessageReplies = (message) => {
  const replies = message?.replies || []
  if (!messageReplyOverflow(message) || isMessageRepliesExpanded(message.tid)) return replies
  return replies.slice(0, MESSAGE_REPLY_PREVIEW_COUNT)
}
const toggleMessageReplies = (tid) => {
  messageRepliesExpanded[tid] = !messageRepliesExpanded[tid]
}
const messageImageStyle = (part) => {
  const width = Number(part?.width) || 0
  const height = Number(part?.height) || 0
  if (!width || !height) return { aspectRatio: '16 / 9' }
  const ratio = Math.max(0.4, Math.min(2.6, width / height))
  return { aspectRatio: String(ratio) }
}
const onMessageImageError = (event) => {
  const img = event.target
  const wrap = img?.closest?.('.mb-image')
  if (wrap) wrap.classList.add('is-broken')
}
const onAvatarError = (event, uin = '') => {
  const image = event.currentTarget || event.target
  if (!image) return
  const fallback = avatarUrl(uin)
  if (fallback && image.dataset.qqAvatarFallback !== '1') {
    image.dataset.qqAvatarFallback = '1'
    image.src = fallback
    return
  }
  // 回退地址也失败时停止继续请求，避免 error -> GIF -> error 的无限循环。
  image.removeAttribute('src')
  image.classList.add('is-avatar-placeholder')
}
const uinFromQzoneUrl = (url) => {
  try {
    const parsed = new URL(url)
    if (parsed.hostname !== 'user.qzone.qq.com') return ''
    const match = parsed.pathname.match(/^\/([^/?#]+)/)
    return match ? normalizeQzoneUin(match[1]) : ''
  } catch {
    return ''
  }
}
const openQzoneProfile = (profile, fallbackUrl = '') => {
  const source = profile && typeof profile === 'object' ? profile : { uin: profile }
  const targetUin = normalizeQzoneUin(source.uin) || uinFromQzoneUrl(fallbackUrl)
  if (!targetUin) return
  emit('enter-friend', {
    uin: targetUin,
    name: source.name || source.author || source.nick || `QQ ${targetUin}`,
    img: source.avatar || source.img || avatarUrl(targetUin)
  })
}

const openExternalLink = async (url) => {
  const target = safeWebUrl(url)
  if (!target) return
  try {
    await window.QzoneAPI.shell.openExternal(target)
  } catch (error) {
    console.error('[FeedsModule] 打开链接失败', error)
    ElMessage.error('暂时无法打开这个链接')
  }
}

// ============= 统计 =============
// sub-tab 已经是分类切换主入口，二级 appType 过滤已移除
const monthOf = (feed) => {
  if (!feed.abstime) return ''
  const date = new Date(feed.abstime * 1000)
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0')
}
const blogCategories = computed(() => [
  ...new Set(feeds.value.map((f) => f.category).filter(Boolean))
])
const blogMonths = computed(() =>
  [...new Set(feeds.value.map(monthOf).filter(Boolean))].sort().reverse()
)
watch([blogMonth, blogCategory], async () => {
  scrollbarRef.value?.setScrollTop?.(0)
  await nextTick()
  if (activeKey.value === 'blog') await ensureScrollable()
})
const filteredFeeds = computed(() =>
  activeKey.value === 'aboutMe' && interactionFilter.value !== 'all'
    ? feeds.value.filter((feed) => feed.interaction?.kind === interactionFilter.value)
    : activeKey.value === 'blog'
      ? feeds.value.filter(
          (f) =>
            (!blogCategory.value || blogCategory.value === f.category) &&
            (!blogMonth.value || blogMonth.value === monthOf(f))
        )
      : feeds.value
)
watch(interactionFilter, async () => {
  if (activeKey.value !== 'aboutMe') return
  scrollbarRef.value?.setScrollTop?.(0)
  await ensureScrollable()
})
const headerCountText = computed(() => {
  if (activeSource.value?.kind === 'messageBoard' && messageBoardTotal.value) {
    return `${feeds.value.length} / ${messageBoardTotal.value} 条留言`
  }
  if (activeKey.value === 'fav' && favoriteTotal.value > filteredFeeds.value.length) {
    return `${filteredFeeds.value.length} / ${favoriteTotal.value} 条`
  }
  if (activeKey.value === 'blog' && blogTotal.value > filteredFeeds.value.length) {
    return `${filteredFeeds.value.length} / ${blogTotal.value} 篇`
  }
  if (activeKey.value === 'scheduled') {
    return `${filteredFeeds.value.length} 条待发布`
  }
  return `${filteredFeeds.value.length} 条`
})
const totalMediaCount = computed(() =>
  filteredFeeds.value.reduce((s, f) => s + (f.media?.length || 0), 0)
)
const sourceBadgeRows = computed(() =>
  sources.value
    .map((source) => ({
      key: source.key,
      label: source.label,
      count: badgeCount(source.key)
    }))
    .filter((source) => source.count > 0)
)
const getFeedKey = (feed) =>
  String(
    feed?.tid ||
      `${feed?.uin || ''}-${feed?.abstime || ''}-${feed?.contentText || feed?.contentHtml || ''}`
  )
const appendUniqueFeeds = (nextFeeds) => {
  const seen = new Set(feeds.value.map(getFeedKey))
  const unique = nextFeeds.filter((feed) => {
    const key = getFeedKey(feed)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  if (unique.length) feeds.value.push(...unique)
  return unique.length
}

// 当前 sub-tab 已加载内容的聚合（推到 sidebar 显示）
const pushStats = () => {
  if (!leftRef.value?.updateFeedsStats) return
  let mediaCount = 0,
    imageCount = 0,
    videoCount = 0,
    cmtCount = 0,
    likeCount = 0,
    fwdCount = 0,
    viewCount = 0
  let mediaFeedCount = 0,
    commentedFeedCount = 0,
    likedFeedCount = 0,
    viewedFeedCount = 0,
    downloadableFeedCount = 0
  const typeCounts = {}
  const actionCounts = {}
  const authorMap = new Map()
  const times = []
  for (const f of feeds.value) {
    const mediaItems = f.media || []
    mediaCount += mediaItems.length
    imageCount += mediaItems.filter((item) => item.type !== 'video' && !item.is_video).length
    videoCount += mediaItems.filter((item) => item.type === 'video' || item.is_video).length
    cmtCount += f.cmtCount || 0
    likeCount += f.likeCount || 0
    fwdCount += f.fwdCount || 0
    viewCount += f.viewCount || 0
    if (mediaItems.length) mediaFeedCount += 1
    if (f.cmtCount > 0) commentedFeedCount += 1
    if (f.likeCount > 0) likedFeedCount += 1
    if (f.viewCount > 0) viewedFeedCount += 1
    if (mediaItems.some((item) => item.origin || item.url || item.thumb)) downloadableFeedCount += 1
    if (f.abstime) times.push(Number(f.abstime))
    const type = f.appType || '动态'
    typeCounts[type] = (typeCounts[type] || 0) + 1
    const action = f.actionVerb || f.actionTarget || ''
    if (action) actionCounts[action] = (actionCounts[action] || 0) + 1
    const authorKey = String(f.uin || f.name || 'unknown')
    const author = authorMap.get(authorKey) || {
      uin: f.uin || '',
      name: f.name || f.uin || '未知',
      avatar: f.avatar || avatarUrl(f.uin),
      count: 0,
      mediaCount: 0,
      likeCount: 0,
      cmtCount: 0
    }
    author.count += 1
    author.mediaCount += mediaItems.length
    author.likeCount += f.likeCount || 0
    author.cmtCount += f.cmtCount || 0
    authorMap.set(authorKey, author)
  }
  leftRef.value.updateFeedsStats({
    loaded: feeds.value.length,
    activeSourceKey: activeSource.value.key,
    activeSourceLabel: activeSourceTitle.value,
    mediaCount,
    imageCount,
    videoCount,
    cmtCount,
    likeCount,
    fwdCount,
    viewCount,
    mediaFeedCount,
    commentedFeedCount,
    likedFeedCount,
    viewedFeedCount,
    downloadableFeedCount,
    typeCounts,
    actionCounts,
    topAuthors: [...authorMap.values()].sort(
      (a, b) => b.count - a.count || b.mediaCount - a.mediaCount || b.likeCount - a.likeCount
    ),
    uniqueAuthorCount: authorMap.size,
    oldestTime: times.length ? Math.min(...times) : 0,
    latestTime: times.length ? Math.max(...times) : 0,
    sourceBadgeRows: sourceBadgeRows.value,
    ...(isFriendContext.value
      ? {
          totalViews: null,
          todayViews: null,
          blockedCount: null,
          albumBlocked: null,
          trend: [],
          recentVisitors: [],
          incomingVisitors: [],
          outgoingVisitors: [],
          incomingVisitorTotal: 0,
          outgoingVisitorTotal: 0,
          incomingVisitorLoaded: false,
          outgoingVisitorLoaded: false,
          incomingVisitorError: '',
          outgoingVisitorError: '',
          incomingVisitorHasMore: false,
          outgoingVisitorHasMore: false,
          visitorListLoading: false,
          visitorListError: '',
          loadMoreVisitors: null,
          visitorLoaded: false,
          visitorLoading: false,
          visitorError: '',
          retryVisitors: null
        }
      : {})
  })
}
watch(() => feeds.value.length, pushStats)
watch(activeKey, pushStats)

// 把访客 + 空间浏览推到 left sidebar（feeds-side 渲染）
const pushVisitorStats = () => {
  if (isFriendContext.value || !leftRef.value?.updateFeedsStats) return
  leftRef.value.updateFeedsStats({
    totalViews: visitor.totalViews,
    todayViews: visitor.todayViews,
    blockedCount: visitor.blockedCount,
    albumBlocked: visitor.albumBlocked,
    trend: visitor.trend,
    recentVisitors: visitor.recent,
    incomingVisitors: visitor.incoming,
    outgoingVisitors: visitor.outgoing,
    incomingVisitorTotal: visitor.incomingTotal,
    outgoingVisitorTotal: visitor.outgoingTotal,
    incomingVisitorLoaded: visitor.incomingLoaded,
    outgoingVisitorLoaded: visitor.outgoingLoaded,
    incomingVisitorError: visitor.incomingError,
    outgoingVisitorError: visitor.outgoingError,
    incomingVisitorHasMore: visitor.incomingPage < visitor.incomingTotalPages,
    outgoingVisitorHasMore: visitor.outgoingPage < visitor.outgoingTotalPages,
    visitorListLoading: visitor.listLoading,
    visitorListError: visitor.listError,
    loadMoreVisitors,
    visitorLoaded: visitor.loaded,
    visitorLoading: visitor.loading,
    visitorError: visitor.error,
    retryVisitors: fetchVisitor
  })
}

watch(
  leftRef,
  () => {
    pushStats()
    pushVisitorStats()
  },
  { flush: 'post' }
)

// ============= 评论 =============
const parseCommentsHtml = (html) => {
  if (!html) return []
  const doc = inertFragment(html)
  const items = [...doc.querySelectorAll('li.comments-item')]
  const extractCommentText = (node) => {
    const cloned = node.cloneNode(true)
    cloned.querySelectorAll('a.nickname, .comments-op, .comments-user').forEach((el) => el.remove())
    return htmlToPlainText(cloned).replace(/^[:：\s]+/, '')
  }
  const entries = items
    .map((li) => {
      const type = li.getAttribute('data-type')
      const tid = li.getAttribute('data-tid')
      const uin = li.getAttribute('data-uin') || ''
      const nick = li.getAttribute('data-nick') || ''
      const contentEl = li.querySelector('.comments-content') || li
      const replyTarget = type === 'replyroot' ? contentEl.querySelectorAll('a.nickname')[1] : null
      const targetUin =
        li.getAttribute('data-targetuin') ||
        (replyTarget?.getAttribute('href') || '').match(/user\.qzone\.qq\.com\/(\d+)/)?.[1] ||
        ''
      const targetNick =
        li.getAttribute('data-targetnick') || replyTarget?.textContent?.trim() || ''
      const extractedText = extractCommentText(contentEl)
      const text = replyTarget
        ? extractedText.replace(/^回复(?:\s+|[:：]\s*|$)/, '')
        : extractedText
      const timeText = li.querySelector('.comments-op .state, .state')?.textContent?.trim() || ''
      return {
        li,
        comment: {
          type,
          // 网页的 data-tid 可以在根评论与回复之间重复，不能单独用它去重。
          id: [type, tid, uin, timeText, text].join('\u001f'),
          uin,
          author: nick,
          text,
          time: timeText,
          publishedAt: Number(li.getAttribute('data-time') || li.getAttribute('data-abstime')) || 0,
          media: [...contentEl.querySelectorAll('img')]
            .filter((image) => !getEmojiCodeFromImg(image))
            .map((image) => ({ type: 'image', origin: toHttps(image.getAttribute('src')) }))
            .filter((image) => isImageUrl(image.origin)),
          targetUin,
          targetNick,
          responses: []
        }
      }
    })
    .filter(({ comment }) => comment.text || comment.author || comment.uin)
  const roots = []
  const rootByElement = new Map()
  let lastRoot = null
  for (const { li, comment } of entries) {
    let ancestor = li.parentElement?.closest('li.comments-item')
    let root = null
    while (ancestor) {
      root = rootByElement.get(ancestor) || root
      ancestor = ancestor.parentElement?.closest('li.comments-item')
    }
    if (!root && comment.type === 'replyroot') root = lastRoot
    if (root && comment.type === 'replyroot') {
      if (!comment.targetNick && !comment.targetUin) {
        comment.targetNick = root.author
        comment.targetUin = root.uin
      }
      root.responses.push(comment)
      rootByElement.set(li, root)
    } else {
      roots.push(comment)
      lastRoot = comment
      rootByElement.set(li, comment)
    }
  }
  return roots
}

// 列表 HTML 内嵌的评论已在 normalize 阶段解出（feed.inlineComments）。
const loadedComments = (feed) => {
  const slot = commentsByTid[commentKey(feed)]
  return slot?.comments?.length ? slot.comments : feed.inlineComments || []
}
const visibleComments = (feed) => {
  const slot = commentsByTid[commentKey(feed)]
  return slot?.open ? loadedComments(feed) : (feed.inlineComments || []).slice(0, 3)
}

const canExpandMore = (feed) =>
  feed?.commentsFetchable !== false &&
  (feed.isShare || canExpandFeedComments(feed, commentsByTid[commentKey(feed)]))

const isShuoshuoFeed = (feed) => Number(feed.appid) === 311 && /^[\w-]+$/.test(String(feed.tid))
const shouldLoadComments = (feed) =>
  feed?.commentsFetchable !== false &&
  (feed.isShare ||
    isShuoshuoFeed(feed) ||
    Number(feed.cmtCount) > 0 ||
    (feed.inlineComments || []).length > 0)

const feedResponseError = (result, fallback) => {
  const error = new Error(result?.message || fallback)
  if (result?.code !== undefined) error.code = result.code
  return error
}

// 分享列表中的评论数是固定占位值，按需请求独立的评论接口。
const loadShareComments = (feed, initial, auth, onPage, beforePage = () => {}) =>
  collectAllComments({
    initial,
    onPage,
    pageSize: 5,
    requestPage: async (start, num) => {
      await beforePage()
      const res = await window.QzoneAPI.getShareComments(
        { shareId: feed.shareId || feed.tid, author: feed.uin, start, num },
        auth
      )
      if (Number(res?.code) !== 0 || !Array.isArray(res.comments))
        throw feedResponseError(res, '分享评论暂不可读取')
      feed.cmtCount = Math.max(
        feed.cmtCount || 0,
        Number(res.total) || 0,
        start + res.comments.length
      )
      return { ...res, comments: normalizeShuoshuoComments(res.comments) }
    }
  })

const loadShuoshuoComments = async (feed, initial, authOption, onPage, beforePage = () => {}) => {
  return collectAllComments({
    initial,
    expected: feed.cmtCount,
    pageSize: 30,
    onPage,
    requestPage: async (start, num) => {
      const response = await retryPageRequest(
        async () => {
          await beforePage()
          const result = await window.QzoneAPI.getShuoshuoComments(
            {
              hostUin: feed.uin,
              tid: feed.tid,
              start,
              num
            },
            authOption
          )
          if (Number(result?.code) !== 0) throw feedResponseError(result, '评论加载失败')
          return result
        },
        { attempts: 2, delayMs: 350 }
      )
      return { ...response, comments: normalizeShuoshuoComments(response.comments) }
    }
  })
}

const loadHtmlFeedComments = async (feed, initial, authOption, onPage, beforePage = () => {}) => {
  const topicId = feed.topicId || `${feed.uin}_${feed.tid}__1`
  const pageSize = 50
  const expected = Math.max(0, Number(feed.cmtCount) || 0)
  let comments = mergeCommentRoots([], initial)
  let previousSignature = ''
  let stagnantPages = 0
  for (let page = 0; page < 1000; page += 1) {
    const response = await retryPageRequest(
      async () => {
        await beforePage()
        const result = await window.QzoneAPI.getFeedComments(
          {
            topicId,
            hostUin: feed.uin,
            feedsType: 8,
            start: page * pageSize,
            num: pageSize,
            sort: 1
          },
          authOption
        )
        if (Number(result?.code) !== 0) throw feedResponseError(result, '评论加载失败')
        return result
      },
      { attempts: 2, delayMs: 350 }
    )
    const parsed = parseCommentsHtml(response.feedsHtml)
    const signature = parsed.map((item) => item.id).join('\u001e')
    const before = countCommentTree(comments)
    comments = mergeCommentRoots(comments, parsed)
    if (
      page > 0 &&
      parsed.length &&
      signature === previousSignature &&
      countCommentTree(comments) === before
    ) {
      return { comments, complete: false }
    }
    onPage?.(comments)
    const enough =
      (expected === 0 || countCommentTree(comments) >= expected) &&
      areCommentRepliesComplete(comments)
    if (!parsed.length) {
      // 已看到的评论不应因第一次分页返回空白而被误判为已全部加载。
      return { comments, complete: enough && !(page === 0 && before > 0) }
    }
    if (parsed.length < pageSize && enough) return { comments, complete: true }
    stagnantPages = countCommentTree(comments) === before ? stagnantPages + 1 : 0
    if (stagnantPages >= 2) return { comments, complete: false }
    previousSignature = signature
  }
  return { comments, complete: false }
}

const expandMoreComments = async (feed) => {
  const key = commentKey(feed)
  if (!commentsByTid[key]) {
    commentsByTid[key] = reactive({
      loading: false,
      expanded: false,
      open: false,
      comments: [],
      error: ''
    })
  }
  const slot = commentsByTid[key]
  if (pendingComments.has(key)) return pendingComments.get(key)
  if (slot.expanded) return slot.comments?.length ? slot.comments : feed.inlineComments || []
  const task = (async () => {
    slot.loading = true
    slot.error = ''
    let comments = mergeCommentRoots(feed.inlineComments || [], slot.comments || [])
    const loadSeq = requestSeq.value
    try {
      const authOption =
        feed.uin && normalizeQzoneUin(feed.uin) !== selfUin.value
          ? { skipAuthCheck: true }
          : undefined
      let result
      if (feed.isShare) {
        result = await loadShareComments(feed, comments, authOption, (items) => {
          if (loadSeq === requestSeq.value) slot.comments = items
        })
      } else if (isShuoshuoFeed(feed)) {
        let usedHtmlFallback = false
        try {
          result = await loadShuoshuoComments(feed, comments, authOption, (items) => {
            if (loadSeq === requestSeq.value) slot.comments = items
          })
        } catch {
          usedHtmlFallback = true
          // 主分页可能在后续页失败；保留前面已取得的评论再尝试官网 HTML 入口。
          const visible = mergeCommentRoots(comments, slot.comments || [])
          result = await loadHtmlFeedComments(feed, visible, authOption, (items) => {
            if (loadSeq === requestSeq.value) slot.comments = items
          })
        }
        if (
          !usedHtmlFallback &&
          (!result.complete || countCommentTree(result.comments) < Number(feed.cmtCount || 0))
        ) {
          result = await loadHtmlFeedComments(feed, result.comments, authOption, (items) => {
            if (loadSeq === requestSeq.value) slot.comments = items
          })
        }
      } else {
        result = await loadHtmlFeedComments(feed, comments, authOption, (items) => {
          if (loadSeq === requestSeq.value) slot.comments = items
        })
      }
      if (loadSeq !== requestSeq.value) return comments
      comments = result.comments
      slot.comments = comments
      slot.expanded = result.complete
      if (!result.complete) slot.error = '还有评论暂时无法显示'
    } catch (error) {
      if (loadSeq === requestSeq.value) {
        slot.comments = slot.comments?.length ? slot.comments : comments
        slot.expanded = false
        slot.error = `${interactionFailureHint('评论', error, {
          friendMode: isFriendContext.value
        })}，请重试`
      }
    } finally {
      if (loadSeq === requestSeq.value) slot.loading = false
    }
    return slot.comments
  })()
  pendingComments.set(key, task)
  return task.finally(() => {
    if (pendingComments.get(key) === task) pendingComments.delete(key)
  })
}

const collapseComments = (feed) => {
  const key = commentKey(feed)
  if (commentsByTid[key]) commentsByTid[key].open = false
}

const toggleComments = async (feed) => {
  const key = commentKey(feed)
  if (!commentsByTid[key]) {
    commentsByTid[key] = reactive({
      loading: false,
      expanded: false,
      open: false,
      comments: [],
      error: ''
    })
  }
  const slot = commentsByTid[key]
  if (slot.loading) return
  if (!slot.open) {
    slot.open = true
  } else if (slot.expanded || !shouldLoadComments(feed)) {
    slot.open = false
    return
  }
  if (!slot.expanded && shouldLoadComments(feed)) await expandMoreComments(feed)
  else slot.expanded = true
}

const onCommentAuthorClick = (target) => {
  if (target?.uin) openQzoneProfile(target)
}

// ============= 完整内容提取 =============
const isFeedCopying = (tid) => copyingFeedIds.value.has(tid)
const setFeedCopying = (tid, copying) => {
  const next = new Set(copyingFeedIds.value)
  if (copying) next.add(tid)
  else next.delete(tid)
  copyingFeedIds.value = next
}

const copyFeedContent = async (feed) => {
  if (!feed || isFeedCopying(feed.tid)) return
  setFeedCopying(feed.tid, true)
  try {
    if (feed.likeListComplete === false && feed.likerFetchable === false) {
      throw new Error('还有点赞者暂时无法显示，当前内容不能作为完整记录复制')
    }
    if (feed.commentsComplete === false && feed.commentsFetchable === false) {
      throw new Error('还有评论或回复暂时无法显示，当前内容不能作为完整记录复制')
    }
    if (Number(feed.likeCount) > 0 && !(await ensureLikers(feed, true))) {
      throw new Error('点赞者暂时无法全部加载，请重试后复制')
    }
    let comments = loadedComments(feed)
    if (shouldLoadComments(feed) && !commentsByTid[commentKey(feed)]?.expanded) {
      comments = await expandMoreComments(feed)
      if (!commentsByTid[commentKey(feed)]?.expanded) {
        throw new Error('评论暂时无法全部加载，请重试后复制')
      }
    }
    const text = buildFeedExportText(feed, comments)
    await navigator.clipboard.writeText(text)
    const extracted = countFeedComments(comments)
    ElMessage.success(`已复制完整动态（${feed.media.length} 个媒体，${extracted} 条评论与回复）`)
  } catch (e) {
    console.error('[FeedsModule] 复制完整动态失败', e)
    ElMessage.error(`复制失败：${e.message || e}`)
  } finally {
    setFeedCopying(feed.tid, false)
  }
}

// ============= 下载 =============
const collectHomeArchiveSection = async ({
  hostUin,
  friendMode,
  ownerName,
  signal,
  onProgress,
  beforePage
}) => {
  const auth = { skipAuthCheck: friendMode, background: true }
  let result = { feeds: [], complete: false, warnings: [] }
  try {
    result = await collectHomeArchive({
      load: async (page) => {
        await beforePage()
        return window.QzoneAPI.getHomeFeeds({ hostUin, ...page }, auth)
      },
      delayMs: 0,
      normalize: (raw) => (isJunk(raw) ? null : normalize(raw, { sourceKey: 'home' })),
      signal,
      onProgress
    })
  } catch (error) {
    signal.throwIfAborted()
    result.warnings.push(`主页动态：${error.message || '暂未读取完整'}`)
  }
  try {
    const history = await collectShuoshuoArchive({
      load: async (page) => {
        await beforePage()
        return window.QzoneAPI.getShuoshuo({ targetUin: hostUin, ...page }, auth)
      },
      delayMs: 0,
      normalize: (raw) => ({
        ...normalizeShuoshuo(raw, { sourceKey: 'home', hostUin, fallbackName: ownerName }),
        archiveNeedsDetail: Boolean(Number(raw.has_more_con)),
        archivePostId: raw.tid
      }),
      signal,
      onProgress: ({ count }) => onProgress({ count: result.feeds.length + count })
    })
    const warnings = await expandArchiveLongText(history.feeds, {
      signal,
      load: async (tid) => {
        await beforePage()
        return window.QzoneAPI.getShuoshuoDetail({ targetUin: hostUin, tid }, auth)
      }
    })
    result.feeds = mergeArchiveFeeds(result.feeds, history.feeds)
    result.complete = result.complete && history.complete && !warnings.length
    result.warnings.push(...history.warnings, ...warnings)
  } catch (error) {
    signal.throwIfAborted()
    result.complete = false
    result.warnings.push(`历史说说：${error.message || '暂未读取完整'}`)
  }
  return result
}

const archiveSpaceContent = async ({
  scope,
  keys,
  limits = {},
  contentOptions,
  includeProfile = false
}) => {
  if (archiving.value) return
  const include = normalizeArchiveContent(contentOptions)
  const interactionLabel =
    include.comments && include.likes
      ? '评论与点赞'
      : include.comments
        ? '评论与回复'
        : include.likes
          ? '点赞名单'
          : ''
  const hostUin = activeHostUin.value
  const friendMode = isFriendContext.value
  const available = archiveSourceOptions({ friendMode })
  const chosen = keys
    .map((key) => available.find((source) => source.key === key))
    .filter(Boolean)
    .map((source) => ({
      ...source,
      maxItems: scope === 'loaded' ? 0 : archiveReadLimit(source.key, limits[source.key])
    }))
  if (!chosen.length) return
  const activeLabelAtStart = activeSourceTitle.value
  const loaded = JSON.parse(
    JSON.stringify(
      feeds.value.map((feed) => ({
        ...feed,
        actionIcon: undefined,
        likers: allLikers(feed),
        likeCount: likeTotal(feed),
        inlineComments: commentsByTid[commentKey(feed)]?.comments || feed.inlineComments
      }))
    )
  )
  const accountUin = selfUin.value
  const excludedContent = excludedArchiveContent(include)
  const rangeLabel =
    scope === 'loaded'
      ? `${activeLabelAtStart} · 开始时已加载 ${loaded.length} 条`
      : chosen
          .map(
            (source) =>
              `${source.label} · ${source.maxItems ? `最多 ${source.maxItems} 条` : '全部可见记录'}`
          )
          .join('；')
  const task = archiveStore.begin({
    accountUin,
    label: friendMode ? '好友空间' : '我的空间',
    rangeLabel:
      rangeLabel + (excludedContent.length ? `；未选择：${excludedContent.join('、')}` : ''),
    sections: chosen,
    scope,
    contentOptions: include,
    isCurrent: () => selfUin.value === accountUin
  })
  if (!task) return
  const checkReading = () => {
    task.check()
    if (task.shouldStop()) throw new Error('已停止继续读取')
  }
  const jobSources = createSources({
    hostUin,
    friendMode,
    favorite: 0,
    background: true,
    beforeRequest: checkReading,
    onRead: (method, params) => {
      if (method === 'getLastYearFeeds')
        task.update({ stage: `正在读取 ${params.year} 年的那年今日` })
    }
  })
  const sections = []
  let ownerName = friendMode ? '' : userStore.userInfo?.nick || userStore.userInfo?.nickname || ''
  let ownerFields = []
  let archiveIntro =
    includeProfile && scope === 'loaded' && keys.includes('messageBoard') ? boardIntro.value : ''
  const beforePage = async () => {
    checkReading()
    await new Promise((resolve) => setTimeout(resolve, 180))
    checkReading()
  }
  try {
    try {
      const card = await window.QzoneAPI.getPersonalCard(
        { targetUin: hostUin },
        { skipAuthCheck: friendMode, background: true }
      )
      const data = card?.data || card || {}
      ownerName = data.nickname || data.nick || ownerName
      if (includeProfile) ownerFields = archiveProfileFields(data)
    } catch {
      task.check()
    }
    for (const definition of chosen) {
      if (task.shouldStop()) break
      await beforePage()
      const source =
        definition.key === 'friendShares'
          ? {
              ...jobSources.find((item) => item.key === 'share'),
              key: 'friendShares',
              initialPager: () => ({ page: 1, friends: true, type: 0 })
            }
          : jobSources.find((item) => item.key === definition.key)
      if (!source) continue
      task.update({ stage: `正在读取${definition.label}` })
      task.updateSection(definition.key, { state: 'reading' })
      const previousCount = sections.reduce((sum, section) => sum + section.feeds.length, 0)
      const onProgress = ({ count, pages, total, retrying, warnings }) => {
        task.update({ count: previousCount + count })
        if (retrying) task.update({ stage: `QQ 空间暂时繁忙，正在重试${definition.label}` })
        else if (source.key !== 'lastYear')
          task.update({ stage: `正在读取${definition.label}${pages ? ` · 第 ${pages} 页` : ''}` })
        task.updateSection(definition.key, {
          count,
          phase: 'records',
          processed: count,
          ...(total !== undefined ? { total } : {}),
          ...(warnings ? { warnings } : {})
        })
      }
      let section
      if (scope === 'loaded') {
        section = {
          key: source.key,
          label: scope === 'loaded' ? activeLabelAtStart : definition.label,
          scope: 'loaded',
          feeds: loaded,
          complete: true,
          warnings: []
        }
      } else if (source.key === 'home') {
        section = {
          key: 'home',
          label: definition.label,
          scope: 'history',
          ...(await collectHomeArchiveSection({
            hostUin,
            friendMode,
            ownerName,
            beforePage,
            signal: task.signal,
            onProgress
          }))
        }
      } else {
        const initialPager = {
          ...source.initialPager(),
          ...(source.key === 'fav' ? { type: 0 } : {})
        }
        section = await collectArchiveSection({
          key: source.key,
          label: definition.label,
          scope: 'history',
          maxItems: definition.maxItems,
          initialPager,
          delayMs: 0,
          signal: task.signal,
          onProgress,
          load: async (pager) => {
            await beforePage()
            const response = await source.load(pager)
            if (source.kind === 'interaction') return response
            if (includeProfile && source.key === 'messageBoard' && !archiveIntro)
              archiveIntro = readBoardIntro(response.authorInfo)
            return archivePageResult(source.key, response, pager, {
              pageSize: PAGE_SIZE,
              minYear: LAST_YEAR_MIN
            })
          },
          normalize: (raw, meta) => {
            if (source.kind === 'interaction') return raw
            if (source.kind === 'messageBoard') return normalizeMessageBoard(raw, meta)
            if (source.kind === 'blog')
              return normalizeBlogRecord(raw, { hostUin, name: ownerName, avatarUrl, formatTime })
            if (source.key === 'share' || source.key === 'friendShares') return raw
            if (source.key === 'fav') return normalizeFav(raw)
            if (source.kind === 'shuoshuo')
              return normalizeShuoshuo(raw, {
                sourceKey: source.key,
                hostUin,
                fallbackName: ownerName
              })
            if (
              ['friend', 'special'].includes(source.key) &&
              normalizeQzoneUin(raw?.uin) === accountUin
            )
              return null
            return isJunk(raw) && !(source.key === 'lastYear' && raw?.html)
              ? null
              : normalize(raw, { sourceKey: source.key })
          },
          mergePage: source.kind === 'interaction' ? mergeInteractionFeeds : undefined,
          merge: (previous, incoming) =>
            previous?.replies
              ? { ...incoming, replies: mergeCommentRoots(previous.replies, incoming.replies) }
              : incoming
        })
      }
      section.interactionsComplete = false
      sections.push(section)
      task.updateSection(definition.key, { warnings: [...section.warnings] })
      onProgress({ count: section.feeds.length })
      task.updateSection(definition.key, {
        phase: 'details',
        processed: 0,
        total: section.feeds.length
      })
      for (const [index, feed] of section.feeds.entries()) {
        task.check()
        if (source.kind === 'messageBoard') {
          const document = parseArchiveDocument(messageArchiveMarkup(feed.archiveMarkup), {
            fragment: true
          })
          const unavailable = !feed.uin && !document.text && !document.media.length
          feed.archiveDocument = {
            kind: 'messageBoard',
            complete: (document.complete || !include.media) && !unavailable,
            blocks: document.blocks,
            unavailableReason: unavailable
              ? '官方未返回这条留言的正文，当前账号可能无权查看。已保留可见楼层和时间。'
              : ''
          }
          feed.contentText = document.text
          feed.media = document.media
          feed.inlineComments = (feed.replies || []).map((reply) => ({
            ...reply,
            targetNick: reply.targetName,
            responses: reply.responses || []
          }))
          feed.commentsFetchable = false
          feed.commentsComplete = true
          feed.likerFetchable = false
          feed.likeListComplete = true
          if ((!document.complete && include.media) || unavailable) {
            section.complete = false
            section.warnings.push(
              unavailable
                ? `第 ${feed.floor || index + 1} 楼留言未返回可见正文，已保留楼层和时间。`
                : `第 ${feed.floor || index + 1} 楼留言包含暂不能离线保存的外部内容，已保留其他内容。`
            )
          }
        } else if (source.kind === 'blog') {
          if (task.shouldStop()) {
            section.complete = false
            section.warnings.push('已停止继续读取日志全文，保留可读取的正文或摘要。')
            break
          }
          task.update({ stage: `正在读取日志全文 ${index + 1}/${section.feeds.length}` })
          try {
            await beforePage()
            const detail = await window.QzoneAPI.getBlogDetail(
              { hostUin, blogId: feed.archivePostId },
              { skipAuthCheck: friendMode, background: true }
            )
            if (Number(detail?.code) !== 0) throw new Error(detail?.message || '正文暂不可读取')
            const document = parseArchiveDocument(detail.html, { fragment: detail.fragment })
            feed.archiveDocument = {
              ...feed.archiveDocument,
              kind: 'blog',
              complete: document.complete || !include.media,
              blocks: document.blocks
            }
            feed.contentText = document.text
            feed.media = document.media
            if (!document.complete && include.media) throw new Error('包含暂不能离线保存的外部媒体')
          } catch (error) {
            task.check()
            section.complete = false
            section.warnings.push(
              `日志《${feed.archiveDocument?.title || '未命名日志'}》：${error.message || '全文未读取完整'}。已保留可读取部分。`
            )
          }
          feed.likeUnikey = `http://user.qzone.qq.com/${hostUin}/blog/${feed.archivePostId}`
          feed.likerFetchable = true
          feed.commentsFetchable = true
          feed.topicId = `${hostUin}_${feed.archivePostId}`
        } else if (source.key === 'scheduled') {
          feed.commentsFetchable = false
          feed.commentsComplete = true
          feed.likerFetchable = false
          feed.likeListComplete = true
        }
        task.updateSection(definition.key, { processed: index + 1 })
      }
      task.updateSection(definition.key, {
        phase: interactionLabel ? 'interactions' : 'details',
        detailLabel: interactionLabel || '整理记录',
        processed: 0,
        total: section.feeds.length
      })
      const interactions = await collectArchiveInteractions(section.feeds, {
        signal: task.signal,
        contentOptions: include,
        shouldStop: task.shouldStop,
        onProgress: ({ count, total }) => {
          task.update({
            stage: interactionLabel
              ? `正在读取${definition.label}的${interactionLabel} ${count}/${total}`
              : `正在整理${definition.label} ${count}/${total}`
          })
          task.updateSection(definition.key, { processed: count, total })
        },
        readLikers: (feed, initial, onPage) =>
          collectAllLikers({
            initial,
            expected: feed.likeCount,
            refreshInitial: true,
            onPage,
            requestPage: async (cursor) => {
              return fetchLikerPage({ ...feed, tid: feed.archivePostId || feed.tid }, cursor, {
                beforeRequest: beforePage,
                auth: {
                  skipAuthCheck: normalizeQzoneUin(feed.uin) !== accountUin,
                  background: true
                }
              })
            }
          }),
        readComments: async (feed, initial, onPage) => {
          const auth = {
            skipAuthCheck: normalizeQzoneUin(feed.uin) !== accountUin,
            background: true
          }
          const postId = feed.archivePostId || feed.tid
          if (feed.isShare) return loadShareComments(feed, initial, auth, onPage, beforePage)
          if (feed.isBlog) {
            let contentComplete = true
            const result = await collectAllComments({
              initial,
              expected: feed.cmtCount,
              onPage,
              pageSize: 50,
              requestPage: async (start, num) => {
                await beforePage()
                const response = await window.QzoneAPI.getBlogComments(
                  { hostUin, blogId: postId, start, num },
                  auth
                )
                if (response?.valid === false) throw new Error('日志评论未读取完整')
                const page = normalizeArchiveBlogComments(response.comments, formatTime, {
                  includeMedia: include.media
                })
                contentComplete &&= page.complete
                return {
                  ...response,
                  comments: page.comments
                }
              }
            })
            return { ...result, complete: result.complete && contentComplete }
          }
          let current = initial
          const update = (items) => {
            current = items
            onPage(items)
          }
          if (Number(feed.appid) === 311 && /^[\w-]+$/.test(String(postId))) {
            try {
              const result = await loadShuoshuoComments(
                { ...feed, tid: postId },
                current,
                auth,
                update,
                beforePage
              )
              if (result.complete) return result
              current = result.comments
            } catch {
              task.check()
            }
          }
          return loadHtmlFeedComments(feed, current, auth, update, beforePage)
        }
      })
      section.interactionsComplete = interactions.complete
      section.warnings.push(...interactions.warnings)
      task.update({
        count: sections.reduce((sum, item) => sum + item.feeds.length, 0),
        completedSections: sections.length
      })
      task.updateSection(definition.key, {
        state: section.complete && interactions.complete ? 'done' : 'partial',
        phase: 'done',
        warnings: [...section.warnings]
      })
    }
  } catch (error) {
    if (task.signal.aborted) return
    if (!sections.some((section) => section.feeds.length)) {
      if (task.shouldStop()) archiveStore.finishEmpty(task)
      else archiveStore.fail(task, error)
      return
    }
    const current = sections[sections.length - 1]
    current.complete = false
    current.warnings.push(error.message || '后续内容暂未读取完整，已保留可读取部分。')
  }
  if (task.signal.aborted) return
  try {
    task.check()
    if (task.shouldStop() && !sections.some((section) => section.feeds.length)) {
      archiveStore.finishEmpty(task)
      return
    }
    for (const definition of chosen) {
      if (sections.some((section) => section.key === definition.key)) continue
      sections.push({
        ...definition,
        scope: scope === 'history' && definition.maxItems ? 'limited' : scope,
        feeds: [],
        complete: false,
        interactionsComplete: false,
        warnings: [`${definition.label}尚未继续读取，已保存其他可读取内容。`]
      })
    }
    if (task.shouldStop()) {
      const current = sections.find(
        (section) =>
          section.key === archiveStore.job.sections.find((item) => item.state === 'reading')?.key
      )
      if (current) current.complete = false
    }
    const warnings = [...new Set(sections.flatMap((section) => section.warnings))]
    if (task.shouldStop()) warnings.push('已按要求停止继续读取，本次仅保存已获取的内容。')
    const complete =
      !task.shouldStop() &&
      sections.every((section) => section.complete && section.interactionsComplete)
    if (!ownerName && sections.some((section) => section.key === 'home'))
      ownerName =
        sections
          .find((section) => section.key === 'home')
          .feeds.find((feed) => normalizeQzoneUin(feed.uin) === hostUin)?.name || ''
    const payload = {
      title: friendMode ? '好友空间' : '我的空间',
      contentOptions: include,
      ownerName: ownerName || hostUin,
      ownerUin: hostUin,
      ownerAvatar: avatarUrl(hostUin),
      ownerFields: archiveIntro
        ? [...ownerFields, { label: '主人寄语', value: archiveIntro }]
        : ownerFields,
      ownerDescription: ownerFields.find((field) => field.label === '签名')?.value || '',
      complete,
      interactionsComplete: sections.every((section) => section.interactionsComplete),
      warnings,
      sections: sections.map(
        ({ key, label, scope, maxItems, complete, interactionsComplete, total, warnings }) => ({
          key,
          label,
          scope,
          maxItems,
          complete: complete && interactionsComplete,
          total,
          warnings
        })
      ),
      feeds: sections.flatMap((section) => archiveSectionPayload(section, feedArchivePayload))
    }
    await archiveStore.save(task, payload)
  } catch (error) {
    if (!task.signal.aborted) archiveStore.fail(task, error)
  }
}

const isFeedDownloading = (tid) => downloadingFeedIds.value.has(tid)
const setFeedDownloading = (tid, downloading) => {
  const next = new Set(downloadingFeedIds.value)
  if (downloading) next.add(tid)
  else next.delete(tid)
  downloadingFeedIds.value = next
}
const buildFeedDownloadPayload = (feed) => ({
  skey: feed.tid,
  time: feed.abstime,
  desc: normalizePlainText(feed.contentText || feed.contentHtml || ''),
  authorName: feed.name || '',
  authorUin: normalizeQzoneUin(feed.uin),
  albumId: '',
  albumName: `${activeSource.value.label}/${feed.name || feed.uin || '动态'}`,
  sourceKey: feed.isFav ? 'fav' : activeKey.value,
  referer: feed.isFav
    ? `https://user.qzone.qq.com/${selfUin.value}/myhome/favorite`
    : `https://user.qzone.qq.com/${normalizeQzoneUin(feed.uin) || selfUin.value}`,
  photos: feed.media.map((media, index) => {
    const isVideo = isVideoMedia(media)
    const url = isVideo
      ? resolveVideoDownloadSource(media)
      : media.origin || media.url || media.thumb
    return {
      id: media.id || `${feed.tid}_${index}`,
      name: media.name || `${media.type === 'video' ? 'video' : 'photo'}_${index + 1}`,
      url,
      raw: url,
      pre: isVideo
        ? media.thumb || media.pre || media.cover || ''
        : media.thumb || media.origin || media.url,
      is_video: isVideo,
      picKey: media.picKey || media.lloc || '',
      albumId: media.albumId || '',
      ownerUin: media.ownerUin || '',
      modifytime: media.modifytime || feed.abstime || 0,
      sourceKey: feed.isFav ? 'fav' : activeKey.value
    }
  })
})
const addFeedDownloadTasks = async (feedList, batch = null) => {
  const groups = new Map()
  feedList.forEach((feed) => {
    if (!feed.media?.length) return
    const ownerUin = normalizeQzoneUin(feed.uin)
    const friendUin = ownerUin && ownerUin !== selfUin.value ? ownerUin : ''
    if (!groups.has(friendUin)) groups.set(friendUin, [])
    groups.get(friendUin).push(buildFeedDownloadPayload(feed))
  })

  const taskIds = []
  for (const [friendUin, feedsPayload] of groups.entries()) {
    const result = await window.QzoneAPI.download.addFeeds({
      feeds: feedsPayload,
      uin: selfUin.value,
      friendUin: friendUin || null,
      batch
    })
    taskIds.push(...batchTaskIds(result))
  }
  return taskIds
}

const downloadAll = async () => {
  if (downloadingAll.value) return
  const batch = filteredFeeds.value.filter((feed) => feed.media?.length)
  if (!batch.length) {
    ElMessage.warning('当前没有可下载的图片')
    return
  }
  const downloadBatch = await openDownloadBatchOptions({
    label: `${activeSource.value.label}动态`,
    sourceType: 'feeds'
  })
  if (!downloadBatch) return
  downloadingAll.value = true
  try {
    const ids = await addFeedDownloadTasks(batch, downloadBatch)
    const summary = await finishDownloadBatch(downloadBatch)
    if (!ids.length) {
      ElMessage.warning(`所选日期没有匹配内容，共检查 ${summary?.scanned || 0} 项`)
      return
    }
    ElMessage.success(batchSummaryText(summary, ids.length))
  } catch (e) {
    await finishDownloadBatch(downloadBatch, true).catch(() => null)
    console.error('[FeedsModule] 批量下载失败', e)
    ElMessage.error(`批量下载失败：${e.message || e}`)
  } finally {
    downloadingAll.value = false
  }
}

const downloadFeed = async (feed) => {
  if (!feed?.media?.length || isFeedDownloading(feed.tid)) return
  setFeedDownloading(feed.tid, true)
  try {
    const ids = await addFeedDownloadTasks([feed])
    ElMessage.success(`已添加 ${ids?.length || 0} 个下载任务`)
  } catch (e) {
    console.error('[FeedsModule] 下载失败', e)
    ElMessage.error(`下载失败：${e.message || e}`)
  } finally {
    setFeedDownloading(feed.tid, false)
  }
}

const downloadPreviewItem = async (item) => {
  const feed = item?._feed
  const media = item?._media
  if (!feed || !media) {
    throw new Error('当前媒体暂时无法下载')
  }
  const ids = await addFeedDownloadTasks([{ ...feed, media: [media] }])
  if (!ids.length) {
    throw new Error('当前媒体缺少可用的下载地址')
  }
}

// ============= 翻页 / 预览 =============
const resetFeedRuntime = (source) => {
  requestSeq.value += 1
  feeds.value = []
  messageBoardRawRecords.value = []
  messageBoardTotal.value = 0
  messageAudit.count = 0
  messageAudit.enabled = false
  favoriteTotal.value = 0
  Object.keys(favoriteTypeCounts).forEach((key) => delete favoriteTypeCounts[key])
  blogTotal.value = 0
  blogCategory.value = ''
  blogMonth.value = ''
  boardIntro.value = ''
  pager.value = source.initialPager()
  hasMore.value = true
  loadFailureState.value = null
  emptyDescriptionOverride.value = ''
  interactionOriginal.value = null
  interactionPartialState.value = null
  loadRetryAfter.value = 0
  notifiedLoadErrors.clear()
  pageGuard.reset()
  loading.value = false
  loadingMore.value = false
  brokenThumbs.clear()
  Object.keys(thumbRetryIndexes).forEach((key) => delete thumbRetryIndexes[key])
  Object.keys(likesExpandedByTid).forEach((key) => delete likesExpandedByTid[key])
  Object.keys(likesShownByTid).forEach((key) => delete likesShownByTid[key])
  Object.keys(likersByKey).forEach((key) => delete likersByKey[key])
  pendingLikers.clear()
  Object.keys(commentsByTid).forEach((key) => delete commentsByTid[key])
  pendingComments.clear()
  Object.keys(messageRepliesExpanded).forEach((key) => delete messageRepliesExpanded[key])
  pushStats()
}

const notifyLoadErrorOnce = (source, state) => {
  const key = `${source.key}:${activeHostUin.value || ''}:${state.reason}:${state.description}`
  if (notifiedLoadErrors.has(key)) return
  notifiedLoadErrors.add(key)
  ElMessage({
    type: state.status === CONTENT_LOAD_STATUS.FORBIDDEN ? 'warning' : 'error',
    message: `${source.label}：${state.description}`,
    grouping: true
  })
}

const handleLoadFailure = (source, failure, pageKey = '') => {
  const state = classifyContentLoadFailure(failure || '响应异常', {
    label: source.label,
    friendMode: isFriendContext.value
  })
  loadFailureState.value = state
  notifyLoadErrorOnce(source, state)
  if (!state.retryable) {
    hasMore.value = false
    return false
  }
  if (pageKey) {
    pageGuard.fail(pageKey)
  }
  loadRetryAfter.value = Date.now() + 3000
  return false
}

const loadPage = async ({ reset = false } = {}) => {
  const source = activeSource.value
  if (reset) {
    resetFeedRuntime(source)
  }
  if (loading.value || loadingMore.value) return
  if (!hasMore.value) return
  if (loadRetryAfter.value && Date.now() < loadRetryAfter.value && feeds.value.length === 0)
    return false
  const loadId = requestSeq.value
  const loadContext = `${source.key}:${activeHostUin.value || ''}`
  const pageKey = `${loadContext}:${JSON.stringify(pager.value)}`
  if (!pageGuard.canLoad(pageKey)) return false
  const isCurrentLoad = () =>
    loadId === requestSeq.value &&
    loadContext === `${activeSource.value?.key || ''}:${activeHostUin.value || ''}`

  if (feeds.value.length === 0) loading.value = true
  else loadingMore.value = true

  try {
    const res = await source.load(pager.value, isCurrentLoad)
    if (!isCurrentLoad()) return
    if (source.kind === 'interaction' && res?.pager) {
      pager.value = res.pager
      hasMore.value = res.hasMore
      interactionPartialState.value = res.warnings?.length
        ? { description: res.warnings.join('，'), retryable: true }
        : null
    }
    const ok = Number(res?.code ?? 0) === 0
    if (!res || !ok) {
      if (source.kind === 'interaction' && res?.pager && feeds.value.length) {
        loadFailureState.value = null
        return false
      }
      return handleLoadFailure(source, res || { message: 'QQ 空间响应异常' }, pageKey)
    }
    loadFailureState.value = null
    emptyDescriptionOverride.value = String(res.emptyDescription || '')
    loadRetryAfter.value = 0
    pageGuard.succeed()
    if (source.kind === 'interaction') {
      feeds.value = mergeInteractionFeeds(feeds.value, res.feeds)
    } else if (source.kind === 'shuoshuo') {
      const msgList = Array.isArray(res.msglist) ? res.msglist : []
      appendUniqueFeeds(msgList.map(normalizeShuoshuo))
      const previousPos = Number(pager.value.pos || 0)
      pager.value = {
        ...pager.value,
        pos: previousPos + msgList.length,
        total: Number(res.total) || pager.value.total || 0
      }
      hasMore.value = shouldContinuePagination({
        serverHasMore: res.hasMore,
        cursorMoved: Number(pager.value.pos) > previousPos,
        itemCount: msgList.length,
        pageSize: PAGE_SIZE,
        nextOffset: pager.value.pos,
        total: Number(res.total) || 0
      })
    } else if (source.kind === 'messageBoard') {
      const comments = Array.isArray(res.comments) ? res.comments : []
      const previousStart = Number(pager.value.start || 0)
      const start = Number(res.start ?? previousStart)
      messageBoardTotal.value = Number(res.total) || messageBoardTotal.value || comments.length
      if (!start) boardIntro.value = readBoardIntro(res.authorInfo)
      messageAudit.count = Number(res.auditNum) || 0
      messageAudit.enabled = !!res.auditON
      const previousSnapshot = JSON.stringify(messageBoardRawRecords.value)
      messageBoardRawRecords.value = mergeMessageBoardPages(
        messageBoardRawRecords.value,
        comments.map((item, index) => ({
          ...item,
          __pageStart: start,
          __pageIndex: index
        }))
      )
      feeds.value = messageBoardRawRecords.value.map((item) =>
        normalizeMessageBoard(item, {
          index: item.__pageIndex,
          start: item.__pageStart,
          total: messageBoardTotal.value
        })
      )
      const pageProgressed = JSON.stringify(messageBoardRawRecords.value) !== previousSnapshot
      pager.value = {
        ...pager.value,
        start: start + comments.length,
        total: messageBoardTotal.value
      }
      hasMore.value = shouldContinuePagination({
        serverHasMore: res.hasMore,
        cursorMoved: Number(pager.value.start) > previousStart && pageProgressed,
        itemCount: comments.length,
        pageSize: PAGE_SIZE,
        nextOffset: pager.value.start,
        total: messageBoardTotal.value
      })
    } else if (source.kind === 'blog') {
      const blogs = Array.isArray(res.blogs) ? res.blogs : []
      const previousPos = Number(pager.value.pos || 0)
      appendUniqueFeeds(
        blogs.map((item) =>
          normalizeBlogRecord(item, {
            hostUin: activeHostUin.value,
            name: isFriendContext.value ? '' : userStore.userInfo?.nick,
            avatarUrl,
            formatTime
          })
        )
      )
      blogTotal.value = Math.max(Number(res.total) || 0, feeds.value.length)
      pager.value = {
        ...pager.value,
        pos: previousPos + blogs.length,
        total: blogTotal.value
      }
      hasMore.value = shouldContinuePagination({
        serverHasMore: res.hasMore,
        cursorMoved: Number(pager.value.pos) > previousPos,
        itemCount: blogs.length,
        pageSize: Number(pager.value.num) || 15,
        nextOffset: pager.value.pos,
        total: blogTotal.value
      })
    } else if (source.key === 'share') {
      appendUniqueFeeds(res.feeds)
      pager.value = res.pager || pager.value
      hasMore.value = res.hasMore
    } else if (source.key === 'fav') {
      // 收藏：fav_list 结构不同，单独 normalize
      const favList = res.favList || []
      appendUniqueFeeds(favList.map(normalizeFav))
      favoriteTotal.value = Math.max(Number(res.total) || 0, feeds.value.length)
      Object.assign(
        favoriteTypeCounts,
        normalizeFavoriteTypeCounts(res.typeCounts, favoriteTotal.value)
      )
      const previousStart = Number(pager.value.start || 0)
      pager.value = {
        ...pager.value,
        start: previousStart + favList.length
      }
      hasMore.value = shouldContinuePagination({
        cursorMoved: Number(pager.value.start) > previousStart,
        itemCount: favList.length,
        pageSize: PAGE_SIZE,
        nextOffset: pager.value.start,
        total: res.total
      })
    } else {
      const previousPager = { ...pager.value }
      const rawList = res.feeds || []
      // 「与我相关」/「那年今日」里包含自己，不能像好友动态那样过滤 selfUin
      const currentSelfUin = selfUin.value
      const filterSelf = source.key === 'friend' || source.key === 'special'
      const realFeeds = rawList.filter((f) => {
        if (isJunk(f) && !(source.key === 'lastYear' && f?.html)) return false
        if (filterSelf && normalizeQzoneUin(f?.uin) === currentSelfUin) return false
        return true
      })
      appendUniqueFeeds(realFeeds.map(normalize))
      if (res.pager) pager.value = { ...pager.value, ...res.pager }
      if (source.key === 'lastYear') {
        const currentYear = Number(
          res.pager?.year || previousPager.year || new Date().getFullYear() - 1
        )
        pager.value = {
          ...pager.value,
          year: res.hasMore ? currentYear : currentYear - 1,
          count: res.hasMore ? (previousPager.count || PAGE_SIZE) + PAGE_SIZE : PAGE_SIZE
        }
      }
      const pagerMoved = JSON.stringify(pager.value) !== JSON.stringify(previousPager)
      hasMore.value =
        source.key === 'lastYear'
          ? res.hasMore
            ? pagerMoved
            : Number(pager.value.year) >= LAST_YEAR_MIN
          : shouldContinuePagination({
              serverHasMore: res.hasMore,
              // feeds3_html_more keeps advancing its official cursor even when
              // hasMoreFeeds is false. The web UI stops early, but requesting
              // that returned cursor continues to yield older feed pages.
              continueOnCursorProgress: source.key === 'friend' || source.key === 'special',
              cursorMoved: pagerMoved,
              itemCount: rawList.length,
              pageSize: PAGE_SIZE
            })
    }
  } catch (e) {
    if (isCurrentLoad()) {
      console.error('[FeedsModule] 加载失败', e)
      return handleLoadFailure(source, e, pageKey)
    }
  } finally {
    if (isCurrentLoad()) {
      loading.value = false
      loadingMore.value = false
    }
  }
  return true
}

// 切换分类：清空当前列表 + 重置 pager + 拉新数据
const updateSourceOverflow = () => {
  const el = sourcesRef.value
  if (!el) return
  const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth)
  sourceScrollState.overflowing = maxScrollLeft > 1
  sourceScrollState.canScrollLeft = el.scrollLeft > 1
  sourceScrollState.canScrollRight = el.scrollLeft < maxScrollLeft - 1
}

const scrollSourceIntoView = (sourceIndex) => {
  nextTick(() => {
    const el = sourcesRef.value
    const tab = el?.querySelectorAll('[role="tab"]')?.[sourceIndex]
    if (!el || !tab) return

    const safeInset = 14
    const tabLeft = tab.offsetLeft
    const tabRight = tabLeft + tab.offsetWidth
    const viewLeft = el.scrollLeft + safeInset
    const viewRight = el.scrollLeft + el.clientWidth - safeInset
    let nextScrollLeft = el.scrollLeft

    if (tabLeft < viewLeft) nextScrollLeft = Math.max(0, tabLeft - safeInset)
    else if (tabRight > viewRight) {
      nextScrollLeft = Math.min(
        el.scrollWidth - el.clientWidth,
        tabRight - el.clientWidth + safeInset
      )
    }

    if (Math.abs(nextScrollLeft - el.scrollLeft) > 1) {
      el.scrollTo({
        left: nextScrollLeft,
        behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth'
      })
    }
    window.requestAnimationFrame(updateSourceOverflow)
  })
}

const switchSource = async (
  key,
  sourceIndex = sources.value.findIndex((src) => src.key === key)
) => {
  scrollSourceIntoView(sourceIndex)
  if (key === activeKey.value) return
  activeKey.value = key
  await loadPage({ reset: true })
  await ensureScrollable()
}

const handleSourceKeydown = (event, currentIndex) => {
  let nextIndex = currentIndex
  if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % sources.value.length
  else if (event.key === 'ArrowLeft') {
    nextIndex = (currentIndex - 1 + sources.value.length) % sources.value.length
  } else if (event.key === 'Home') nextIndex = 0
  else if (event.key === 'End') nextIndex = sources.value.length - 1
  else return

  event.preventDefault()
  switchSource(sources.value[nextIndex].key, nextIndex)
  nextTick(() => {
    event.currentTarget
      ?.closest('[role="tablist"]')
      ?.querySelectorAll('[role="tab"]')
      ?.[nextIndex]?.focus()
  })
}

const switchFavoriteFilter = async (type) => {
  const nextType = favoriteFilterFor(type).type
  if (activeKey.value !== 'fav' || favoriteType.value === nextType) return
  favoriteType.value = nextType
  scrollbarRef.value?.setScrollTop?.(0)
  const load = loadPage({ reset: true })
  const loadId = requestSeq.value
  await load
  if (loadId === requestSeq.value && activeKey.value === 'fav') await ensureScrollable()
}

watch(
  () => activeHostUin.value,
  async () => {
    activeKey.value = 'home'
    await loadPage({ reset: true })
    await ensureScrollable()
  }
)

// 顶部 5 类未读计数（角标）
const fetchFeedsCount = async () => {
  try {
    const res = await window.QzoneAPI.getFeedsCount({})
    if (res?.code === 0) {
      Object.assign(feedsCounts, res.counts || {})
      pushStats()
    }
  } catch {
    /* silent - 角标失败不影响主流 */
  }
}

const ensureScrollable = async (maxExtra = 12, minLoaded = 15) => {
  const interaction = activeKey.value === 'aboutMe'
  const start = requestSeq.value
  const filter = interactionFilter.value
  for (let i = 0; interaction || i < maxExtra; i++) {
    await nextTick()
    if (requestSeq.value !== start || (interaction && interactionFilter.value !== filter)) return
    const el = scrollbarRef.value?.wrapRef
    if (!hasMore.value || !el) return
    const ready = interaction ? filteredFeeds.value.length > 0 : feeds.value.length >= minLoaded
    if (ready && el.scrollHeight - el.clientHeight > 200) return
    const ok = await loadPage()
    if (!ok) return
    if (interaction) await new Promise((resolve) => setTimeout(resolve, 180))
  }
}

const retryInteractionHistory = async () => {
  if (activeKey.value !== 'aboutMe' || loading.value || loadingMore.value) return
  pager.value = retryInteractionSources(pager.value)
  hasMore.value = true
  loadRetryAfter.value = 0
  pageGuard.reset()
  if (await loadPage()) await ensureScrollable()
}

const handleRefresh = async () => {
  await loadPage({ reset: true })
  await ensureScrollable()
  if (!isFriendContext.value) {
    fetchVisitor()
    fetchFeedsCount()
  }
}

const handleScroll = async () => {
  if (loadingMore.value || !hasMore.value) return
  const el = scrollbarRef.value?.wrapRef
  if (!el) return
  if (isNearScrollEnd(el, 240)) {
    if (loadRetryAfter.value && Date.now() < loadRetryAfter.value) return
    const ok = await loadPage()
    if (ok) await ensureScrollable()
  }
}

const openPreview = (feed, startIdx) => {
  if (!feed.media?.length) return
  clearHoverPreviewTimer()
  hoverPreviewKey.value = ''
  previewItems.value = feed.media.map((media, i) => {
    const video = isVideoMedia(media)
    return {
      type: video ? 'video' : 'image',
      src: video ? mediaPreviewSource(media) : media.origin || media.url || media.thumb,
      thumb: getMediaThumb(feed, media, i),
      fallbackSrcs: getMediaThumbCandidates(media),
      key: `${feed.tid}-${i}`,
      title: feed.name,
      subtitle: feed.feedstime || formatTime(feed.abstime),
      details: buildMediaDetailRows(media, {
        type: video ? '视频' : '照片',
        albumName: feed.albumName || feed.albumTitle || '',
        author: feed.name || '',
        publishedAt: feed.abstime || feed.feedstime || '',
        description: feed.contentText || feed.text || '',
        commentCount: feed.cmtCount || feed.commentCount || 0,
        likeCount: feed.likeCount || 0,
        viewCount: feed.viewCount || 0
      }),
      _feed: feed,
      _media: media
    }
  })
  previewIndex.value = startIdx
  previewVisible.value = true
}

onMounted(async () => {
  await nextTick()
  if (sourcesRef.value) {
    sourceResizeObserver = new ResizeObserver(updateSourceOverflow)
    sourceResizeObserver.observe(sourcesRef.value)
    updateSourceOverflow()
    scrollSourceIntoView(sources.value.findIndex((source) => source.key === activeKey.value))
  }
  if (!isFriendContext.value) fetchVisitor()
  await loadPage({ reset: true })
  await ensureScrollable()
  pushStats()
  if (!isFriendContext.value) {
    fetchFeedsCount()
  }
})

onUnmounted(() => {
  requestSeq.value += 1
  sourceResizeObserver?.disconnect()
  sourceResizeObserver = null
})

defineExpose({ refresh: handleRefresh })
</script>

<style lang="scss" scoped>
.feeds-module {
  display: flex;
  flex-direction: column;
  min-width: 0;
  height: 100%;
  background: color-mix(in srgb, var(--theme-canvas) 72%, transparent);
}

/* ========== 分类切换（sub-tab） ========== */
.fm-sources {
  display: flex;
  background: transparent;
  gap: 0;
  padding: 6px 12px 0;
  border-bottom: 1px solid var(--theme-border-subtle);
  flex-shrink: 0;
  flex-wrap: nowrap;
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x proximity;
  scroll-padding-inline: 12px;
  overscroll-behavior-inline: contain;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

@media (max-width: 1180px) {
  .fm-sources {
    padding-inline: 18px;
    scroll-padding-inline: 18px;
  }

  .fm-sources.is-overflowing.can-scroll-right:not(.can-scroll-left) {
    -webkit-mask-image: linear-gradient(
      90deg,
      var(--theme-text-primary) 0,
      var(--theme-text-primary) calc(100% - 16px),
      transparent
    );
    mask-image: linear-gradient(
      90deg,
      var(--theme-text-primary) 0,
      var(--theme-text-primary) calc(100% - 16px),
      transparent
    );
  }

  .fm-sources.is-overflowing.can-scroll-left:not(.can-scroll-right) {
    -webkit-mask-image: linear-gradient(
      90deg,
      transparent,
      var(--theme-text-primary) 16px,
      var(--theme-text-primary) 100%
    );
    mask-image: linear-gradient(
      90deg,
      transparent,
      var(--theme-text-primary) 16px,
      var(--theme-text-primary) 100%
    );
  }

  .fm-sources.is-overflowing.can-scroll-left.can-scroll-right {
    -webkit-mask-image: linear-gradient(
      90deg,
      transparent,
      var(--theme-text-primary) 16px,
      var(--theme-text-primary) calc(100% - 16px),
      transparent
    );
    mask-image: linear-gradient(
      90deg,
      transparent,
      var(--theme-text-primary) 16px,
      var(--theme-text-primary) calc(100% - 16px),
      transparent
    );
  }
}
.fm-source {
  position: relative;
  display: inline-flex;
  flex: 1 0 78px;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 0;
  min-height: 38px;
  padding: 6px 4px 8px;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  color: var(--theme-text-muted);
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  cursor: pointer;
  transition:
    color 0.15s,
    border-color 0.18s;
  scroll-snap-align: start;

  &:hover:not(:disabled):not(.active) {
    color: var(--theme-text-secondary);
  }
  &.active {
    color: var(--theme-text-primary);
    border-bottom-color: var(--theme-brand-accent);
    background: transparent;
    box-shadow: none;
  }
  &:focus-visible {
    outline-offset: -3px;
  }
  &:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .fm-source-icon {
    flex: 0 0 16px;
    width: 16px;
    height: 16px;
    opacity: 0.85;
  }
}

.fm-board-intro {
  padding: 14px 18px;
  margin: 0 0 14px;
  background: var(--ds-bg-2);
  border: 1px solid var(--ds-border-light);
  border-radius: 12px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 13px;
}
.fm-board-intro strong {
  display: block;
  margin-bottom: 6px;
  color: var(--ds-text-secondary);
  font-size: 12px;
}
.fm-fav-filters select {
  max-width: 160px;
}
.fm-fav-filters {
  display: flex;
  flex-wrap: wrap;
  flex-shrink: 0;
  gap: 6px;
  padding: 6px 20px;
  border-bottom: 1px solid var(--ds-border-light);
  background: var(--ds-bg-1);
}

.fm-fav-filter {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--ds-border-light);
  border-radius: 9px;
  background: var(--ds-bg-2);
  color: var(--ds-text-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition:
    background-color var(--ds-dur-fast) var(--ds-ease-soft),
    border-color var(--ds-dur-fast) var(--ds-ease-soft),
    color var(--ds-dur-fast) var(--ds-ease-soft);

  &:hover:not(.active) {
    background: var(--ds-bg-4);
    color: var(--ds-text-primary);
  }

  &:focus-visible {
    outline: 2px solid var(--theme-focus);
    outline-offset: 2px;
  }

  &.active {
    border-color: var(--theme-brand-border);
    background: var(--theme-brand-soft);
    color: var(--qz-active-text);
  }

  em {
    min-width: 16px;
    color: var(--theme-text-subtle);
    font-size: 10px;
    font-style: normal;
    font-variant-numeric: tabular-nums;
  }

  &.active em {
    color: inherit;
    opacity: 0.78;
  }
}

.fm-audit-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-shrink: 0;
  min-height: 34px;
  padding: 7px 24px;
  border-bottom: 1px solid color-mix(in srgb, var(--theme-warning) 16%, transparent);
  background: color-mix(in srgb, var(--theme-warning) 7%, var(--theme-canvas));
  color: var(--theme-warning-text);
  font-size: 12px;

  small {
    color: var(--theme-text-subtle);
    font-size: 11px;
  }
}

.fm-scroll {
  flex: 1;
  min-height: 0;
}
.fm-wrap {
  padding: 12px 24px 28px;
}

/* ========== 内容优先的单列流：保留长文本可读性，同时给媒体更宽的展示空间 ========== */
.fm-masonry {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  max-width: 900px;
  margin: 0 auto;
}

/* ========== Feed Card ========== */
.fc-card {
  display: flex;
  flex-direction: column;
  padding: 14px 16px;
  background: var(--theme-surface-soft);
  border: 1px solid var(--theme-border-subtle);
  border-radius: var(--theme-radius-lg);
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--theme-text-inverse) 2.5%, transparent);
  transition:
    background 0.18s,
    border-color 0.18s,
    box-shadow 0.18s,
    color 0.18s;

  width: 100%;

  &.is-compact-card {
    max-width: none;
  }

  &:hover {
    background: var(--theme-surface-hover);
    border-color: var(--theme-border);
    box-shadow: inset 0 1px 0 var(--theme-surface-soft);
  }
}

.fm-message-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 820px;
  margin: 0 auto;
}

.mb-card {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 12px;
  padding: 13px 16px;
  background: var(--theme-surface-soft);
  border: 1px solid var(--theme-border-subtle);
  border-radius: var(--theme-radius-lg);
  transition:
    background-color var(--ds-dur-fast) var(--ds-ease-soft),
    border-color var(--ds-dur-fast) var(--ds-ease-soft);

  &:hover {
    background: var(--theme-surface-hover);
    border-color: var(--theme-border);
  }
}

.mb-avatar-link {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  overflow: hidden;
}

.mb-avatar-link,
.mb-name,
.mb-reply-author,
.fc-avatar-link,
.fc-name,
.fc-liker-avatar {
  padding: 0;
  border: 0;
  background: transparent;
  font: inherit;
  cursor: pointer;
}

.mb-avatar {
  width: 40px;
  height: 40px;
  display: block;
  object-fit: cover;
  border-radius: 50%;
  background: var(--theme-border-subtle);
  border: 1px solid color-mix(in srgb, var(--theme-text-inverse) 8%, transparent);
}

.mb-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mb-head {
  min-width: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.mb-author,
.mb-meta {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.mb-name {
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--theme-text-primary);
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;

  &:hover {
    color: var(--theme-info);
  }
}

.mb-privacy,
.mb-floor {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.mb-privacy {
  color: color-mix(in srgb, var(--theme-warning) 95%, transparent);
  background: color-mix(in srgb, var(--theme-warning) 9%, transparent);
  border: 1px solid color-mix(in srgb, var(--theme-warning) 18%, transparent);
}

.mb-floor {
  color: var(--theme-text-secondary);
  background: var(--theme-surface-raised);
  border: 1px solid var(--theme-border-subtle);
}

.mb-time {
  color: var(--theme-text-subtle);
  font-size: 12px;
  white-space: nowrap;
}

.mb-content-flow {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
}

.mb-content {
  color: var(--theme-text-secondary);
  font-size: 13.5px;
  line-height: 1.7;
  white-space: pre-line;
  word-break: break-word;

  :deep(.rich-text) {
    white-space: pre-line;
  }

  :deep(.emoji-segment) {
    width: 1em;
    height: 1em;
    vertical-align: -0.12em;
  }
}

.mb-image {
  position: relative;
  width: min(420px, 100%);
  max-height: 260px;
  padding: 0;
  display: block;
  overflow: hidden;
  border: 1px solid var(--theme-border-subtle);
  border-radius: 10px;
  background: var(--theme-surface-soft);
  cursor: zoom-in;
  transition:
    border-color var(--ds-dur-fast) var(--ds-ease-soft),
    box-shadow var(--ds-dur-fast) var(--ds-ease-soft);

  img {
    width: 100%;
    height: 100%;
    display: block;
    object-fit: cover;
  }

  &:hover {
    border-color: var(--theme-border-strong);
    box-shadow: var(--theme-shadow-sm);
  }

  &.is-broken {
    min-height: 76px;
    cursor: default;

    &::after {
      content: '图片加载失败';
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--theme-text-muted);
      font-size: 12px;
    }

    img {
      opacity: 0;
    }
  }
}

.mb-signature {
  width: fit-content;
  max-width: 100%;
  padding: 6px 9px;
  color: var(--theme-text-muted);
  background: var(--theme-surface-soft);
  border-left: 2px solid var(--theme-info-border);
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.55;
  word-break: break-word;
}

.mb-replies {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 270px;
  overflow: auto;
  padding: 10px 12px;
  background: var(--theme-surface-raised);
  border: 1px solid var(--theme-border-subtle);
  border-radius: 10px;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--theme-info) 45%, transparent)
    color-mix(in srgb, var(--theme-text-inverse) 4%, transparent);

  &::-webkit-scrollbar {
    width: 6px;
  }

  &::-webkit-scrollbar-track {
    background: color-mix(in srgb, var(--theme-text-inverse) 4%, transparent);
    border-radius: 999px;
  }

  &::-webkit-scrollbar-thumb {
    background: color-mix(in srgb, var(--theme-info) 45%, transparent);
    border-radius: 999px;
  }
}

.mb-replies-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 2px;
  color: var(--theme-text-muted);
  font-size: 12px;

  button {
    flex-shrink: 0;
    padding: 2px 8px;
    color: color-mix(in srgb, var(--theme-info) 95%, transparent);
    background: color-mix(in srgb, var(--theme-info) 8%, transparent);
    border: 1px solid color-mix(in srgb, var(--theme-info) 16%, transparent);
    border-radius: 999px;
    cursor: pointer;
    transition:
      background 0.15s,
      border-color 0.15s;

    &:hover {
      background: color-mix(in srgb, var(--theme-info) 14%, transparent);
      border-color: color-mix(in srgb, var(--theme-info) 26%, transparent);
    }
  }
}

.mb-reply {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(54px, auto) auto minmax(0, 1fr) auto;
  align-items: baseline;
  gap: 8px;
  color: var(--theme-text-secondary);
  font-size: 12.5px;
  line-height: 1.55;
}

.mb-reply-target {
  color: var(--theme-text-subtle);
  font-size: 11px;
  white-space: nowrap;
}

.mb-reply-author {
  color: color-mix(in srgb, var(--theme-info) 92%, transparent);
  font-weight: 650;
  text-decoration: none;
}

.mb-reply-text {
  min-width: 0;
  word-break: break-word;
}

.mb-reply-time {
  color: var(--theme-text-disabled);
  font-size: 11px;
  white-space: nowrap;
}

.fc-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}
.fc-avatar-link {
  flex-shrink: 0;
  display: block;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  overflow: hidden;
}
.fc-avatar {
  display: block;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--theme-border-subtle);
  object-fit: cover;
}
.fc-author {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.fc-name {
  color: var(--theme-text-inverse);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  &:hover {
    color: var(--theme-info);
  }
}
.fc-name-rich {
  min-width: 0;
  max-width: 220px;
  display: inline-block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  :deep(.rich-text) {
    white-space: nowrap;
  }

  :deep(.emoji-segment) {
    width: 16px;
    height: 16px;
    vertical-align: -0.18em;
  }
}
.fc-author-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--theme-text-subtle);
}
.fc-type-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  font-size: 10px;
  font-weight: 500;
  border-radius: 999px;
  color: var(--theme-text-secondary);
  background: var(--theme-surface-hover);
  border: 1px solid var(--theme-border-subtle);

  &[data-type='相册'] {
    color: var(--theme-text-secondary);
    background: var(--theme-surface-hover);
    border-color: var(--theme-border-subtle);
  }
  &[data-type='日志'] {
    color: var(--theme-text-secondary);
    background: var(--theme-surface-hover);
    border-color: var(--theme-border-subtle);
  }
  &[data-type='视频'] {
    color: var(--theme-text-secondary);
    background: var(--theme-surface-hover);
    border-color: var(--theme-border-subtle);
  }
}
.fc-year-chip {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  font-size: 10px;
  font-weight: 500;
  border-radius: 999px;
  color: var(--theme-text-muted);
  background: var(--theme-surface-soft);
  border: 1px solid var(--theme-border-subtle);
}
.fc-top-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  font-size: 10px;
  font-weight: 600;
  color: var(--qz-active-text);
  background: var(--theme-brand-soft);
  border: 1px solid var(--theme-brand-border);
  border-radius: 999px;
}
.fc-time {
  white-space: nowrap;
}
.fc-card-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.fc-more-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  color: var(--theme-text-muted);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
  transition:
    color 0.15s,
    background-color 0.15s,
    border-color 0.15s;

  &:hover:not(:disabled),
  &:focus-visible {
    color: var(--theme-text-primary);
    background: var(--theme-surface-hover);
    border-color: var(--theme-border-subtle);
  }

  &:focus-visible {
    outline: 2px solid var(--theme-focus);
    outline-offset: 1px;
  }

  &:disabled {
    opacity: 0.55;
    cursor: wait;
  }
}

.fc-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  width: fit-content;
  margin: 0 0 6px;
  padding: 3px 8px;
  color: color-mix(in srgb, var(--theme-info) 92%, transparent);
  background: color-mix(in srgb, var(--theme-info) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--theme-info) 14%, transparent);
  border-radius: 999px;
  font-size: 12px;
  line-height: 1.4;
}
.fc-action-icon {
  flex-shrink: 0;
}

.fc-link-card.fc-interaction-original {
  grid-template-columns: minmax(0, 1fr) auto;
  min-height: 40px;
  margin-bottom: 0;
}

.fc-interaction-unavailable {
  margin: 4px 0 0;
  color: var(--theme-text-muted);
  font-size: 12px;
}

.interaction-original-body {
  max-height: 58vh;
  overflow: auto;
  overflow-wrap: anywhere;
}

.interaction-original-media {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
  gap: 8px;
  margin-top: 12px;
}

.fc-content {
  margin: 2px 0 8px;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--theme-text-secondary);
  word-break: break-word;

  :deep(a) {
    color: var(--theme-info);
    text-decoration: none;
    &:hover {
      text-decoration: underline;
    }
  }
  :deep(img) {
    max-width: 100%;
    border-radius: 4px;
    vertical-align: middle;
  }
  :deep(img[src*='qzonestyle.gtimg.cn/qzone/em']) {
    width: 16px;
    height: 16px;
    vertical-align: text-bottom;
    margin: 0 1px;
    border-radius: 0;
  }
  :deep(br + br) {
    display: none;
  }
}

.fc-content-rich {
  white-space: pre-line;

  :deep(.rich-text) {
    white-space: pre-line;
  }

  :deep(.emoji-segment) {
    width: 1em;
    height: 1em;
    vertical-align: -0.12em;
  }
}

.fc-link-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 64px;
  margin: 2px 0 10px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--theme-info) 14%, transparent);
  border-radius: 10px;
  background: color-mix(in srgb, var(--theme-info) 5.5%, transparent);
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background 0.15s,
    border-color 0.15s;

  &:hover:not(:disabled) {
    border-color: color-mix(in srgb, var(--theme-info) 30%, transparent);
    background: color-mix(in srgb, var(--theme-info) 10%, transparent);
  }

  &:focus-visible {
    outline: 2px solid var(--theme-info);
    outline-offset: 2px;
  }

  &:disabled {
    cursor: default;
  }

  > img {
    width: 58px;
    height: 58px;
    border-radius: 8px;
    object-fit: cover;
    background: color-mix(in srgb, var(--theme-text-inverse) 5%, transparent);
  }

  > svg {
    color: color-mix(in srgb, var(--theme-info-text) 72%, transparent);
  }
}

.fc-link-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;

  strong,
  span,
  small {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  strong {
    color: var(--theme-text-primary);
    font-size: 13px;
    line-height: 1.35;
    white-space: nowrap;
  }

  span {
    display: -webkit-box;
    color: var(--theme-text-muted);
    font-size: 12px;
    line-height: 1.45;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  small {
    color: color-mix(in srgb, var(--theme-info-text) 62%, transparent);
    font-size: 10px;
    white-space: nowrap;
  }
}

/* ========== 媒体：按数量自动形成内容优先的拼图布局 ========== */
.fc-media {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-auto-flow: dense;
  grid-auto-rows: 112px;
  gap: 6px;
  width: min(100%, 640px);
  margin: 6px 0 12px;

  .fc-media-item {
    width: 100%;
    height: 100%;
  }

  &.fc-media-n1 {
    grid-template-columns: minmax(0, 1fr);
    grid-auto-rows: auto;
    width: min(100%, 360px);

    .fc-media-item {
      width: 100%;
      height: auto;
      aspect-ratio: 16 / 10;
    }
  }

  &.fc-media-n2 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: auto;

    .fc-media-item {
      height: auto;
      aspect-ratio: 4 / 3;
    }
  }

  &.fc-media-n3 {
    grid-template-columns: 1.35fr 1fr;
    grid-template-rows: repeat(2, 134px);

    .fc-media-item:first-child {
      grid-row: span 2;
    }
  }

  &.fc-media-n4 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-rows: repeat(2, 150px);
  }

  &.fc-media-n5,
  &.fc-media-n6 {
    .fc-media-item:first-child {
      grid-column: span 2;
      grid-row: span 2;
    }
  }
}
.fc-media-item {
  position: relative;
  display: block;
  padding: 0;
  appearance: none;
  border: 0;
  border: 1px solid color-mix(in srgb, var(--theme-text-inverse) 5.5%, transparent);
  border-radius: 9px;
  overflow: hidden;
  background: color-mix(in srgb, var(--theme-text-inverse) 4%, transparent);
  cursor: zoom-in;
  box-shadow: none;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.3s;
  }
  &:hover img {
    transform: none;
  }

  &:hover {
    border-color: var(--theme-border-strong);
    box-shadow: var(--theme-shadow-sm);
  }

  &:focus-visible {
    outline: 2px solid var(--theme-brand-accent);
    outline-offset: 2px;
  }

  &.is-video {
    cursor: pointer;
    background: color-mix(in srgb, var(--theme-canvas) 30%, transparent);
  }

  &.is-video::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      linear-gradient(
        180deg,
        color-mix(in srgb, var(--theme-canvas) 2%, transparent) 0%,
        color-mix(in srgb, var(--theme-canvas) 8%, transparent) 48%,
        color-mix(in srgb, var(--theme-canvas) 55%, transparent) 100%
      ),
      radial-gradient(
        circle at center,
        color-mix(in srgb, var(--theme-canvas) 16%, transparent),
        transparent 42%
      );
    pointer-events: none;
  }

  &.is-video:hover .fc-video-play {
    transform: translate(-50%, -50%) scale(1.08);
    border-color: var(--theme-text-primary);
    background: color-mix(in srgb, var(--theme-canvas) 62%, transparent);
  }
}
.fc-thumb-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(
    135deg,
    color-mix(in srgb, var(--theme-info) 18%, transparent),
    color-mix(in srgb, var(--theme-info-strong) 8%, transparent)
  );
  color: var(--theme-text-muted);
  font-size: 22px;
}
.fc-video-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 2;
}
.fc-video-play {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 38px;
  height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--theme-text-inverse);
  background: color-mix(in srgb, var(--theme-canvas) 52%, transparent);
  border: 1.5px solid color-mix(in srgb, var(--theme-text-inverse) 86%, transparent);
  border-radius: 50%;
  box-shadow: 0 8px 24px color-mix(in srgb, var(--theme-canvas) 32%, transparent);
  backdrop-filter: blur(3px);
  transform: translate(-50%, -50%);
  transition:
    transform 0.16s ease,
    background 0.16s ease,
    border-color 0.16s ease;
}
.fc-video-duration {
  position: absolute;
  right: 6px;
  bottom: 6px;
  min-width: 28px;
  padding: 1px 6px;
  border-radius: 4px;
  color: var(--theme-text-primary);
  background: color-mix(in srgb, var(--theme-canvas) 62%, transparent);
  font-size: 10px;
  line-height: 1.5;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  text-align: center;
}
.fc-privacy {
  position: absolute;
  inset: 0;
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: center;
}
.fc-more-overlay {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--theme-canvas) 55%, transparent);
  color: var(--theme-text-inverse);
  font-size: 16px;
  font-weight: 600;
  pointer-events: none;
}
.fc-card:has(.fc-privacy) .fc-media-item img {
  filter: blur(var(--qz-privacy-media-blur));
}

@media (prefers-reduced-motion: reduce) {
  .fc-card,
  .fc-media-item,
  .fc-media-item img,
  .fc-video-play {
    transition: none !important;
  }

  .fc-media-item:hover img {
    transform: none !important;
  }

  .fc-media-item.is-video:hover .fc-video-play {
    transform: translate(-50%, -50%) !important;
  }
}

@media (max-width: 760px) {
  .fm-wrap {
    padding-inline: 14px;
  }

  .fc-card {
    padding: 15px;
  }

  .fc-media {
    grid-auto-rows: 96px;

    &.fc-media-n3 {
      grid-template-rows: repeat(2, 112px);
    }

    &.fc-media-n4 {
      grid-template-rows: repeat(2, 118px);
    }
  }
}

/* ========== 点赞者头像行 ========== */
.fc-likers {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 5px 8px;
  margin: 2px 0;
  background: color-mix(in srgb, var(--theme-info) 6%, transparent);
  border-radius: 6px;
  font-size: 11px;
  color: var(--theme-text-muted);
}
.fc-likers-icon {
  color: var(--theme-info);
  flex-shrink: 0;
}
.fc-likers-count {
  color: var(--theme-text-secondary);
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}
.fc-likers-people {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}
.fc-likers-rest {
  color: var(--theme-text-muted);
}
.fc-likers-toggle {
  padding: 5px 7px;
  color: var(--theme-info-text);
  background: transparent;
  border: 0;
  border-radius: 5px;
  cursor: pointer;
  font-size: 11px;
  &:hover {
    background: color-mix(in srgb, var(--theme-info) 12%, transparent);
  }
  &:focus-visible {
    outline: 2px solid var(--theme-info-text);
    outline-offset: 2px;
  }
}
.fc-likers-detail {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 3px 0 8px;
}
.fc-liker-detail {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 4px 7px;
  color: var(--theme-text-secondary);
  background: color-mix(in srgb, var(--theme-info) 7%, transparent);
  border: 1px solid color-mix(in srgb, var(--theme-info) 12%, transparent);
  border-radius: 999px;
  cursor: pointer;
  font-size: 12px;
  &:hover {
    background: color-mix(in srgb, var(--theme-info) 15%, transparent);
  }
  &:focus-visible {
    outline: 2px solid var(--theme-info-text);
    outline-offset: 2px;
  }
  img {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    object-fit: cover;
  }
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

/* ========== 底部 footer ========== */
.fc-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 6px;
  border-top: 1px dashed color-mix(in srgb, var(--theme-text-inverse) 5%, transparent);
  min-height: 26px;
}
.fc-stats {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 11.5px;
  color: var(--theme-text-muted);
  flex-wrap: wrap;
}
.fc-stat {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.fc-stat.liked {
  color: var(--theme-warning-strong);
}
.fc-dl-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 500;
  color: var(--theme-text-secondary);
  background: var(--theme-surface-soft);
  border: 1px solid var(--theme-border-subtle);
  border-radius: 999px;
  cursor: pointer;
  transition:
    color 0.15s,
    background-color 0.15s,
    border-color 0.15s;
  &:hover {
    color: var(--theme-text-primary);
    background: var(--theme-surface-hover);
    border-color: var(--theme-border-strong);
  }
  &.is-download {
    color: var(--qz-active-text);
    background: var(--theme-brand-soft);
    border-color: var(--theme-brand-border);
  }
  &.is-download:hover {
    color: var(--theme-text-primary);
    background: var(--theme-brand-soft-hover);
    border-color: var(--theme-brand-accent);
  }
  &:disabled {
    opacity: 0.55;
    cursor: progress;
  }
}
.fc-dl-btn-header {
  min-width: 42px;
  justify-content: center;
}

/* ========== 评论区（默认展示内嵌评论，按钮展开剩余） ========== */
.fc-comments-wrap {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px dashed color-mix(in srgb, var(--theme-text-inverse) 5%, transparent);
}
.fc-cmt-more {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-top: 6px;
  padding: 4px 10px;
  font-size: 11.5px;
  font-weight: 500;
  color: color-mix(in srgb, var(--theme-info) 85%, transparent);
  background: transparent;
  border: none;
  border-radius: 999px;
  cursor: pointer;
  transition:
    color 0.15s,
    background 0.15s;
  &:hover:not(:disabled) {
    color: var(--theme-info-text);
    background: color-mix(in srgb, var(--theme-info) 8%, transparent);
  }
  &:disabled {
    cursor: progress;
    opacity: 0.7;
  }
}
.fc-cmt-error {
  margin-top: 6px;
  padding: 6px 10px;
  font-size: 11.5px;
  color: var(--theme-danger);
  background: color-mix(in srgb, var(--theme-danger) 8%, transparent);
  border-radius: 6px;
}

/* ========== 加载状态 / 末尾 ========== */
.fm-loading,
.fm-end {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 6px;
  padding: 16px 0 8px;
  color: var(--theme-text-muted);
  font-size: 12px;
}

.fm-retry-btn {
  display: block;
  min-height: 38px;
  margin: 12px auto 0;
  padding: 0 16px;
  border: 1px solid var(--theme-brand-border);
  border-radius: 9px;
  background: var(--theme-brand-soft);
  color: var(--qz-active-text);
  cursor: pointer;

  &:hover {
    background: var(--theme-brand-soft-hover);
  }

  &:focus-visible {
    outline: 2px solid var(--theme-focus);
    outline-offset: 2px;
  }
}
</style>

<style lang="scss">
.fm-feed-actions-popper {
  min-width: 150px;

  .el-dropdown-menu__item {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .feed-delete-menu-item {
    color: var(--theme-danger-text);

    &:hover,
    &:focus {
      color: var(--theme-danger);
      background: var(--theme-danger-soft);
    }
  }
}
</style>
