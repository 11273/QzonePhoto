<template>
  <section class="group-space" :aria-label="title">
    <ModuleHeader
      :key="group?.id"
      class="group-heading"
      :title="group?.name || '我的群'"
      :subtitle="!album ? summary : ''"
    >
      <template #leading>
        <button
          v-if="album"
          class="album-back"
          type="button"
          aria-label="返回"
          title="返回"
          @click="closeAlbum"
        >
          <ChevronLeft :size="18" aria-hidden="true" />
        </button>
        <GroupIdentity v-if="group" group :uin="group.id" :name="group.name" :size="36" />
      </template>
      <template #meta>
        <button
          v-if="group"
          type="button"
          class="group-number"
          :aria-label="'复制群号 ' + group.id"
          :title="qzoneLabel(group.name) + ' · 点击复制群号'"
          @click="copyToClipboard(group.id, '群号')"
        >
          群号 {{ group.id }} <Copy :size="12" aria-hidden="true" />
        </button>
      </template>
      <template #actions>
        <GroupArchiveAction
          v-if="group && !recycling"
          :key="group.id + ':' + section + ':' + (album?.id || '')"
          :group="group"
          :section="album ? 'albums' : section"
          :album="album"
          :items="album ? albumView?.photoList || [] : members ? friends.groupMembers : items"
          :folder-path="folderPath"
        />
        <AppRefreshButton
          v-if="group && !album"
          :loading="members ? friends.groupMembersLoading : loading"
          @click="reload(true, true)"
        />
      </template>
    </ModuleHeader>
    <div class="group-tabs" role="group" aria-label="群内容">
      <button
        v-for="([label, , icon], key) in tabs"
        :key="key"
        type="button"
        :aria-label="label"
        :aria-pressed="section === key"
        @click="key === section && album ? closeAlbum() : emit('change-section', key)"
      >
        <component :is="icon" :size="15" aria-hidden="true" />{{ label }}
      </button>
      <button
        type="button"
        class="recycle-tab"
        :aria-pressed="recycling"
        aria-label="回收站"
        @click="!recycling && emit('change-section', 'recyclePhotos')"
      >
        <Trash2 :size="15" aria-hidden="true" />回收站
      </button>
    </div>
    <Main
      v-if="album"
      :key="album.id"
      ref="albumView"
      class="group-album"
      :group-album="album"
      @enter-friend="enterMember"
      @group-info="setAlbumInfo"
    />
    <div v-show="!album" :key="group?.id + ':' + section" class="collection">
      <div
        v-if="recycling && group"
        class="album-path recycle-tabs"
        role="group"
        aria-label="群回收站"
      >
        <button
          v-for="([label], key) in recycleTabs"
          :key="key"
          type="button"
          :aria-pressed="section === key"
          @click="emit('change-section', key)"
        >
          {{ label }}
        </button>
      </div>
      <div v-if="group && !members && section !== 'files'" class="album-path collection-filter">
        <el-input
          v-model="collectionQuery"
          :prefix-icon="Search"
          size="small"
          clearable
          :placeholder="recycling ? '查找名称或成员' : '搜索已加载的' + title"
          aria-label="筛选已加载的群内容"
          @input="resetScroll"
        />
        <select v-if="section === 'deletions'" v-model="deletionKind" aria-label="删除类型">
          <option value="">全部类型</option>
          <option>相册</option>
          <option>影像</option>
        </select>
        <input
          v-if="section === 'deletions'"
          v-model="deletionDay"
          type="date"
          aria-label="删除日期"
        />
        <button v-if="section === 'feeds'" :aria-pressed="mine" type="button" @click="toggleMine">
          {{ mine ? '显示全部动态' : '只看我上传的' }}
        </button>
        <small v-if="collectionQuery || mine || deletionDay || deletionKind"
          >{{ shown.length }} 项匹配</small
        >
      </div>
      <div v-if="section === 'files' && group" class="album-path file-controls">
        <button
          v-if="folders.length && allFiles === null"
          type="button"
          title="返回"
          aria-label="返回上一级"
          @click="changeFolder(null)"
        >
          <ChevronLeft :size="15" aria-hidden="true" />
        </button>
        <strong v-if="allFiles !== null" class="directory-label">全群文件</strong>
        <nav v-else class="directory-label" aria-label="文件路径" :title="folderPath">
          <template v-for="(folder, i) in folders" :key="folder.id">
            <button
              v-if="i === 0 || i === folders.length - 1"
              type="button"
              @click="changeFolder(null, i)"
            >
              <QzoneDisplayName :name="i === 0 ? '全部文件' : folders[i - 1].name" />
            </button>
            <span v-else-if="i === 1">…</span>
            <ChevronRight v-if="i < 2 || i === folders.length - 1" :size="13" aria-hidden="true" />
          </template>
          <strong aria-current="page"
            ><QzoneDisplayName :name="folders.at(-1)?.name || '全部文件'"
          /></strong>
        </nav>
        <el-select
          v-model="fileType"
          class="file-sort file-type"
          size="small"
          aria-label="按文件类型筛选"
          @change="onFileInput"
        >
          <el-option v-for="label in fileTypes" :key="label" :value="label" :label="label" />
        </el-select>
        <el-select
          v-model="sort"
          :disabled="allFiles !== null"
          class="file-sort"
          size="small"
          aria-label="当前目录排序方式"
          @change="reload(false, true)"
        >
          <el-option
            v-for="item in groupFileSorts"
            :key="item.value"
            :value="item.value"
            :label="item.label"
          />
        </el-select>
        <el-input
          v-model="fileQuery"
          class="file-filter"
          size="small"
          :prefix-icon="Search"
          clearable
          :aria-label="
            allFiles !== null ? '在全群文件中查找' : '搜索文件名或上传人，按回车搜索整个当前目录'
          "
          :placeholder="allFiles !== null ? '路径、文件名或上传人…' : '文件名或上传人…'"
          @input="onFileInput"
          @keydown.enter.prevent="searchDirectory"
        />
        <button
          v-if="filtering && hasMore && allFiles === null"
          type="button"
          :disabled="loading && !scanning"
          @click="searchDirectory"
        >
          {{ scanning ? '停止搜索' : '搜索此目录' }}
        </button>
        <button
          type="button"
          :disabled="loading || fileLoginRequired || (scanning && allFiles === null)"
          @click="toggleGlobal"
        >
          {{ allFiles !== null ? '返回目录' : '搜索全群' }}
        </button>
      </div>
      <div v-if="allFiles !== null" class="global-status" role="status">
        {{ globalStatus }} · 已查 {{ allFiles.length }} 个文件
        <button v-if="scanning" type="button" @click="stopSearch">停止</button>
        <button v-else-if="searchLoginRequired" type="button" @click="verifying = true">
          扫码验证
        </button>
      </div>
      <div v-if="members && group" class="album-path">
        <span>点击成员查看空间</span>
        <el-input
          :model-value="friends.searchQuery"
          class="file-filter"
          size="small"
          :prefix-icon="Search"
          clearable
          aria-label="搜索群成员昵称、备注或 QQ 号"
          placeholder="搜索群成员或 QQ 号…"
          @input="searchMembers"
        />
      </div>
      <EmptyState
        v-if="!group"
        :icon="UsersRound"
        :title="friends.groupLoading ? '正在读取群列表…' : '选择一个群'"
        :description="friends.groupError || '在左侧搜索群名或群号，查看' + title"
      />
      <LoadingState
        v-else-if="
          members
            ? friends.groupMembersLoading && !friends.groupMembers.length
            : loading && !items.length
        "
        class="collection-loading"
        :text="'正在读取' + title + '…'"
      />
      <div
        v-else
        :key="folders.at(-1)?.id || '/'"
        ref="scroll"
        class="group-scroll"
        data-snow-scroll
      >
        <template v-if="members">
          <EmptyState
            v-if="friends.groupError"
            :title="friends.groupError"
            size="small"
            semantic-role="alert"
          >
            <el-button @click="reload(true)">重试</el-button>
          </EmptyState>
          <EmptyState
            v-else-if="!friends.filteredQQGroupMembers.length"
            :icon="UsersRound"
            :title="friends.searchQuery ? '没有匹配的群成员' : emptyTitle"
          />
          <div v-else class="members-grid">
            <div v-if="profilesUnavailable" class="profile-hint">
              <span>暂未获取 Q 龄和入群时间</span>
              <el-button
                v-if="profilesUnavailable === 'login'"
                :loading="noticeLogin"
                size="small"
                @click="verifyMembers"
                >验证群登录</el-button
              >
              <el-button v-else size="small" @click="profileRetry++">重试</el-button>
            </div>
            <button
              v-for="member in friends.visibleQQGroupMembers"
              :key="member.uin"
              type="button"
              class="member-row"
              :title="qzoneLabel(member.remark || member.name || member.uin) + ' · 进入空间'"
              @click="enterMember(member)"
              @contextmenu.prevent="copyToClipboard(member.uin, 'QQ 号')"
            >
              <el-avatar :size="36" :src="member.img">{{ (member.name || '?')[0] }}</el-avatar>
              <span class="file-detail">
                <strong
                  ><QzoneDisplayName :name="member.remark || member.name || 'QQ ' + member.uin"
                /></strong>
                <small
                  ><QzoneDisplayName
                    :name="
                      member.remark && member.name && member.remark !== member.name
                        ? member.name
                        : member.uin
                    "
                /></small>
                <small v-if="member.qqAge != null || member.joined" class="member-dates">
                  <span v-if="member.qqAge != null">Q 龄 {{ member.qqAge }} 年</span>
                  <span v-if="member.joined">{{ joinDate.format(member.joined * 1000) }} 入群</span>
                </small>
              </span>
              <ChevronRight :size="14" aria-hidden="true" />
            </button>
          </div>
        </template>
        <template v-else-if="section !== 'files' && items.length && !shown.length"
          ><EmptyState title="已加载的内容中没有匹配项" size="small" :icon="Search"
        /></template>
        <template v-else-if="!items.length && allFiles === null">
          <EmptyState v-if="!error" :title="emptyTitle" :icon="emptyIcon" />
        </template>
        <ul v-else-if="section === 'deletions'" class="deletions">
          <li v-for="item in shown" :key="item.id">
            <GroupIdentity :uin="item.uin" :name="item.name" :size="28" @enter="enterMember" />
            <span
              >删除了{{ item.kind
              }}<strong v-if="item.title">「<QzoneDisplayName :name="item.title" />」</strong></span
            >
            <small v-if="item.time"
              >{{ formatDateWithYear(item.time) }} {{ formatTime(item.time) }}</small
            >
          </li>
        </ul>
        <div v-else-if="section === 'recyclePhotos'" class="album-grid recycle-grid">
          <SpringGridSnow v-if="spring" :count="shown.length" />
          <div v-for="item in shown" :key="item.id" class="album-tile">
            <button
              class="album-cover"
              type="button"
              :disabled="!item.url"
              :title="qzoneLabel(item.desc || item.name || '预览已删除的影像')"
              :aria-label="item.name || item.desc || '预览已删除的影像'"
              @click="previewRecycled(item)"
            >
              <span class="cover card-image-wrapper">
                <el-image v-if="item.pre" :src="item.pre" fit="cover" alt="" loading="lazy">
                  <template #error><Images :size="24" aria-hidden="true" /></template>
                </el-image>
                <Images v-else :size="24" aria-hidden="true" />
                <span v-if="privacy.privacyMode && item.pre" class="qz-privacy-overlay">
                  <EyeOff :size="16" aria-hidden="true" />
                </span>
              </span>
              <span v-if="item.name || item.desc" class="cover-label"
                ><strong><QzoneDisplayName :name="item.name || item.desc" /></strong
              ></span>
            </button>
            <div class="album-details recycled-by">
              <GroupIdentity
                v-if="item.owner || item.ownername"
                :uin="item.owner"
                :name="item.ownername"
                :size="26"
                :subtitle="item.uploadtime ? formatDateWithYear(item.uploadtime) + ' 上传' : ''"
                @enter="enterMember"
              />
              <small v-else-if="item.uploadtime"
                >{{ formatDateWithYear(item.uploadtime) }} 上传</small
              >
            </div>
          </div>
        </div>
        <div v-else-if="section === 'albums' || section === 'recycleAlbums'" class="album-grid">
          <SpringGridSnow v-if="spring" :count="shown.length" />
          <div v-for="item in shown" :key="item.id" class="album-tile">
            <component
              :is="recycling ? 'div' : 'button'"
              class="album-cover"
              :type="recycling ? undefined : 'button'"
              :title="qzoneLabel(item.desc || item.name)"
              @click="!recycling && openAlbum(item, $event)"
            >
              <span class="cover card-image-wrapper">
                <el-image v-if="item.cover" :src="item.cover" fit="cover" alt="" loading="lazy">
                  <template #error><Images :size="24" aria-hidden="true" /></template>
                </el-image>
                <Images v-else :size="24" aria-hidden="true" />
                <span v-if="privacy.privacyMode && item.cover" class="qz-privacy-overlay"
                  ><EyeOff :size="16" aria-hidden="true"
                /></span>
              </span>
              <span class="cover-label"
                ><strong><QzoneDisplayName :name="item.name" /></strong
                ><small>{{ item.total }} 张</small></span
              >
            </component>
            <div class="album-details">
              <GroupIdentity
                v-if="item.creator"
                :uin="item.creator"
                :name="item.creatorName"
                :size="18"
                @enter="enterMember"
              />
              <small v-if="item.modifytime">{{ formatDateWithYear(item.modifytime) }} 更新</small>
            </div>
          </div>
        </div>
        <div v-else-if="section === 'files'" class="files">
          <EmptyState
            v-if="
              (items.length || allFiles !== null) &&
              !visibleFiles.length &&
              !error &&
              !searchLoginRequired
            "
            size="small"
            :icon="Search"
            :title="
              scanning
                ? '正在搜索…'
                : hasMore && allFiles === null
                  ? '已加载的文件中没有匹配项'
                  : '没有匹配的文件或文件夹'
            "
          />
          <div v-if="directories.length" class="folder-grid">
            <button
              v-for="item in directories"
              :key="item.id"
              class="open-folder"
              type="button"
              :title="qzoneLabel(item.name)"
              @click="changeFolder(item)"
            >
              <Folder :size="18" class="folder" aria-hidden="true" />
              <span><QzoneDisplayName :name="item.name" /></span>
              <ChevronRight :size="14" aria-hidden="true" />
            </button>
          </div>
          <div v-if="documents.length" class="file-heading" aria-hidden="true">
            <span>文件名</span>
            <span class="file-owner">上传人</span>
            <span class="file-updated">更新时间</span>
            <span>大小</span>
            <span class="file-downloads">下载次数</span>
          </div>
          <div
            v-for="item in documents"
            :key="JSON.stringify([item.path, item.id])"
            class="file-row"
          >
            <button
              type="button"
              class="open-file"
              :title="qzoneLabel(item.name)"
              :aria-label="'查看详情 ' + item.name"
              aria-haspopup="dialog"
              @click="selectedFile = item"
            >
              <span class="file-name">
                <component :is="fileIcon(item)" class="file-symbol" :size="18" aria-hidden="true" />
                <span class="file-detail">
                  <strong><QzoneDisplayName :name="item.name" /></strong>
                  <small v-if="item.path" :title="item.path" class="result-path">{{
                    item.path
                  }}</small>
                  <small v-if="item.owner || item.time" class="compact-meta">{{
                    [item.owner, item.time && formatDateWithYear(item.time)]
                      .filter(Boolean)
                      .join(' · ')
                  }}</small>
                </span>
              </span>
            </button>
            <div class="file-owner">
              <GroupIdentity
                v-if="item.ownerUin"
                :uin="item.ownerUin"
                :name="item.owner"
                @enter="enterMember"
              />
              <span v-else :title="qzoneLabel(item.owner)"
                ><QzoneDisplayName :name="item.owner || '—'"
              /></span>
            </div>
            <span class="file-updated">{{ formatDateWithYear(item.time) || '—' }}</span>
            <small>{{ formatBytes(item.size) }}</small>
            <small class="file-downloads">{{ item.downloads ?? '—' }}</small>
          </div>
        </div>
        <div v-else class="posts">
          <article v-for="(post, i) in shown" :key="post.id" class="post">
            <SeasonalSnowCap v-if="spring && !i" place="feed" />
            <div class="post-title">
              <span v-if="section === 'notices' && privacy.privacyMode">发布人已隐藏</span>
              <GroupIdentity
                v-else
                class="post-author"
                :uin="post.uin"
                :name="post.author"
                :size="34"
                @enter="enterMember"
              />
              <small v-if="post.time"
                >{{ formatDateWithYear(post.time) }} {{ formatTime(post.time) }}</small
              >
            </div>
            <div v-if="section === 'notices'" class="post-activity notice-header">
              <span v-if="post.pinned" class="notice-pin">置顶</span>
              <span v-if="post.toNew" class="notice-tag">发给新成员</span>
              <span v-if="post.confirm" class="notice-tag">需确认</span>
              <strong v-if="privacy.privacyMode">公告内容已隐藏</strong>
              <strong v-else-if="post.title"><QzoneDisplayName :name="post.title" /></strong>
              <small v-if="post.readLabel">{{ post.readLabel }}</small>
            </div>
            <div v-else class="post-activity">
              <span v-if="post.interaction">{{
                post.interaction === 'comment' ? '发表了评论' : '点了赞'
              }}</span>
              <span v-else-if="post.count"
                >上传了 {{ post.count }}
                {{ post.photos.some((p) => p.is_video) ? '项影像' : '张照片' }}</span
              >
              <button
                v-if="post.albumId"
                class="post-album"
                type="button"
                @click="
                  openAlbum({ id: post.albumId, name: post.albumName, total: post.total }, $event)
                "
              >
                <Images :size="14" aria-hidden="true" /><span
                  ><QzoneDisplayName :name="post.albumName || '查看相册'"
                /></span>
                <ChevronRight :size="13" aria-hidden="true" />
              </button>
              <button
                v-if="post.albumId && section === 'feeds' && (uploadBatch(post) || post.time)"
                class="post-album"
                type="button"
                @click="
                  openAlbum(
                    {
                      id: post.albumId,
                      name: post.albumName,
                      total: post.total,
                      filterBatch: uploadBatch(post),
                      filterDay: uploadBatch(post) ? '' : photoDay(post.time * 1000)
                    },
                    $event
                  )
                "
              >
                {{ uploadBatch(post) ? '查看这次上传' : '查看当天照片' }}
              </button>
            </div>
            <p v-if="post.text && (section !== 'notices' || !privacy.privacyMode)">
              <QzoneDisplayName :name="post.text" />
            </p>
            <small v-if="post.photos.length && post.count > post.photos.length"
              >预览 {{ post.photos.length }} 项，共 {{ post.count }} 项</small
            >
            <div
              v-if="post.photos.length && (section !== 'notices' || !privacy.privacyMode)"
              class="post-images"
              :class="{
                pair: [2, 4].includes(post.photos.length),
                single: post.photos.length === 1
              }"
            >
              <button
                v-for="(image, index) in post.photos"
                :key="image.id"
                type="button"
                class="cover card-image-wrapper"
                :aria-label="'预览第 ' + (index + 1) + ' 项'"
                @click="previewPost(post, index)"
              >
                <el-image :src="image.pre" fit="cover" loading="lazy" alt="">
                  <template #error><Images :size="22" aria-hidden="true" /></template>
                </el-image>
                <CirclePlay v-if="image.is_video" class="play" :size="22" aria-hidden="true" />
                <span v-if="privacy.privacyMode" class="qz-privacy-overlay"
                  ><EyeOff :size="16" aria-hidden="true"
                /></span>
              </button>
            </div>
            <footer
              v-if="
                post.likes || post.comments || post.likers?.length || post.inlineComments?.length
              "
            >
              <div v-if="post.likes || post.likers?.length" class="post-likes">
                <span class="interaction-count"
                  ><ThumbsUp :size="14" aria-hidden="true" />{{
                    post.likes || post.likers.length
                  }}
                  人赞</span
                >
                <GroupIdentity
                  v-for="(person, index) in post.likers"
                  :key="index"
                  :uin="person.uin"
                  :name="person.name"
                  :compact="post.likers.length > 4"
                  @enter="enterMember"
                />
                <small v-if="post.likes > (post.likers?.length || 0)">{{
                  post.likers?.length ? '仅显示可见的点赞人' : '暂无可见名单'
                }}</small>
              </div>
              <div v-if="post.comments || post.inlineComments?.length" class="post-replies">
                <span class="interaction-count"
                  ><MessageSquare :size="14" aria-hidden="true" />{{
                    post.comments || post.inlineComments.length
                  }}
                  条评论</span
                >
                <div
                  v-for="(comment, index) in post.inlineComments"
                  :key="comment.id || index"
                  class="comment-thread"
                >
                  <div
                    v-for="(line, n) in [comment, ...(comment.responses || [])]"
                    :key="n"
                    class="comment-line"
                    :class="{ response: n }"
                  >
                    <GroupIdentity
                      :uin="line.uin"
                      :name="line.name"
                      :size="n ? 18 : 22"
                      @enter="enterMember"
                    />
                    <small v-if="line.publishedAt"
                      >{{ formatDateWithYear(line.publishedAt) }}
                      {{ formatTime(line.publishedAt) }}</small
                    >
                    <p><QzoneDisplayName :name="line.text" /></p>
                  </div>
                  <small v-if="comment.expectedReplyCount > comment.responses?.length"
                    >另有
                    {{ comment.expectedReplyCount - comment.responses.length }} 条回复未返回</small
                  >
                </div>
                <small v-if="post.comments > (post.inlineComments?.length || 0)">{{
                  post.inlineComments?.length ? '仅显示可见的评论' : '暂无可见评论内容'
                }}</small>
              </div>
            </footer>
          </article>
        </div>
        <EmptyState
          v-if="error"
          :title="fileLoginRequired ? title + '需要验证' : '读取失败'"
          :description="error"
          semantic-role="alert"
          size="small"
        >
          <el-button
            v-if="fileLoginRequired && section === 'notices'"
            type="primary"
            :loading="noticeLogin"
            @click="verifyNotices"
            >验证群登录</el-button
          >
          <el-button v-else-if="fileLoginRequired" type="primary" @click="verifying = true"
            >扫码验证</el-button
          >
          <el-button @click="retryPage">重试</el-button>
        </EmptyState>
        <div v-if="canContinue" ref="loadTrigger" class="more" role="status">
          {{ loading ? '正在读取…' : '' }}
        </div>
      </div>
      <div v-if="section === 'files' && group" class="file-stats">
        <span v-if="!fileStats">{{ statsPending ? '正在统计群文件…' : '暂无群文件统计信息' }}</span>
        <span v-if="fileStats?.count != null">全群 {{ fileStats.count }} 个文件</span>
        <template v-if="fileStats?.total">
          <progress :value="fileStats.used" :max="fileStats.total" aria-label="群文件空间用量" />
          <span>{{ formatBytes(fileStats.used) }} / {{ formatBytes(fileStats.total) }}</span>
        </template>
      </div>
    </div>
    <GroupLoginDialog v-if="verifying" @close="verifying = false" @verified="onVerified" />
    <GroupFileDialog
      v-if="selectedFile && group"
      :file="selectedFile"
      :path="group.name + ' / ' + (selectedFile.path || folderPath)"
      @enter="enterMember"
      @close="selectedFile = null"
    />
    <MediaPreview
      :visible="preview.visible"
      :items="preview.items"
      :initial-index="preview.index"
      :download-item="recycling ? null : downloadPostPhoto"
      @update:visible="preview = { ...preview, visible: $event }"
    />
  </section>
</template>

<script setup>
import { qzoneLabel } from '@shared/qzone-text.mjs'
import QzoneDisplayName from '@renderer/components/QzoneDisplayName/index.vue'
import { walkGroupFiles } from '@shared/group-file.mjs'
import { uploadBatch, photoDay } from '@shared/album-filters.mjs'
import { computed, inject, nextTick, onBeforeUnmount, provide, ref, shallowRef, watch } from 'vue'
import {
  AtSign,
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  Copy,
  ThumbsUp,
  Trash2,
  History,
  EyeOff,
  FileText,
  FileImage,
  FileSpreadsheet,
  FileArchive,
  Folder,
  Images,
  MessageSquare,
  Megaphone,
  Search,
  UsersRound
} from '@lucide/vue'
import GroupIdentity from './group-identity.vue'
import Main from './main.vue'
import GroupLoginDialog from './group-login-dialog.vue'
import GroupFileDialog from './group-file-dialog.vue'
import GroupArchiveAction from './group-archive-action.vue'
import AppRefreshButton from '@renderer/components/AppRefreshButton/index.vue'
import ModuleHeader from '@renderer/components/ModuleHeader/index.vue'
import MediaPreview from '@renderer/components/MediaPreview/index.vue'
import EmptyState from '@renderer/components/EmptyState/index.vue'
import LoadingState from '@renderer/components/LoadingState/index.vue'
import { CONTACT_SCOPE, useFriendStore } from '@renderer/store/friend.store'
import { useUserStore } from '@renderer/store/user.store'
import { usePrivacyStore } from '@renderer/store/privacy.store'
import { copyToClipboard, generateUniqueAlbumName } from '@renderer/utils'
import { formatBytes, formatDateWithYear, formatTime } from '@renderer/utils/formatters'
import { buildMediaDetailRows } from '@renderer/utils/mediaDetails'
import { resolveSelfQzoneUin } from '@renderer/utils/qzone-identity'
import { groupFileLoginRequired, groupFileSorts, groupFileType } from '@shared/group-file.mjs'
import { toIpcSafeValue } from '@shared/ipc-payload'
import { batchTaskIds } from '@renderer/utils/downloadBatch'

const props = defineProps({ section: { type: String, required: true } })
const emit = defineEmits(['change-section', 'enter-friend', 'return-self'])
const tabs = {
  albums: ['群相册', '暂无可见的群相册', Images],
  feeds: ['群动态', '暂无可见的群动态', MessageSquare],
  notices: ['群公告', '暂无可见的群公告', Megaphone],
  related: ['与我相关', '暂无与你相关的群动态', AtSign],
  files: ['群文件', '暂无可见的文件', Folder],
  members: ['群成员', '暂无可见的群成员', UsersRound]
}
const recycleTabs = {
  recyclePhotos: ['已删除的影像', '暂无可见的已删除影像', Images],
  recycleAlbums: ['已删除的相册', '暂无可见的已删除相册', Folder],
  deletions: ['谁删除了群影像', '暂无可见的删除记录', History]
}
const config = { ...tabs, ...recycleTabs }
const recycling = computed(() => Object.hasOwn(recycleTabs, props.section))
const title = computed(() => config[props.section][0])
const emptyTitle = computed(() => config[props.section][1])
const emptyIcon = computed(() => config[props.section][2])
const theme = inject('activeThemeId', null)
const spring = computed(() => theme?.value === 'spring-festival-dark')
const friends = useFriendStore()
const user = useUserStore()
const privacy = usePrivacyStore()
const group = computed(() => friends.selectedQQGroup)
const members = computed(() => props.section === 'members')
const selectedFile = shallowRef(null)
const fileTypes = ['全部类型', '文件夹', '文档', '图片', '影音', '压缩包', '其他']
const fileType = ref(fileTypes[0])
const fileIcons = { 文件夹: Folder, 图片: FileImage, 影音: CirclePlay, 压缩包: FileArchive }
const fileIcon = (item) =>
  fileIcons[groupFileType(item)] || (/\.(xlsx?|csv)$/i.test(item.name) ? FileSpreadsheet : FileText)
const items = shallowRef([])
const folders = shallowRef([])
const fileQuery = ref('')
const sort = ref('default')
const scanning = ref(false)
const filtering = computed(() => !!fileQuery.value.trim() || fileType.value !== fileTypes[0])
const collectionQuery = ref('')
const deletionKind = ref('')
const deletionDay = ref('')
const mine = ref(false)
const toggleMine = () => {
  mine.value = !mine.value
  resetScroll()
}
const shown = computed(() =>
  items.value.filter((entry) => {
    if (mine.value && entry.uin !== resolveSelfQzoneUin(user)) return false
    if (deletionKind.value && entry.kind !== deletionKind.value) return false
    if (deletionDay.value && photoDay(entry.time * 1000) !== deletionDay.value) return false
    const term = collectionQuery.value.trim().toLowerCase()
    return (
      !term ||
      [
        entry.author,
        entry.name,
        entry.title,
        entry.text,
        entry.desc,
        entry.albumName,
        entry.ownername,
        entry.creatorName
      ].some((field) => field?.toLowerCase().includes(term))
    )
  })
)
const allFiles = shallowRef(null)
const globalStatus = ref('')
const searchLoginRequired = ref(false)
const visibleFiles = computed(() => {
  const files = allFiles.value ?? items.value
  if (!filtering.value) return files
  const term = fileQuery.value.trim().toLowerCase()
  return files.filter((item) => {
    if (fileType.value !== fileTypes[0] && groupFileType(item) !== fileType.value) return false
    return (
      !term ||
      item.path?.toLowerCase().includes(term) ||
      item.name.toLowerCase().includes(term) ||
      item.owner?.toLowerCase().includes(term)
    )
  })
})
const directories = computed(() => visibleFiles.value.filter((item) => item.folder))
const documents = computed(() => visibleFiles.value.filter((item) => !item.folder))
const folderPath = computed(() => ['全部文件', ...folders.value.map((f) => f.name)].join(' / '))
const album = ref(null)
const albumView = ref(null)
const loading = ref(false)
const error = ref('')
const verifying = ref(false)
const noticeLogin = ref(false)
const profilesUnavailable = ref('')
const profileRetry = ref(0)
const joinDate = new Intl.DateTimeFormat('zh-CN')
async function verifyMembers() {
  noticeLogin.value = true
  try {
    await window.QzoneAPI.verifyGroupLogin()
    profileRetry.value++
  } catch {
    profilesUnavailable.value = 'login'
  } finally {
    noticeLogin.value = false
  }
}
watch(
  [() => members.value && group.value?.id, () => friends.groupMembers, profileRetry],
  ([id, rows], _, onCleanup) => {
    profilesUnavailable.value = ''
    if (!id || !rows?.length) return
    let active = true
    const byUin = new Map(rows.map((m) => [m.uin, m]))
    let start = 0
    let pending = false
    let complete = false
    const update = async () => {
      if (pending || complete || !active || profilesUnavailable.value) return
      pending = true
      try {
        while (active && start < friends.visibleQQGroupMembers.length) {
          const response = await window.QzoneAPI.getGroupPage(
            { section: 'memberProfiles', groupId: id, start },
            { background: true }
          )
          if (!active) return
          const data = response?.data
          if (response.code !== 0 || !Array.isArray(data?.items)) throw response
          for (const profile of data.items) {
            const m = byUin.get(profile.uin)
            if (m) Object.assign(m, profile)
          }
          if (!data.hasMore || !(data.next > start)) {
            complete = true
            break
          }
          start = data.next
        }
      } catch (e) {
        if (active)
          profilesUnavailable.value =
            Number(e?.code) === groupFileLoginRequired.code ? 'login' : 'error'
      } finally {
        pending = false
      }
    }
    const stop = watch(() => friends.visibleQQGroupMembers.length, update, { immediate: true })
    onCleanup(() => {
      active = false
      stop()
    })
  },
  { immediate: true }
)

async function verifyNotices() {
  if (noticeLogin.value) return
  noticeLogin.value = true
  const current = generation
  try {
    await window.QzoneAPI.verifyGroupLogin()
    if (current === generation) await load()
  } catch (e) {
    if (current === generation) error.value = e.message || '群验证未完成'
  } finally {
    noticeLogin.value = false
  }
}
const fileLoginRequired = ref(false)
const scroll = ref(null)
const preview = shallowRef({ visible: false, items: [], index: 0 })
const hasMore = ref(false)
const summary = computed(() => {
  if (!group.value) return ''
  if (members.value)
    return friends.groupMembersLoading ? '' : friends.filteredQQGroupMembers.length + ' 位成员'
  if (allFiles.value !== null) return visibleFiles.value.length + ' 个文件'
  if (!items.value.length) return ''
  if (props.section === 'files') {
    const count = (hasMore.value || error.value ? '已加载 ' : '共 ') + items.value.length + ' 项'
    return filtering.value ? visibleFiles.value.length + ' 项匹配 · ' + count : count
  }
  if (props.section === 'recyclePhotos') return items.value.length + ' 项影像'
  if (props.section === 'albums' || props.section === 'recycleAlbums')
    return items.value.length + ' 本 · ' + items.value.reduce((n, a) => n + a.total, 0) + ' 张'
  return items.value.length + ' 条'
})
let start = 0
let cursor = ''
let generation = 0
let returnFocus
provide('refreshAlbumCallback', () => albumView.value?.refreshCurrentAlbum())

const load = async () => {
  if (!group.value || loading.value) return
  const current = generation
  loading.value = true
  error.value = ''
  fileLoginRequired.value = false
  try {
    const read = () =>
      window.QzoneAPI.getGroupPage(
        {
          groupId: group.value.id,
          section: props.section,
          sort: sort.value,
          folderId: folders.value.at(-1)?.id || '/',
          start,
          cursor
        },
        { background: true }
      )
    let response
    try {
      response = await read()
    } catch (err) {
      if (current !== generation || !recycling.value || Number(err?.code) !== -10001) throw err
      await new Promise((resolve) => setTimeout(resolve, 1200))
      if (current !== generation) return
      response = await read()
    }
    if (current !== generation) return
    const { data } = response
    const known = new Set(items.value.map((i) => i.id))
    const fresh = data.items.filter((i) => {
      if (known.has(i.id)) return false
      known.add(i.id)
      return true
    })
    if (!fresh.length && data.hasMore) throw new Error('分页没有返回新内容，请刷新后重试')
    items.value = items.value.concat(fresh)
    hasMore.value = data.hasMore
    start = data.next
    cursor = data.cursor
  } catch (e) {
    if (current !== generation) return
    fileLoginRequired.value =
      ['files', 'notices'].includes(props.section) && Number(e.code) === groupFileLoginRequired.code
    error.value = e.message || '请检查网络和群访问权限后重试'
  } finally {
    if (current === generation) loading.value = false
  }
}
// 只在显式搜索时顺序翻页，保留已读记录；不调用范围不确定的跨群搜索接口。
let searchId = 0
const stopSearch = () => {
  if (scanning.value && allFiles.value !== null) globalStatus.value = '已停止，仅显示已查文件'
  searchId++
  scanning.value = false
  searchLoginRequired.value = false
}
const toggleGlobal = async () => {
  stopSearch()
  resetScroll()
  if (allFiles.value !== null) {
    allFiles.value = null
    return
  }
  const id = searchId
  const groupId = group.value.id
  const active = () => id === searchId && group.value?.id === groupId
  allFiles.value = []
  globalStatus.value = '正在搜索全群'
  scanning.value = true
  try {
    await walkGroupFiles({
      active,
      read: async (folderId, start) => {
        const response = await window.QzoneAPI.getGroupPage(
          { groupId, section: 'files', folderId, start, sort: sort.value },
          { background: true }
        )
        if (response.code) throw Object.assign(new Error(response.message), { code: response.code })
        return response.data
      },
      onPage: (files) => {
        allFiles.value = allFiles.value.concat(files)
      }
    })
    if (active()) globalStatus.value = '全群搜索完成'
  } catch (err) {
    if (!active()) return
    searchLoginRequired.value = Number(err.code) === groupFileLoginRequired.code
    globalStatus.value = searchLoginRequired.value
      ? '请验证群文件登录，完成后将重新搜索'
      : '部分目录未读完，请返回目录重试'
  } finally {
    if (active()) scanning.value = false
  }
}
const searchDirectory = async (event) => {
  if (allFiles.value !== null) return
  if (event?.isComposing) return
  if (scanning.value) return stopSearch()
  if (!filtering.value || !hasMore.value || loading.value) return
  const id = ++searchId
  scanning.value = true
  while (id === searchId && hasMore.value) {
    await load()
    if (id !== searchId || error.value || !hasMore.value) break
    await new Promise((resolve) => setTimeout(resolve, 220))
  }
  if (id === searchId) scanning.value = false
}
const onFileInput = () => {
  if (allFiles.value === null) stopSearch()
  resetScroll()
}
const resetScroll = () => {
  if (scroll.value) scroll.value.scrollTop = 0
}
const loadTrigger = ref(null)
const canContinue = computed(() => {
  if (allFiles.value !== null || album.value || !group.value || scanning.value || error.value)
    return false
  if (members.value) return !friends.groupError && friends.hasMoreQQGroupMembers
  return hasMore.value
})
// 列表过短或窗口放大也会触发触底。换群、进入相册、检索及异常期间停止翻页。
watch(
  [
    scroll,
    loadTrigger,
    loading,
    () => (members.value ? friends.visibleQQGroupMembers.length : 0),
    filtering,
    () => props.section,
    () => group.value?.id
  ],
  ([root, marker, busy], _, onCleanup) => {
    if (!root || !marker || busy) return
    const current = generation
    let active = true
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (
          !active ||
          !entry.isIntersecting ||
          !canContinue.value ||
          current !== generation ||
          loading.value
        )
          return
        // 已输入筛选条件时，短列表由“搜索此目录”控制，避免每次键入都自动扫完整个目录。
        if (filtering.value && root.scrollHeight <= root.clientHeight) return
        if (members.value) friends.loadMoreQQGroupMembers()
        else load()
      },
      { root, rootMargin: '0px 0px 96px 0px' }
    )
    observer.observe(marker)
    onCleanup(() => {
      active = false
      observer.disconnect()
    })
  },
  { flush: 'post' }
)
const searchMembers = (value) => {
  friends.setScopeSearchQuery(CONTACT_SCOPE.GROUPS, value)
  friends.resetQQGroupMemberPagination()
  resetScroll()
}
const enterMember = (member) => {
  if (String(member.uin) === String(resolveSelfQzoneUin(user))) return emit('return-self')
  emit('enter-friend', {
    ...member,
    name: member.name || member.remark || 'QQ ' + member.uin,
    score: null,
    source: 'qq-group',
    groupName: group.value.name
  })
}
const fileStats = shallowRef(null)
const statsPending = ref(false)
let statsVersion = 0
const fetchFileStats = async () => {
  const version = ++statsVersion
  statsPending.value = true
  const groupId = group.value.id
  try {
    const { data } = await window.QzoneAPI.getGroupPage(
      { groupId, section: 'fileStats' },
      { background: true }
    )
    if (group.value?.id === groupId && version === statsVersion)
      fileStats.value = data?.count != null || data?.total ? data : null
  } catch {
    // 统计信息不可用不影响文件夹浏览。
  } finally {
    if (version === statsVersion) statsPending.value = false
  }
}
const retryPage = () => {
  if (props.section === 'files' && !fileStats.value && !statsPending.value) fetchFileStats()
  load()
}
const onVerified = () => {
  verifying.value = false
  if (props.section === 'files' && group.value) {
    fetchFileStats()
    if (searchLoginRequired.value) {
      allFiles.value = null
      toggleGlobal()
    } else load()
  }
}
const reload = (force = false, preserveQuery = false) => {
  stopSearch()
  allFiles.value = null
  generation++
  if (!preserveQuery) {
    fileQuery.value = ''
    fileType.value = fileTypes[0]
  }
  start = 0
  cursor = ''
  hasMore.value = false
  items.value = []
  loading.value = false
  error.value = ''
  resetScroll()
  if (!group.value) return
  if (props.section === 'files' && (force || (!folders.value.length && !fileStats.value)))
    fetchFileStats()
  if (members.value) return friends.fetchQQGroupMembers(group.value, { force })
  load()
}
// 只保留当前群各栏的浏览进度。切群时释放旧页，迟到的响应不得覆盖当前栏。
const pages = new Map()
const snapshot = () => ({
  start,
  cursor,
  items: items.value,
  hasMore: hasMore.value,
  query: fileQuery.value,
  type: fileType.value,
  error: error.value,
  pending: loading.value,
  sort: sort.value,
  top: scroll.value?.scrollTop || 0
})
const restore = async (page) => {
  stopSearch()
  sort.value = page.sort
  const current = ++generation
  start = page.start
  cursor = page.cursor
  hasMore.value = page.hasMore
  items.value = page.items
  fileQuery.value = page.query
  fileType.value = page.type
  error.value = page.error
  loading.value = false
  await nextTick()
  if (current === generation && scroll.value) scroll.value.scrollTop = page.top
}
watch(
  [() => props.section, () => group.value?.id],
  ([key, id], [previous, oldId]) => {
    verifying.value = false
    fileLoginRequired.value = false
    stopSearch()
    allFiles.value = null
    collectionQuery.value = ''
    deletionKind.value = ''
    deletionDay.value = ''
    mine.value = false
    if (id !== oldId) {
      pages.clear()
      fileStats.value = null
      statsPending.value = false
      statsVersion++
      sort.value = 'default'
    } else if (
      previous &&
      (previous !== 'members' || (!friends.groupError && !friends.groupMembersLoading))
    ) {
      pages.set(previous, { ...snapshot(), folders: folders.value })
    }
    album.value = null
    selectedFile.value = null
    preview.value = { visible: false, items: [], index: 0 }
    const saved = pages.get(key)
    pages.delete(key)
    folders.value = saved?.folders || []
    if (saved) {
      restore(saved)
      if (saved.error || (saved.pending && !saved.items.length)) retryPage()
    } else reload()
  },
  { immediate: true }
)
onBeforeUnmount(() => {
  statsVersion++
  stopSearch()
  allFiles.value = null
  generation++
})
// 返回上一级时沿用已加载的页和滚动位置，避免大目录从第一项重新翻页。
const changeFolder = async (folder, index = folders.value.length - 1) => {
  if (folder) {
    folders.value = [
      ...folders.value,
      {
        id: folder.id,
        name: folder.name,
        ...snapshot(),
        focusIndex: directories.value.findIndex((f) => f.id === folder.id)
      }
    ]
    reload()
    return
  }
  allFiles.value = null
  const parent = folders.value[index]
  if (!parent) return
  folders.value = folders.value.slice(0, index)
  await restore(parent)
  if (scroll.value && items.value === parent.items)
    scroll.value.querySelectorAll('.open-folder')[parent.focusIndex]?.focus({ preventScroll: true })
}
const asAlbum = (item) => ({
  ...item,
  groupId: group.value.id,
  albumId: item.id,
  id: 'group-' + group.value.id + '-' + item.id,
  name: item.name || '未命名相册'
})
const openAlbum = (item, event) => {
  returnFocus = event.currentTarget
  album.value = asAlbum(item)
}
const setAlbumInfo = (info) => {
  if (!album.value) return
  if (info.creator && !info.creatorName) {
    const member = friends.groupMembers.find((m) => String(m.uin) === info.creator)
    if (member?.name) info = { ...info, creatorName: member.name }
  }
  Object.assign(album.value, info)
  if (props.section === 'albums') {
    items.value = items.value.map((item) =>
      item.id === album.value.albumId ? { ...item, ...info } : item
    )
  }
}
const closeAlbum = async () => {
  album.value = null
  await nextTick()
  returnFocus?.focus({ preventScroll: true })
}
const previewRecycled = (item) => {
  const photos = shown.value.filter((entry) => entry.url)
  preview.value = {
    visible: true,
    index: photos.indexOf(item),
    items: photos.map((photo) => ({
      type: 'image',
      src: photo.url,
      thumb: photo.pre,
      title: photo.name || photo.desc || '已删除的影像',
      details: buildMediaDetailRows(photo, {
        uploader: photo.ownername,
        commentCount: photo.commentNum
      })
    }))
  }
}
const previewPost = (post, index) => {
  preview.value = {
    visible: true,
    index,
    items: post.photos.map((photo) => ({
      type: photo.is_video ? 'video' : 'image',
      src: photo.is_video ? photo.video_download_url : photo.url,
      thumb: photo.pre,
      title: photo.name || post.title || post.albumName,
      details: buildMediaDetailRows(photo, {
        albumName: post.albumName,
        uploader:
          photo.ownername ||
          (photo.owner ? 'QQ ' + photo.owner : post.interaction ? '' : post.author),
        commentCount: photo.commentNum,
        likeCount: photo.praiseNum
      }),
      photo,
      album: asAlbum({ id: post.albumId || post.id, name: post.albumName || '群动态' })
    }))
  }
}
const downloadPostPhoto = async ({ photo, album: source }) => {
  if (photo.is_video && !photo.video_download_url) throw new Error('群动态没有提供视频下载地址')
  const result = await window.QzoneAPI.download.addAlbum(
    toIpcSafeValue({
      album: { id: source.id, name: generateUniqueAlbumName(source), total: 1 },
      photos: [photo],
      groupId: source.groupId,
      uin: resolveSelfQzoneUin(user)
    })
  )
  if (!batchTaskIds(result).length) throw new Error('加入下载队列失败')
}
</script>
<style scoped>
.group-space,
.collection {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  flex: 1;
  color: var(--theme-text-primary);
  font-size: 13px;
}
.group-album {
  flex: 1;
  min-height: 0;
}
.collection > .collection-loading {
  flex: 1;
  min-height: 0;
}
.group-scroll {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  overflow-anchor: none;
  scroll-behavior: auto;
  padding: 20px 24px 32px;
}
.cover-label strong,
.file-detail > *,
.album-path span,
.post-album span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  min-width: 0;
}
.group-tabs {
  display: flex;
  flex: none;
  overflow-x: auto;
  border-bottom: 1px solid var(--theme-border-subtle);
  padding-inline: 20px;
  gap: 4px;
}
.group-tabs button {
  flex: none;
  padding: 0 12px;
  height: 43px;
  color: var(--theme-text-muted);
  border-bottom: 2px solid transparent;
  outline-offset: -3px;
}
.group-tabs button[aria-pressed='true'] {
  color: var(--theme-text-primary);
  font-weight: 600;
  border-color: var(--theme-brand-accent);
}
.group-tabs button[aria-pressed='true'] svg {
  color: var(--theme-brand-accent);
}
:deep(.empty-state) {
  margin: auto;
}
.group-scroll > .empty-state:only-child {
  min-height: 100%;
}
.group-space :deep(.empty-actions .el-button) {
  min-width: 76px;
  padding: 0 18px;
  min-height: 32px;
}
button:where(:not(.spring-snow-cap, .el-button, .group-identity)) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
  padding: 0;
  min-width: 0;
}
button:focus-visible {
  outline: 2px solid var(--theme-focus);
  outline-offset: 2px;
}
button:hover,
.folder {
  color: var(--theme-brand-accent);
}
button svg {
  flex-shrink: 0;
}
.album-path,
.post-title,
.cover-label,
.file-row {
  display: flex;
  align-items: center;
  gap: 12px;
}
.album-path {
  flex: none;
  padding: 8px 22px;
  border-bottom: 1px solid var(--theme-border-subtle);
  color: var(--theme-text-secondary);
  font-size: 12px;
}
.album-path button {
  flex: none;
  min-height: 26px;
  color: var(--theme-brand-accent);
}
.album-path button:hover {
  text-decoration: underline;
}
.group-heading :deep(.content-module-heading) {
  display: grid;
  grid-template-columns: minmax(0, auto) auto;
  align-items: center;
  gap: 3px 12px;
  min-width: 0;
  margin-right: auto;
}
.group-heading :deep(.content-module-title) {
  grid-column: 1;
}
.group-heading :deep(.content-module-subtitle) {
  grid-column: 2;
}
.group-heading .group-number {
  grid-row: 2;
  grid-column: 1 / -1;
  color: var(--theme-text-muted);
  font-size: 11px;
  justify-self: start;
  font-variant-numeric: tabular-nums;
}
.group-heading .group-number:hover {
  color: var(--theme-brand-accent);
}
.album-path .directory-label button {
  display: block;
  flex: 0 1 auto;
}
.directory-label svg {
  flex: none;
}
.group-space {
  container-type: inline-size;
}
.group-heading .album-back {
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: none;
  color: var(--theme-text-secondary);
  background: var(--theme-surface-soft);
  border: 1px solid var(--theme-border-strong);
  border-radius: var(--theme-radius-lg);
}
.group-heading .album-back:hover {
  color: var(--theme-brand-accent);
  background: var(--theme-brand-soft);
  border-color: var(--theme-brand-border);
}
.notice-header strong {
  color: var(--theme-text-primary);
  font-size: 15px;
  overflow-wrap: anywhere;
}
.notice-header small {
  margin-inline-start: auto;
}
.profile-hint {
  grid-column: 1/-1;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--theme-text-muted);
}
.notice-tag {
  padding: 1px 6px;
  border-radius: 5px;
  border: 1px solid var(--theme-border);
  color: var(--theme-text-secondary);
  font-size: 12px;
}
.notice-pin {
  border-radius: 5px;
  background: color-mix(in srgb, var(--theme-brand-accent) 12%, transparent);
  color: var(--theme-brand-accent);
  font-size: 12px;
  padding: 2px 7px;
}
@container (max-width: 800px) {
  .group-heading :deep(.content-module-subtitle) {
    display: none;
  }
  .group-space .group-tabs button {
    padding-inline: 6px;
  }
  .file-controls .directory-label {
    flex-basis: calc(100% - 96px);
  }
  .file-controls .file-filter {
    flex: 1 1 120px;
  }
}
@container (max-width: 660px) {
  .group-heading .is-group {
    display: none;
  }
  .group-space .group-tabs {
    padding-inline: 8px;
    gap: 0;
  }
  .group-space .group-tabs button {
    flex: 1;
    font-size: 12px;
    padding-inline: 4px;
    white-space: nowrap;
  }
  .group-tabs svg {
    display: none;
  }
}
.directory-label {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 1 1 108px;
}
.album-path .file-filter {
  flex: 0 1 173px;
  min-width: 126px;
}
.album-path .file-sort {
  flex: 0 0 100px;
}
.album-path > span:first-child:not(.directory-label) {
  margin-right: auto;
}
.album-path button:disabled {
  color: var(--theme-text-muted);
  cursor: default;
}
.album-path {
  flex-wrap: wrap;
}
.album-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(152px, 1fr));
  gap: 20px 14px;
}
.album-tile {
  position: relative;
  min-width: 0;
}
.album-details.recycled-by {
  margin-top: auto;
  padding-top: 8px;
  font-size: 12px;
}
.recycle-grid .album-tile {
  display: flex;
  flex-direction: column;
}
.album-details {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  align-items: center;
  padding: 4px 2px 0;
  color: var(--theme-text-secondary);
  font-size: 11px;
}
.album-cover {
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 9px;
  text-align: left;
  border-radius: var(--theme-radius-md);
}
.cover {
  display: grid;
  place-items: center;
  overflow: hidden;
  position: relative;
  aspect-ratio: 1;
  width: 100%;
  border-radius: var(--theme-radius-md);
  background: var(--theme-surface-soft);
  color: var(--theme-text-muted);
}
.cover .el-image {
  position: absolute;
  inset: 0;
  height: 100%;
  width: 100%;
}
.play {
  position: relative;
  border-radius: 50%;
  background: var(--theme-backdrop);
  color: var(--theme-text-primary);
}
.cover :deep(.el-image__wrapper) {
  display: grid;
  place-items: center;
}
button.album-cover:hover .cover,
button.cover:hover {
  outline: 2px solid var(--theme-brand-border);
}
.cover-label {
  min-width: 0;
  justify-content: space-between;
  gap: 6px;
  padding: 0 2px;
}
small {
  color: var(--theme-text-muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.cover-label small,
.file-row small,
.member-row .el-avatar {
  flex: none;
}
.post {
  position: relative;
  padding: 16px;
  border-radius: var(--theme-radius-lg);
  background: var(--theme-surface-soft);
  border: 1px solid var(--theme-border-subtle);
  margin-bottom: 14px;
}
.post-title {
  flex-wrap: wrap;
  gap: 8px;
}
.post-title .post-author {
  font-size: 14px;
  font-weight: 600;
  gap: 9px;
}
.post-title small {
  margin-left: auto;
}
.post-activity,
.post-likes,
.comment-line,
.interaction-count {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  align-items: center;
}
.post-activity {
  color: var(--theme-text-secondary);
  margin-top: 8px;
  gap: 6px;
}
.post-activity:empty {
  display: none;
}
.post-activity .post-album {
  color: var(--theme-brand-accent);
  max-width: 100%;
  min-height: 24px;
}
.post-album:hover span {
  text-decoration: underline;
}
.post > p {
  line-height: 1.6;
}
.post p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin: 10px 0 0;
}
.post-images {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  max-width: 396px;
  gap: 6px;
  margin-top: 12px;
}
.post-images.single {
  grid-template-columns: minmax(0, 1fr);
  max-width: 236px;
}
.post-images.pair {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  max-width: 262px;
}
footer {
  display: grid;
  gap: 12px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--theme-border-subtle);
  font-size: 12px;
  color: var(--theme-text-secondary);
}
.interaction-count {
  color: var(--theme-text-muted);
  gap: 5px;
}
.post-likes .group-identity,
.comment-line .group-identity {
  max-width: min(100%, 180px);
  color: var(--theme-text-primary);
}
.post-replies {
  display: grid;
  gap: 10px;
}
.comment-line p {
  width: 100%;
  padding-left: 28px;
  margin: 0;
  line-height: 1.6;
}
.comment-line.response {
  margin: 8px 0 0 28px;
}
.comment-line.response p {
  padding-left: 24px;
}
.members-grid {
  display: grid;
  gap: 6px 12px;
  grid-template-columns: repeat(auto-fill, minmax(208px, 1fr));
}
.members-grid .member-row {
  text-align: left;
  padding: 9px 10px;
  gap: 12px;
  min-height: 57px;
  border-radius: var(--theme-radius-md);
  outline-offset: -2px;
}
.file-detail > .member-dates {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
  font-size: 11px;
  color: var(--theme-text-muted);
  font-variant-numeric: tabular-nums;
}
.member-row:hover,
.file-row:hover,
.open-folder:hover {
  background: var(--theme-surface-hover);
}
.file-detail {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.file-detail strong {
  font-weight: 500;
  color: var(--theme-text-primary);
}
.file-symbol,
.members-grid .member-row > svg {
  color: var(--theme-text-muted);
}
.files {
  --file-columns: minmax(0, 1fr) 122px 116px 78px;
  container-type: inline-size;
}
.folder-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 176px), 1fr));
  gap: 8px;
  margin-bottom: 16px;
}
.folder-grid .open-folder {
  padding: 10px 12px;
  border-radius: var(--theme-radius-md);
  border: 1px solid var(--theme-border-subtle);
  background: var(--theme-surface-soft);
  gap: 9px;
}
.folder-grid .open-folder:hover {
  border-color: var(--theme-brand-border);
  background: var(--theme-brand-soft);
}
.open-folder span,
.file-owner,
.directory-label strong,
.directory-label button {
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
}
.open-folder span {
  flex: 1;
  text-align: left;
}
.open-folder svg:last-child {
  color: var(--theme-text-muted);
}
.file-row,
.file-heading {
  gap: 0;
  color: var(--theme-text-secondary);
  border-bottom: 1px solid var(--theme-border-subtle);
  padding: 0 8px;
  display: grid;
  text-align: left;
  align-items: center;
  grid-template-columns: var(--file-columns) 68px;
}
.file-row .open-file {
  text-align: left;
  min-height: 48px;
  outline-offset: -2px;
}
.file-heading {
  height: 32px;
  color: var(--theme-text-muted);
  font-size: 11px;
}
.file-downloads {
  text-align: right;
  white-space: nowrap;
}
.file-name {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding-right: 16px;
}
.file-owner,
.file-updated {
  color: var(--theme-text-muted);
  font-size: 12px;
  padding-right: 8px;
}
.compact-meta {
  display: none;
}
.open-file:hover strong {
  color: var(--theme-brand-accent);
}
@container (max-width: 620px) {
  .file-row,
  .file-heading {
    --file-columns: minmax(0, 1fr) 72px;
  }
  .file-owner,
  .file-updated {
    display: none;
  }
  .compact-meta {
    display: inline;
  }
}
.more {
  min-height: 1px;
  color: var(--theme-text-muted);
  text-align: center;
  font-size: 12px;
}
.group-tabs .recycle-tab {
  margin-inline-start: auto;
}
.recycle-tabs {
  gap: 4px;
}
.recycle-tabs button {
  padding: 0 10px;
  border-radius: var(--theme-radius-md);
  color: var(--theme-text-secondary);
}
.recycle-tabs button:hover,
.recycle-tabs button[aria-pressed='true'] {
  background: var(--theme-brand-soft);
  color: var(--theme-brand-accent);
  text-decoration: none;
}
.deletions {
  list-style: none;
  margin: 0;
  padding: 0;
}
.deletions li {
  display: grid;
  grid-template-columns: minmax(90px, 23%) 1fr auto;
  align-items: center;
  gap: 6px 12px;
  padding: 12px 0;
  border-bottom: 1px solid var(--theme-border-subtle);
  color: var(--theme-text-secondary);
  overflow-wrap: anywhere;
}
.deletions strong {
  color: var(--theme-text-primary);
  font-weight: 500;
}
@container (max-width: 575px) {
  .deletions li {
    grid-template-columns: minmax(90px, 30%) 1fr;
  }
  .deletions small {
    grid-column: 2;
  }
}
.file-stats {
  display: flex;
  flex: none;
  min-height: 40px;
  margin-top: auto;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 22px;
  border-top: 1px solid var(--theme-border-subtle);
  color: var(--theme-text-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.file-stats progress {
  width: 100px;
  height: 6px;
  appearance: none;
  border: none;
  border-radius: 3px;
  overflow: hidden;
}
.file-stats progress::-webkit-progress-bar {
  background: var(--theme-surface-hover);
}
.file-stats progress::-webkit-progress-value {
  background: var(--theme-brand-accent);
  border-radius: inherit;
}

.collection-filter .el-input {
  width: min(46%, 260px);
}
.collection-filter select,
.collection-filter input[type='date'],
.global-status button {
  color: var(--ds-text-secondary);
  background: var(--ds-bg-2);
  border: 1px solid var(--ds-border-light);
  border-radius: 7px;
  padding: 4px 9px;
  font: inherit;
}
.collection-filter button[aria-pressed] {
  padding: 4px 9px;
  border-radius: 7px;
  border: 1px solid var(--ds-border-light);
}
.collection-filter button[aria-pressed]:hover {
  background: var(--theme-surface-soft);
  text-decoration: none;
}
.collection-filter button[aria-pressed='true'] {
  color: var(--ds-primary);
  background: var(--ds-bg-2);
}
.result-path {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ds-text-secondary);
}
.global-status {
  font-size: 12px;
  padding: 6px 22px;
  color: var(--ds-text-secondary);
}
.global-status button {
  margin-inline-start: 8px;
  cursor: pointer;
}
</style>
