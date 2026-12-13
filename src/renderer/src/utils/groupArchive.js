import { normalizeArchiveContent } from '../../../shared/archive-content.mjs'
import { groupAvatarUrl, normalizeQQGroupMembers } from '../../../shared/qq-group.js'
import { collectArchiveSection, isArchiveReadLimit } from './spaceArchive.js'
import { uploadBatch } from '../../../shared/album-filters.mjs'
import { formatBytes, formatDateWithYear } from './formatters.js'

export const groupArchiveSources = (album) => [
  album
    ? { key: 'groupAlbum', section: 'albums', label: '当前相册', detail: album.name }
    : { key: 'groupAlbums', section: 'albums', label: '群相册', detail: '全部可见相册及册内照片' },
  {
    key: 'groupFeeds',
    section: 'feeds',
    label: '群动态',
    detail: '动态正文、配图和可见互动',
    bounded: true
  },
  {
    key: 'groupNotices',
    section: 'notices',
    label: '群公告',
    detail: '保存可见的公告、状态和配图',
    bounded: true
  },
  {
    key: 'groupRelated',
    section: 'related',
    label: '与我相关',
    detail: '收到的评论、点赞和关联图片',
    bounded: true
  },
  {
    key: 'groupFiles',
    section: 'files',
    label: '群文件目录',
    detail: '全部目录和文件信息，不含文件本身'
  },
  {
    key: 'groupMembers',
    section: 'members',
    label: '群成员',
    detail: '当前可见的昵称、备注和 QQ 号'
  }
]

const mediaItem = (photo) =>
  photo.is_video
    ? {
        type: 'video',
        pre: photo.pre,
        video_download_url: photo.video_download_url,
        width: photo.width,
        height: photo.height
      }
    : { url: photo.url, raw: photo.raw, pre: photo.pre, width: photo.width, height: photo.height }

const photoDate = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false
})

const albumRecord = (album, photos, include, coversOnly) => {
  const labels = photos.map((p) =>
    [
      p.name,
      p.desc,
      p.ownername || (p.owner && 'QQ ' + p.owner),
      p.uploadtime && p.uploadtime < 8640000000000 && photoDate.format(p.uploadtime * 1000)
    ]
      .filter(Boolean)
      .join(' · ')
  )
  return {
    tid: album.albumId || album.id,
    name: album.name,
    appType: '群相册',
    groupAlbumRef: album.albumId || album.id,
    uploaders: [
      ...new Map(
        photos.filter((p) => p.owner).map((p) => [p.owner, { uin: p.owner, name: p.ownername }])
      ).values()
    ],
    abstime: album.modifytime || photos[0]?.uploadtime,
    actionText: coversOnly ? `共 ${album.total} 项 · 仅保存相册列表` : `已读取 ${photos.length} 项`,
    contentText: [
      album.creator && '创建人 ' + (album.creatorName || 'QQ ' + album.creator),
      album.createdAt &&
        album.createdAt < 8640000000000 &&
        '创建于 ' + photoDate.format(album.createdAt * 1000),
      album.desc,
      ...(!include.media ? labels : [])
    ]
      .filter(Boolean)
      .join('\n'),
    media: !include.media
      ? []
      : coversOnly && album.cover
        ? [{ url: album.cover }]
        : photos.map((p, i) => ({ ...mediaItem(p), caption: labels[i] }))
  }
}

const postRecord = (post, include) => {
  const action =
    post.interaction === 'comment'
      ? '发表了评论'
      : post.interaction === 'like'
        ? '点了赞'
        : post.count
          ? `上传了 ${post.count} 项`
          : ''
  return {
    tid: post.id,
    name: post.author || '群成员',
    groupAlbumRef: post.albumId,
    uin: post.uin,
    abstime: post.time,
    appType: post.interaction ? '与我相关' : '群动态',
    actionText: [action, post.albumName].filter(Boolean).join(' · '),
    contentText: post.text,
    media: include.media ? post.photos.map(mediaItem) : [],
    cmtCount: post.comments,
    likeCount: post.likes,
    comments: include.comments ? post.inlineComments : [],
    likers: include.likes ? post.likers : []
  }
}

const memberRecord = (m) => ({
  tid: m.uin,
  name: m.name || m.uin,
  uin: m.uin,
  avatar: m.img,
  appType: '群成员',
  contentText: [
    `QQ ${m.uin}`,
    m.remark && '备注 ' + m.remark,
    m.qqAge != null && 'Q 龄 ' + m.qqAge + ' 年',
    m.joined && '入群 ' + formatDateWithYear(m.joined)
  ]
    .filter(Boolean)
    .join(' · ')
})
const fileRecord = (item, path) => ({
  tid: item.id,
  name: item.name,
  appType: item.folder ? '文件夹' : '文件',
  abstime: item.time,
  contentText: [
    item.path || path,
    !item.folder && formatBytes(item.size),
    item.owner,
    !item.folder && '下载次数 ' + (item.downloads ?? '未知'),
    item.expires && '有效期至 ' + photoDate.format(item.expires * 1000)
  ]
    .filter(Boolean)
    .join(' · ')
})

// Only explicit inputs are used after launch. The user may leave the pane or select another group.
export async function saveGroupArchive({
  api,
  store,
  currentAccount,
  group,
  album,
  scope,
  keys,
  limits = {},
  contentOptions,
  loaded = [],
  folderPath = '全部文件',
  delayMs = 180
}) {
  const accountUin = currentAccount()
  const { id: groupId, name: groupName } = group
  const include = normalizeArchiveContent(contentOptions)
  const chosen = groupArchiveSources(album)
    .filter((s) => keys.includes(s.key))
    .map((s) => ({
      ...s,
      maxItems:
        s.bounded && scope === 'history'
          ? isArchiveReadLimit(limits[s.key])
            ? Number(limits[s.key])
            : 100
          : 0
    }))
  if (!chosen.length || !accountUin || !groupId || (scope === 'loaded' && chosen.length !== 1))
    return
  const rangeLabel =
    scope === 'loaded'
      ? `${chosen[0].label} · 已加载 ${loaded.length} 项`
      : chosen.map((s) => s.label + (s.maxItems ? ` · 最多 ${s.maxItems} 条` : '')).join('、')
  const task = store.begin({
    accountUin,
    label: groupName,
    rangeLabel,
    sections: chosen,
    scope,
    contentOptions: include,
    isCurrent: () => currentAccount() === accountUin
  })
  if (!task) return
  const sections = []
  const feeds = []
  const batchStarts = new Map()
  let requested = false
  const beforeRequest = async () => {
    if (requested && delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs))
    task.check()
    if (task.shouldStop()) throw new Error('已停止继续读取')
    requested = true
  }
  try {
    for (const source of chosen) {
      const { key, label, maxItems } = source
      const warnings = new Set()
      const section = { key, label, scope: maxItems ? 'limited' : scope, maxItems, complete: true }
      const offset = feeds.length
      const progress = (detailLabel, processed, total, count = processed) => {
        task.update({ stage: `正在读取${label} · ${detailLabel}`, count: offset + count })
        task.updateSection(key, { state: 'reading', detailLabel, count, processed, total })
      }
      const append = (entry) =>
        feeds.push({ ...entry, tid: key + '__' + entry.tid, archiveSection: key })
      const read = async (
        sectionName,
        params = {},
        onPage = ({ count, total }) => progress('读取记录', count, total),
        onAlbumInfo
      ) => {
        const result = await collectArchiveSection({
          key,
          label,
          maxItems,
          signal: task.signal,
          initialPager: { start: 0, cursor: '' },
          delayMs: 0,
          onProgress: onPage,
          normalize: (item) => ({ ...item, tid: item.id }),
          load: async ({ start = 0, cursor = '' }) => {
            await beforeRequest()
            const response = await api.getGroupPage(
              {
                groupId,
                section: sectionName,
                start,
                cursor,
                ...params
              },
              { background: true }
            )
            task.check()
            const data = response?.data
            if (Number(response?.code) !== 0 || !Array.isArray(data?.items))
              throw new Error(response?.message || '群内容读取失败')
            if (data.albumInfo && !start) onAlbumInfo?.(data.albumInfo)
            return {
              code: 0,
              feeds: data.items,
              hasMore: data.hasMore,
              total: ['photos', 'files'].includes(sectionName) ? data.total : null,
              pager: { start: data.next, cursor: data.cursor }
            }
          }
        })
        result.warnings.forEach((warning) => warnings.add(warning))
        return result.feeds
      }
      progress('读取记录', 0, null)
      try {
        if (task.shouldStop()) warnings.add(`${label}尚未读取`)
        else if (key === 'groupMembers') {
          let members = loaded
          if (scope !== 'loaded') {
            await beforeRequest()
            const res = await api.getQQGroupMembers(
              { hostUin: accountUin, groupId },
              { skipAuthCheck: true, background: true }
            )
            task.check()
            if (
              Number(res?.code ?? 0) ||
              !res?.data?.groupmeminfo ||
              typeof res.data.groupmeminfo !== 'object'
            )
              throw new Error('群成员信息不可用')
            members = normalizeQQGroupMembers(res, groupId)
            const byUin = new Map(members.map((m) => [m.uin, m]))
            for (let start = 0; start < members.length && !task.shouldStop();) {
              await beforeRequest()
              const profilePage = await api
                .getGroupPage({ groupId, section: 'memberProfiles', start }, { background: true })
                .catch(() => null)
              task.check()
              const page = profilePage?.data
              if (!Array.isArray(page?.items)) break
              for (const entry of page.items) {
                const member = byUin.get(entry.uin)
                if (member) Object.assign(member, entry)
              }
              if (!page.hasMore || !(page.next > start)) break
              start = page.next
            }
          }
          members.forEach((m) => append(memberRecord(m)))
        } else if (key === 'groupNotices') {
          const notices = scope === 'loaded' ? loaded : await read('notices')
          for (const post of notices)
            append({
              tid: post.id,
              uin: post.uin,
              name: post.author || '群成员',
              abstime: post.time,
              appType: '群公告',
              actionText: [
                post.pinned && '置顶',
                post.toNew && '发给新成员',
                post.confirm && '需确认',
                post.readLabel
              ]
                .filter(Boolean)
                .join(' · '),
              contentText: [post.title, post.text].filter(Boolean).join('\n'),
              media: include.media ? post.photos.map(mediaItem) : []
            })
        } else if (key === 'groupFiles') {
          if (scope === 'loaded') loaded.forEach((item) => append(fileRecord(item, folderPath)))
          else {
            const folders = [{ id: '/', path: '全部文件' }]
            const seen = new Set(['/'])
            for (const folder of folders) {
              if (task.shouldStop()) break
              const done = feeds.length - offset
              const rows = await read('files', { folderId: folder.id }, ({ count, total }) =>
                progress(folder.path, count, total, done + count)
              )
              for (const item of rows) {
                if (seen.has(item.id)) continue
                seen.add(item.id)
                append(fileRecord(item, folder.path))
                if (item.folder)
                  folders.push({ id: item.id, path: folder.path + ' / ' + item.name })
              }
            }
          }
        } else if (key === 'groupAlbums' || key === 'groupAlbum') {
          const albums = album
            ? [album]
            : scope === 'loaded'
              ? loaded
              : await read('albums', {}, ({ count }) => progress('相册列表', count, null))
          for (const [i, item] of albums.entries()) {
            if (task.shouldStop()) {
              append(albumRecord(item, [], include, true))
              continue
            }
            const details = { ...item }
            const photos =
              scope === 'loaded'
                ? album
                  ? loaded
                  : []
                : await read(
                    'photos',
                    { albumId: item.albumId || item.id },
                    ({ count, total }) =>
                      progress(`相册 ${i + 1}/${albums.length}`, count, total, i),
                    (info) => Object.assign(details, info)
                  )
            if (scope === 'history' && item.total > photos.length)
              warnings.add(`《${item.name}》已读 ${photos.length} / ${item.total} 项`)
            if (include.media) {
              const starts = new Map()
              photos.forEach((photo, index) => {
                if (photo.batchId && !starts.has(photo.batchId)) starts.set(photo.batchId, index)
              })
              batchStarts.set(details.albumId || details.id, starts)
            }
            append(albumRecord(details, photos, include, scope === 'loaded' && !album))
          }
        } else {
          const posts =
            scope === 'loaded' ? loaded : await read(key === 'groupFeeds' ? 'feeds' : 'related')
          for (const post of posts) {
            const record = postRecord(post, include)
            const batch = key === 'groupFeeds' && uploadBatch(post)
            const start = batch && batchStarts.get(post.albumId)?.get(batch)
            if (Number.isInteger(start)) record.groupPhotoPosition = start
            if (include.likes && post.likes > record.likers.length)
              warnings.add('群动态仅返回了部分点赞名单')
            if (
              include.comments &&
              (post.comments > record.comments.length ||
                record.comments.some((c) => c.expectedReplyCount > c.responses.length))
            )
              warnings.add('群动态仅返回了部分评论或回复')
            append(record)
          }
        }
      } catch (error) {
        task.check()
        warnings.add(error.message || `${label}读取失败`)
      }
      task.check()
      if (task.shouldStop()) warnings.add('已停止读取，仅保存已获取的内容。')
      section.total = feeds.length - offset
      section.complete = !warnings.size
      section.warnings = [...warnings]
      sections.push(section)
      task.updateSection(key, {
        count: section.total,
        state: section.complete ? 'done' : 'partial',
        warnings: section.warnings
      })
      task.update({ count: feeds.length, completedSections: sections.length })
    }
    const warnings = [...new Set(sections.flatMap((s) => s.warnings))]
    if (!feeds.length && task.shouldStop()) return store.finishEmpty(task)
    if (!feeds.length && warnings.length) throw new Error(warnings[0])
    const title = `群空间_${groupName}`
    await store.save(task, {
      title,
      groupId,
      ownerName: groupName,
      ownerAvatar:
        include.media && sections.some((s) => s.key !== 'groupFiles')
          ? groupAvatarUrl(groupId)
          : '',
      ownerDescription: '群空间离线归档',
      contentOptions: include,
      complete: !warnings.length,
      warnings,
      sections,
      feeds
    })
  } catch (error) {
    if (!task.signal.aborted) store.fail(task, error)
  }
}
