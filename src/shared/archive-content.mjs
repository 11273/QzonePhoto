export const ARCHIVE_CONTENT_OPTIONS = [
  { key: 'media', label: '图片与视频' },
  { key: 'comments', label: '评论与回复' },
  { key: 'likes', label: '点赞名单' }
]

// Older clients and saved tasks omitted these settings and included everything.
export const normalizeArchiveContent = (value) =>
  Object.fromEntries(ARCHIVE_CONTENT_OPTIONS.map(({ key }) => [key, value?.[key] !== false]))

export const excludedArchiveContent = (value) => {
  const options = normalizeArchiveContent(value)
  return ARCHIVE_CONTENT_OPTIONS.filter(({ key }) => !options[key]).map(({ label }) => label)
}
