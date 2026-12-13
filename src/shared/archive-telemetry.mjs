import { normalizeArchiveContent } from './archive-content.mjs'

const sections = new Set([
  'home',
  'blog',
  'messageBoard',
  'fav',
  'share',
  'friendShares',
  'aboutMe',
  'special',
  'lastYear',
  'scheduled',
  'friend',
  'groupAlbums',
  'groupAlbum',
  'groupFeeds',
  'groupRelated',
  'groupNotices',
  'apps',
  'faces',
  'dress',
  'friendship',
  'visitors',
  'groupFiles',
  'groupMembers'
])

// Only fixed option names reach analytics; never include a record, account or local path.
export const archiveTelemetryProperties = (input = {}) => {
  const selected = Array.isArray(input.sections) ? input.sections : []
  const content = normalizeArchiveContent(input.contentOptions)
  return {
    module: 'space_archive',
    source: 'space_archive',
    scope:
      input.scope === 'loaded' ||
      (selected.length > 0 && selected.every((section) => section.scope === 'loaded'))
        ? 'loaded'
        : 'history',
    target:
      [...new Set(selected.map((section) => section.key).filter((key) => sections.has(key)))]
        .sort()
        .join('+') || 'home',
    mode:
      Object.keys(content)
        .filter((key) => content[key])
        .join('+') || 'text'
  }
}
