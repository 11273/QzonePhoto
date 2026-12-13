import { memoryDay, recordPeople } from './memory-index.mjs'
import { escapeArchiveHtml as safe, renderArchiveText } from './feed-archive-text.mjs'
import { renderArchiveSocial, archiveSocialStyle } from './feed-archive-social.mjs'
import { renderArchiveDocumentCard } from './archive-document-card.mjs'
import { archiveDocumentStyle } from './archive-document.mjs'
import { excludedArchiveContent } from './archive-content.mjs'
import { interactionTypes } from './interaction-history.mjs'

const star =
  '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="m16 1 4.6 9.8L31 12.2l-7.6 7.4L25.2 30 16 25.1 6.8 30l1.8-10.4L1 12.2l10.4-1.4Z"/><path fill="#fff" d="M10 11.2h13l-8.1 8.2h7.5l-1.2 2.9H9.1l8.4-8.4H9Z"/></svg>'
const profilePlaceholder = `<span class="avatar-placeholder">${star}</span>`
const icon = (name) => {
  const paths = {
    photo:
      '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 3-3 4 4"/>',
    video: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m10 8 6 4-6 4Z"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>',
    left: '<path d="m15 4-8 8 8 8"/>',
    right: '<path d="m9 4 8 8-8 8"/>'
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ''}</svg>`
}

export function renderFeedArchivePage({
  snapshot,
  records,
  owner,
  emojiFiles,
  warnings,
  counts,
  formatDate
}) {
  const sections = snapshot.sections || []
  const groupId = owner.groupId
  const history =
    sections.length === 1 &&
    ['apps', 'dress', 'friendship', 'visitors', 'faces'].includes(sections[0].key)
  const suffix = groupId ? ' · 群空间' : history ? ' · QQ 空间记录' : '的QQ空间'
  const recordType = sections.length ? '记录' : '动态'
  const rich = (value) => renderArchiveText(value, emojiFiles)
  const caption = (media) =>
    media.caption ? `<figcaption>${rich(media.caption)}</figcaption>` : ''
  const label = (value) =>
    String(value || '')
      .replace(/\[em\]e\d{1,8}\[\/em\]/gi, '')
      .trim() || '空间用户'
  const avatar = (file, name, className = '') =>
    `<span class="avatar ${className}">${file ? `<img src="${file}" alt="${safe(label(name))}的头像" loading="lazy" decoding="async">` : profilePlaceholder}</span>`
  const years = new Map()
  records.forEach((record) => {
    if (!years.has(record.year))
      years.set(record.year, { id: `year-${years.size + 1}`, records: [] })
    years.get(record.year).records.push(record)
  })
  const photos = records.flatMap((record) =>
    record.media.filter((media) => !media.video && media.file)
  )
  const photoLink = (media, record, index) =>
    `<a class="feed-photo" href="${media.file}" data-view-photo data-caption="${safe(media.caption || `${label(record.author)} · ${record.time}`)}"><img src="${media.file}"${media.width && media.height ? ` width="${media.width}" height="${media.height}"` : ''} alt="${safe(label(record.author))}的第 ${index + 1} 张图片" loading="lazy" decoding="async"></a>`
  const videoPlayer = (media, record) =>
    `<figure class="video-item${media.height > media.width && media.width ? ' is-portrait' : ''}">${
      media.videoFile
        ? `<video controls playsinline preload="none" src="${media.videoFile}"${media.file ? ` poster="${media.file}"` : ''} aria-label="${safe(label(record.author))}的视频"></video><p class="video-error" hidden>此浏览器无法播放，请保存后使用本地播放器打开。</p><figcaption><span>视频已保存到本地</span><a href="${media.videoFile}" download>${icon('download')}保存视频</a></figcaption>`
        : `${media.file ? `<img class="video-cover" src="${media.file}" alt="视频封面" loading="lazy" decoding="async">` : ''}<p class="media-unavailable">视频暂未保存，请在客户端重试归档</p>`
    }${caption(media)}</figure>`
  const card = (record, index) => {
    if (groupId && ['groupFiles', 'groupMembers'].includes(record.section)) {
      const member = record.section === 'groupMembers'
      return `<article class="feed-card group-entry" id="feed-${index}" data-section="${safe(record.section)}">${member ? avatar(record.avatar, record.author) : ''}<div><strong>${rich(record.author)}</strong><p>${rich(record.richContent)}${record.publishedAt ? ` · <time>${safe(record.time)}</time>` : ''}</p></div>${member ? '' : `<span class="feed-type">${safe(record.type)}</span>`}</article>`
    }
    if (record.kind === 'blog' || record.kind === 'messageBoard')
      return renderArchiveDocumentCard({ record, index, rich, avatar, photoLink, videoPlayer })
    const photoCount = record.media.filter((media) => !media.video).length
    const pictures = record.media
      .map((media, position) =>
        media.video
          ? videoPlayer(media, record)
          : media.file
            ? `<figure>${photoLink(media, record, position)}${caption(media)}${media.fallback ? '<figcaption>已保存可用预览图</figcaption>' : ''}</figure>`
            : `<figure><p class="media-unavailable">图片暂未保存</p>${caption(media)}</figure>`
      )
      .join('')
    const stats = [
      [record.likeCount, '赞'],
      [record.cmtCount, '评论'],
      [record.fwdCount, '转发'],
      [record.viewCount, '浏览']
    ].filter(([value]) => Number.isFinite(value) && value > 0)
    const header = `<header class="feed-header">${avatar(record.avatar, record.author)}<div class="feed-author"><strong>${rich(record.author)}${record.isTop ? '<small class="archive-top">置顶</small>' : ''}</strong><div class="feed-meta"><time${record.publishedAt ? ` datetime="${new Date(record.publishedAt).toISOString()}"` : ''}>${safe(record.time)}</time>${record.deviceName ? `<span>来自 ${rich(record.deviceName)}</span>` : ''}</div></div>${record.type ? `<span class="feed-type">${safe(record.type)}</span>` : ''}</header>`
    if (record.interaction) {
      const event = record.interaction
      const original =
        record.richContent || record.content || pictures
          ? `<details class="archive-interaction-original"><summary>查看原动态</summary><div class="feed-meta">${rich(event.originalName)} ${safe(event.originalTime)}</div>${record.richContent || record.content ? `<div class="feed-content">${rich(record.richContent || record.content)}</div>` : ''}${pictures ? `<div class="feed-media count-${photoCount}">${pictures}</div>` : ''}</details>`
          : '<p class="feed-meta">本次未保存原动态内容</p>'
      return `<article class="feed-card" id="feed-${index}" data-section="aboutMe" data-interaction="${safe(event.kind)}">${header}${record.actionText ? `<p class="feed-action">${rich(record.actionText)}</p>` : ''}${event.text ? `<div class="feed-content">${rich(event.text)}</div>` : ''}${original}</article>`
    }
    return `<article class="feed-card" id="feed-${index}" data-section="${safe(record.section || '')}" data-say="${record.kind === 'say'}" data-photos="${photoCount > 0}" data-video="${record.media.some((media) => media.video)}">${header}${record.actionText ? `<p class="feed-action">${rich(record.actionText)}</p>` : ''}${record.linkCard ? `<aside class="archive-link">${record.linkCard.thumbnail ? `<img src="${record.linkCard.thumbnail}" alt="分享链接的封面" loading="lazy" decoding="async">` : ''}<div><strong>${rich(record.linkCard.title)}</strong>${record.linkCard.description ? `<p>${rich(record.linkCard.description)}</p>` : ''}${record.linkCard.source ? `<p>${rich(record.linkCard.source)}</p>` : ''}${record.linkCard.url ? `<p class="link-address">${safe(record.linkCard.url)}</p>` : ''}</div></aside>` : ''}${record.richContent || record.content ? `<div class="feed-content">${rich(record.richContent || record.content)}</div>` : ''}${pictures ? `<div class="feed-media count-${photoCount}">${pictures}</div>` : ''}${stats.length ? `<footer class="feed-stats" aria-label="归档时的互动统计">${stats.map(([value, label]) => `<span>${label} ${value.toLocaleString('zh-CN')}</span>`).join('')}</footer>` : ''}${renderArchiveSocial({ record, rich, avatar, photoLink })}</article>`
  }
  const people = new Map()
  const albums = new Map()
  let position = 0
  for (const group of years.values())
    for (const item of group.records) {
      position++
      if (item.groupAlbumRef && ['groupAlbum', 'groupAlbums'].includes(item.section))
        albums.set(item.groupAlbumRef, { index: position, count: item.media.length })
    }
  const indexedCard = (record, index) => {
    const members = []
    for (const [id, person] of recordPeople(record)) {
      if (id === owner.uin) continue
      if (!people.has(id)) people.set(id, { number: people.size + 1, name: label(person.name) })
      members.push(people.get(id).number)
    }
    const attrs =
      'data-day="' +
      memoryDay(record.publishedAt).slice(5) +
      '" data-people="' +
      members.join(' ') +
      '"'
    const markup = card(record, index).replace('<article ', '<article ' + attrs + ' ')
    const album = albums.get(record.groupAlbumRef)
    if (!album || album.index === index) return markup
    const position = record.groupPhotoPosition
    const exact = Number.isSafeInteger(position) && position >= 0 && position < album.count
    return markup.replace(
      '</article>',
      `<button type="button" class="album-jump" data-album="${album.index}" data-position="${exact ? position : ''}">${exact ? '查看这次上传' : '查看对应相册'}</button></article>`
    )
  }
  let recordIndex = 0
  const excludedContent = history ? [] : excludedArchiveContent(snapshot.contentOptions)
  const timeline =
    (excludedContent.length
      ? `<p class="archive-content-note">本次未选择保存：${safe(excludedContent.join('、'))}。记录仅包含本次所选内容。</p>`
      : '') +
    [...years]
      .map(
        ([year, group]) =>
          `<section class="year-group" id="${group.id}" data-year="${safe(year)}"><h2 class="year-heading">${safe(year)}<span>${group.records.length} 条${recordType}</span></h2>${group.records.map((record) => indexedCard(record, ++recordIndex)).join('\n')}</section>`
      )
      .join('\n')
  const yearsNav = [...years]
    .map(
      ([year, group]) =>
        `<a href="#${group.id}" data-year-link="${group.id}">${safe(year)}<small>${group.records.length}</small></a>`
    )
    .join('')
  const sectionNavigation = sections.length
    ? sections
        .map(
          (section, index) =>
            `<button type="button" data-section="${safe(section.key)}" class="${index === 0 ? 'is-active' : ''}" aria-pressed="${index === 0}">${safe(section.label)}</button>`
        )
        .join('') +
      (sections.length > 1
        ? '<button type="button" data-section="all" aria-pressed="false">全部内容</button>'
        : '')
    : ''
  const names = new Map()
  for (const { name } of people.values()) names.set(name, (names.get(name) || 0) + 1)
  const options = [...people.values()]
    .map(
      ({ name, number }) =>
        '<option value="' +
        number +
        '">' +
        safe(name) +
        (names.get(name) > 1 ? ' · ' + number : '') +
        '</option>'
    )
    .join('')
  const memoryTools = `<div class="memory-tools"><label>那年今日 <select id="memory-month" aria-label="月份"><option value="">全部月份</option>${Array.from({ length: 12 }, (_, i) => '<option value="' + (i + 1) + '">' + (i + 1) + '月</option>').join('')}</select></label>
    <select id="memory-day" aria-label="日"><option value="">全部日期</option></select>
    <select id="memory-person" aria-label="按参与人筛选" ${options ? '' : 'hidden'}><option value="">全部参与人</option>${options}</select>
    <button type="button" id="memory-today">今天</button><button type="button" id="memory-clear">重置</button></div>`
  const sectionNote = (section) => {
    if (section.key === 'friendShares') return '分享卡片已保存，访问原内容需要联网并拥有相应权限。'
    if (section.key === 'groupNotices') return '仅包含可见的公告文字和所选配图。'
    if (section.key === 'dress') return '装扮素材按保存时间排列，部分物品可能没有预览图。'
    if (section.key === 'visitors') return '仅包含保存时已经加载的访问记录。'
    if (section.key === 'groupFiles') return '仅含文件目录和信息，未下载附件。'
    if (section.key === 'groupAlbums' && section.scope === 'loaded')
      return '仅保存相册列表，未读取册内照片。'
    if (['groupFeeds', 'groupRelated'].includes(section.key)) return '仅包含网页随记录返回的内容。'
    return ''
  }
  const sectionStatus = sections
    .map(
      (section) =>
        `<div data-section-info="${safe(section.key)}" class="archive-section-status" hidden><p>${safe(section.label)} · ${section.scope === 'loaded' ? '开始时已加载内容快照' : section.scope === 'recent' ? '最近一页快照' : section.scope === 'limited' ? `按条数保存（最多 ${safe(section.maxItems)} 条，不代表全部历史）` : groupId ? '当前群可读取的记录' : 'QQ 空间当前可读取的记录'} · ${records.filter((record) => record.section === section.key).length} 条${section.complete ? '' : '（未读全）'}</p>${sectionNote(section) ? `<p>${sectionNote(section)}</p>` : ''}${(section.warnings || []).map((warning) => `<p>${safe(warning)}</p>`).join('')}</div>`
    )
    .join('')
  const mediaFilters =
    '<div class="archive-media-filters" aria-label="筛选当前栏目"><button type="button" data-filter="all" class="is-active" aria-pressed="true">全部</button><button type="button" data-filter="say" aria-pressed="false">说说</button><button type="button" data-filter="photos" aria-pressed="false">含图片</button><button type="button" data-filter="video" aria-pressed="false">含视频</button></div>'
  const interactionFilter = sections.some((section) => section.key === 'aboutMe')
    ? `<label class="archive-interaction-filter" hidden>互动类型<select id="archive-interaction"><option value="">全部互动</option>${Object.entries(
        interactionTypes
      )
        .map(([kind, label]) => `<option value="${kind}">${label}</option>`)
        .join('')}</select></label>`
    : ''
  const title = owner.name ? `${archiveTitleName(owner.name)}${suffix}` : snapshot.title
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'self'; script-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'"><title>${safe(title)} · 本地归档</title><link rel="stylesheet" href="assets/archive.css"><script src="assets/archive.js" defer></script></head>
<body id="top"><header class="site-bar"><div class="site-bar-inner"><a class="qzone-logo" href="#top">${star}<span>QQ空间</span></a><a class="home-link" href="#feed-list">${groupId ? '群空间' : '我的主页'}</a><span class="offline-badge"><i></i>本地归档</span></div></header>
<div class="space-cover"><svg class="cover-sky" viewBox="0 0 1600 340" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path fill="#e4f4fd" d="M0 10H1600V170Q1350 125 1160 210T730 190T300 170T0 200Z"/><path fill="#ceeafb" d="M0 175Q160 130 320 210T680 190T1040 205T1600 180V340H0Z"/><g fill="#fff" opacity=".8"><path d="m1170 30 18 40 44 5-32 30 9 43-39-22-39 22 8-43-31-30 44-5Z"/><path d="m1191 76-38 30h32l-12 20 37-31h-31Z" fill="#c5e7fa"/><path d="M125 93c0-17 22-23 31-13 9-28 49-21 47 8 28-5 31 28 8 29h-72c-22 0-29-23-14-24ZM1350 180c-2-20 24-31 37-18 9-23 44-17 45 8 20-1 25 25 5 29h-73c-19-1-26-16-14-19Z"/></g></svg><div class="space-cover-inner"><div class="space-title"><h1>${rich(owner.name || snapshot.ownerName || '我的空间')}${suffix}</h1><p>${groupId ? `群号 ${safe(groupId)}` : owner.uin ? `http://${safe(owner.uin)}.qzone.qq.com` : '记录生活里的每一个瞬间'}</p></div><div class="space-identity">${avatar(owner.avatar, owner.name, 'owner-avatar')}<div><strong>${rich(owner.name || snapshot.ownerName || '我的空间')}</strong>${owner.description ? `<p>${rich(owner.description)}</p>` : ''}</div></div></div></div>
<nav class="space-nav${sections.length ? ' section-tabs' : ''}" aria-label="归档内容"><div class="space-nav-inner">${sectionNavigation || `<button type="button" data-filter="all" class="is-active" aria-pressed="true">主页</button><button type="button" data-filter="say" aria-pressed="false">说说</button><button type="button" data-filter="photos" aria-pressed="false">相册</button><button type="button" data-filter="video" aria-pressed="false">视频</button>`}</div></nav>
<div class="archive-body"><aside class="profile-column"><section class="profile-stats" aria-label="本次归档统计"><div><strong>${records.length}</strong><span>${sections.length ? '记录' : '动态'}</span></div><div><strong>${counts.photos}</strong><span>图片</span></div><div><strong>${counts.videos}</strong><span>视频</span></div></section><section class="side-card"><h2>${groupId ? '群资料' : '个人档'}</h2><div class="profile-name">${rich(owner.name || snapshot.ownerName || '我的空间')}</div>${groupId ? `<p class="profile-uin">群号 ${safe(groupId)}</p>` : owner.uin ? `<p class="profile-uin">QQ ${safe(owner.uin)}</p>` : ''}<p>归档于 ${safe(formatDate(snapshot.createdAt))}</p><p>${records.length} 条记录 · ${counts.photos} 张图片</p>${(owner.fields || []).map((field) => `<div class="profile-field"><strong>${safe(field.label)}</strong> ${rich(field.value)}</div>`).join('')}<a class="record-download" href="动态记录.json" download>${icon('download')}下载${groupId ? '群' : sections.length ? '空间' : '动态'}记录</a></section>${
    photos.length
      ? `<section class="side-card recent-photos"><h2>相册<button type="button" data-filter="photos">查看全部</button></h2><div class="photo-preview">${photos
          .slice(0, 4)
          .map(
            (media, index) =>
              `<a href="${media.file}" data-view-photo data-caption="归档照片"><img src="${media.file}" alt="归档照片 ${index + 1}" loading="lazy" decoding="async"></a>`
          )
          .join('')}</div></section>`
      : ''
  }<p class="archive-credit">由企鹅相册保存到本地<br>移动时请保留整个归档文件夹</p></aside>
<main id="feed-list" class="feed-column"><div class="feed-toolbar"><h2>全部${recordType} <span id="feed-counter">${records.length}</span></h2><label class="archive-search">${icon('search')}<input type="search" id="archive-search" placeholder="${sections.length ? '搜索离线内容' : '搜索动态'}" aria-label="搜索归档内容" autocomplete="off"></label></div>${memoryTools}${warnings.length ? `<details class="archive-notice"><summary>归档说明 <span>${warnings.length}</span></summary>${warnings.map((warning) => `<p>${safe(warning)}</p>`).join('')}</details>` : ''}<p class="archive-progress">已保存 ${counts.downloadedPhotos} / ${counts.photos} 张图片${counts.videos ? ` · ${counts.downloadedVideos} / ${counts.videos} 个视频` : ''}${counts.emojis ? ` · ${counts.downloadedEmojis} / ${counts.emojis} 个表情` : ''}</p>${sections.length ? mediaFilters + interactionFilter + sectionStatus : ''}${timeline}<p class="archive-empty" id="archive-empty" hidden>没有找到匹配的${recordType}</p><div class="timeline-end"><span></span>${snapshot.complete ? `已显示本次归档的全部${recordType}` : `已显示本次成功读取的${recordType}`}<span></span></div></main><nav class="year-nav" aria-label="按年份查看"><a href="#top" class="year-nav-top">最近</a>${yearsNav}<a href="#top" class="back-top">回到顶部 ↑</a></nav></div>
<dialog id="photo-viewer" class="photo-viewer" aria-label="查看归档照片"><button type="button" class="viewer-close" data-viewer-close aria-label="关闭图片">${icon('close')}</button><button type="button" class="viewer-prev" data-viewer-prev aria-label="上一张">${icon('left')}</button><div class="viewer-body"><img id="viewer-image" alt="归档照片"><div class="viewer-bottom"><span id="viewer-caption"></span><span id="viewer-position"></span><a id="viewer-original" download>保存原图</a></div><div class="viewer-thumbs" aria-label="本条动态的图片" hidden></div></div><button type="button" class="viewer-next" data-viewer-next aria-label="下一张">${icon('right')}</button></dialog></body></html>`
}

const archiveTitleName = (value) =>
  String(value)
    .replace(/\[em\]e\d{1,8}\[\/em\]/gi, '')
    .trim()

export const feedArchiveScript = `(() => {
  const cards = [...document.querySelectorAll('.feed-card')];
  const groups = [...document.querySelectorAll('.year-group')];
  const tabs = [...document.querySelectorAll('[data-filter]')];
  const search = document.querySelector('#archive-search');
  const interaction = document.querySelector('#archive-interaction');
  const heading = document.querySelector('.feed-toolbar h2');
  const sectionTabs = [...document.querySelectorAll('button[data-section]')];
  let section = sectionTabs[0]?.dataset.section || 'all';
  const month = document.querySelector('#memory-month')
  const day = document.querySelector('#memory-day')
  const person = document.querySelector('#memory-person')
  function days(){
    day.replaceChildren(new Option('全部日期',''))
    day.disabled=!month.value
    if(month.value)for(let d=1;d<=new Date(2000, Number(month.value),0).getDate();d++)day.add(new Option(d+'日',String(d)))
  }
  days()
  let filter = 'all';
  function apply() {
    const needle = search.value.trim().toLocaleLowerCase();
    const interactionKind = section === 'aboutMe' ? interaction?.value : '';
    if (interaction) interaction.parentElement.hidden = section !== 'aboutMe';
    let count = 0;
    for (const card of cards) {
      const matches = (section === 'all' || card.dataset.section === section) && (filter === 'all' || card.dataset[filter] === 'true');
      const date=(card.dataset.day||'').split('-')
      const dateMatch=!month.value||(Number(date[0])===Number(month.value)&&(!day.value||Number(date[1])===Number(day.value)))
      const personMatch=!person.value || (card.dataset.people||'').split(' ').includes(person.value)
      card.hidden = (!!interactionKind && card.dataset.interaction !== interactionKind) || !dateMatch || !personMatch || !matches || (!!needle && !card.textContent.toLocaleLowerCase().includes(needle));
      if (card.hidden) card.querySelectorAll('video').forEach(video => video.pause());
      if (!card.hidden) count++;
    }
    for (const group of groups) {
      const visible = [...group.querySelectorAll('.feed-card')].filter(card => !card.hidden).length;
      group.hidden = !visible;
      group.querySelector('.year-heading span').textContent = visible + ' 条' + (sectionTabs.length ? '记录' : '动态');
      const link = document.querySelector('[data-year-link="' + group.id + '"]');
      if (link) { link.hidden = !visible; link.querySelector('small').textContent = visible; }
    }
    const sectionLabel = sectionTabs.find(tab => tab.dataset.section === section)?.textContent;
    const label = sectionLabel || {all:'全部动态',say:'我的说说',photos:'相册动态',video:'视频动态'}[filter];
    heading.replaceChildren(document.createTextNode(label + ' '));
    const counter = document.createElement('span'); counter.id = 'feed-counter'; counter.textContent = count;
    heading.append(counter);
    const empty = document.querySelector('#archive-empty');
    empty.hidden = count > 0;
    empty.textContent = !needle && !person.value && !month.value && !interactionKind && filter === 'all' && sectionLabel
      ? '本次没有读取到' + sectionLabel + '的内容'
      : '没有找到匹配的内容';
    const mediaTabs = document.querySelector('.archive-media-filters');
    if (mediaTabs) mediaTabs.hidden = section === 'aboutMe';
    document.querySelectorAll('.archive-media-filters [data-filter]').forEach(tab => {
      tab.hidden = tab.dataset.filter !== 'all' && !cards.some(card =>
        (section === 'all' || card.dataset.section === section) && card.dataset[tab.dataset.filter] === 'true');
    });
    for (const tab of tabs) { const active = tab.dataset.filter === filter; tab.classList.toggle('is-active',active); tab.setAttribute('aria-pressed', String(active)); }
    for (const tab of sectionTabs) { const active = tab.dataset.section === section; tab.classList.toggle('is-active', active); tab.setAttribute('aria-pressed', String(active)); }
    document.querySelectorAll('[data-section-info]').forEach(info => info.hidden = info.dataset.sectionInfo !== section);
  }
  tabs.forEach(tab => tab.addEventListener('click', () => { filter = tab.dataset.filter; apply(); }));
  search.addEventListener('input', apply);
  interaction?.addEventListener('change', apply);
  month.onchange=()=>{days();apply()}
  day.onchange=person.onchange=apply
  document.querySelector('#memory-today').onclick=()=>{
    const now=new Date();month.value=String(now.getMonth()+1);days();day.value=String(now.getDate());apply()
  }
  function resetFilters(){if(interaction)interaction.value='';month.value='';days();person.value='';search.value='';filter='all';apply()}
  document.querySelector('#memory-clear').onclick=resetFilters
  document.querySelectorAll('[data-album]').forEach(btn=>btn.onclick=()=>{
    const target=document.getElementById('feed-'+btn.dataset.album)
    if (!target) return
    section=target.dataset.section
    resetFilters()
    const grid=target.querySelector('.feed-media')
    const item=btn.dataset.position!=='' && grid?.children[Number(btn.dataset.position)]
    const destination=item||target
    destination.scrollIntoView({block:item?'center':'start'})
    destination.tabIndex=-1
    destination.focus({preventScroll:true})
  })
  sectionTabs.forEach(tab => tab.addEventListener('click', () => { section = tab.dataset.section; filter = 'all'; search.value = ''; apply(); }));
  // Reserve photo space from saved dimensions; old archives can still adapt after local decoding.
  function layoutPhotos(grid) {
    const photos = [...grid.querySelectorAll('.feed-photo img')];
    const shape = image => {
      const width = image.naturalWidth || Number(image.getAttribute('width'));
      const height = image.naturalHeight || Number(image.getAttribute('height'));
      return width && height ? (height > width * 1.15 ? 'portrait' : width > height * 1.15 ? 'landscape' : 'square') : '';
    };
    const shapes = photos.map(shape);
    grid.classList.toggle('all-portraits', shapes.length > 0 && shapes.every(value => value === 'portrait'));
    grid.classList.toggle('all-landscapes', shapes.length > 0 && shapes.every(value => value === 'landscape'));
  }
  document.querySelectorAll('.feed-media').forEach(grid => {
    if (grid.querySelectorAll('.feed-photo').length > 2) return;
    layoutPhotos(grid);
    grid.querySelectorAll('.feed-photo img').forEach(image => image.addEventListener('load', () => layoutPhotos(grid)));
  });
  const videos = [...document.querySelectorAll('video')];
  let volume = 0.25, muted = false;
  for (const video of videos) {
    video.volume = volume;
    video.addEventListener('play', () => {
      videos.forEach(other => { if (other !== video) other.pause(); });
    });
    video.addEventListener('volumechange', () => {
      volume = video.volume; muted = video.muted;
      videos.forEach(other => {
        if (other.volume !== volume) other.volume = volume;
        if (other.muted !== muted) other.muted = muted;
      });
    });
    video.addEventListener('loadedmetadata', () => video.closest('.video-item').classList.toggle('is-portrait', video.videoHeight > video.videoWidth));
    video.addEventListener('error', () => { video.parentElement.querySelector('.video-error').hidden = false; });
  }
  const pauseVideos = () => videos.forEach(video => video.pause());
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseVideos(); });
  window.addEventListener('pagehide', pauseVideos);
  const viewer = document.querySelector('#photo-viewer');
  const image = document.querySelector('#viewer-image');
  const allLinks = [...document.querySelectorAll('.feed-card [data-view-photo]')];
  const thumbnails = document.querySelector('.viewer-thumbs');
  let links = [];
  let position = 0;
  function show(index) {
    position = (index + links.length) % links.length;
    const link = links[position];
    const file = link.getAttribute('href');
    if (!/^images\\/image-\\d{6}\\.(?:jpg|png|gif|webp|bmp|avif|heic|heif)$/.test(file || '')) return;
    pauseVideos();
    image.src = file;
    image.alt = link.querySelector('img')?.alt || '归档照片';
    document.querySelector('#viewer-caption').textContent = link.dataset.caption || '';
    document.querySelector('#viewer-position').textContent = (position + 1) + ' / ' + links.length;
    document.querySelector('#viewer-original').href = file;
    [...thumbnails.children].forEach((button, index) => button.setAttribute('aria-pressed', String(index === position)));
    thumbnails.children[position]?.scrollIntoView({block:'nearest', inline:'nearest'});
    if (!viewer.open) viewer.showModal();
  }
  document.querySelectorAll('[data-view-photo]').forEach(link => link.addEventListener('click', event => {
    if (typeof viewer.showModal !== 'function' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const target = allLinks.find(item => item === link) || allLinks.find(item => item.getAttribute('href') === link.getAttribute('href'));
    if (!target) return;
    event.preventDefault();
    links = [...target.closest('.feed-card').querySelectorAll('[data-view-photo]')];
    thumbnails.replaceChildren();
    thumbnails.hidden = links.length < 2;
    document.querySelector('[data-viewer-prev]').hidden = links.length < 2;
    document.querySelector('[data-viewer-next]').hidden = links.length < 2;
    if (links.length > 1) links.forEach((item, index) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'viewer-thumb';
      button.setAttribute('aria-label', '查看第 ' + (index + 1) + ' 张图片');
      const thumb = document.createElement('img'); thumb.src = item.getAttribute('href'); thumb.alt = ''; thumb.loading = 'lazy';
      button.append(thumb); button.addEventListener('click', () => show(index)); thumbnails.append(button);
    });
    show(links.indexOf(target));
  }));
  document.querySelector('[data-viewer-close]').addEventListener('click', () => viewer.close());
  document.querySelector('[data-viewer-prev]').addEventListener('click', () => show(position - 1));
  document.querySelector('[data-viewer-next]').addEventListener('click', () => show(position + 1));
  viewer.addEventListener('click', event => { if (event.target === viewer) viewer.close(); });
  viewer.addEventListener('close', () => image.removeAttribute('src'));
  viewer.addEventListener('keydown', event => { if (event.key === 'ArrowLeft') { event.preventDefault(); show(position - 1); } if (event.key === 'ArrowRight') { event.preventDefault(); show(position + 1); } });
  document.querySelectorAll('.blog-entry').forEach(entry => entry.addEventListener('toggle', () => { if (!entry.open) entry.querySelectorAll('video').forEach(video => video.pause()); }));
  if (sectionTabs.length) apply();
})();`

export const feedArchiveStyle = `
.archive-interaction-filter{display:flex;align-items:center;gap:8px;margin:0 0 12px;color:#59636c;font-size:13px}.archive-interaction-filter[hidden],.archive-media-filters[hidden]{display:none}.archive-interaction-filter select{max-width:100%;padding:5px 10px;border:1px solid #d6e1ec;border-radius:5px;background:#fff;color:#294963}.archive-interaction-original{margin-top:8px;padding:8px 10px;border:1px solid #dce6ee;border-radius:5px;background:#f5f9fc}.archive-interaction-original summary{color:#3578ac;cursor:pointer}
.memory-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;border:1px solid #e0e0e0;border-top:0;padding:8px 16px;background:#fff;color:#60758a;font-size:13px}
.memory-tools select,.memory-tools button,.album-jump{font:inherit;max-width:150px;padding:4px 8px;cursor:pointer;border:1px solid #dbe5ef;background:#f7faff;border-radius:6px;color:#38698d}
.feed-media>figure:focus,.feed-card:focus{outline:3px solid #4788cd;outline-offset:3px}
.memory-tools button:hover,.album-jump:hover{background:#e8f3ff}
@media print{.memory-tools,.album-jump{display:none}}
:root{color-scheme:light;--blue:#347caf;--text:#353b40;--muted:#8a9298;--line:#e7e9eb;--cover:#bce3f9;--surface:#fff}*{box-sizing:border-box}html{scroll-padding-top:64px}body{margin:0;color:var(--text);background:#ececec;font:14px/1.65 "Microsoft YaHei","PingFang SC",Arial,sans-serif;overflow-wrap:anywhere}button,input{font:inherit}button,a,input{-webkit-tap-highlight-color:transparent}button{cursor:pointer}button:focus-visible,a:focus-visible,input:focus-visible{outline:2px solid var(--blue);outline-offset:4px}a{color:var(--blue);text-decoration:none}a:hover{text-decoration:underline}svg{display:block;width:20px;height:20px;flex:none}[hidden]{display:none!important}
.site-bar{height:42px;background:#242424;color:#d9d9d9}.site-bar-inner{width:min(1040px,calc(100% - 40px));height:100%;margin:auto;display:flex;align-items:center;gap:30px}.qzone-logo{display:flex;align-items:center;gap:5px;font-size:19px;color:#eee;white-space:nowrap}.qzone-logo svg{color:#f7c531;width:27px;height:27px}.home-link{color:#ddd;font-size:13px}.offline-badge{display:flex;align-items:center;gap:7px;margin-left:auto;font-size:12px;color:#c5d4db}.offline-badge i{width:6px;height:6px;background:#90b78e;border-radius:50%}
.space-cover{height:310px;position:relative;overflow:hidden;background:var(--cover)}.cover-sky{position:absolute;width:100%;height:100%;inset:0}.space-cover-inner{width:min(1040px,calc(100% - 40px));height:100%;position:relative;margin:auto}.space-title{padding-top:34px;color:#32638e}.space-title h1{font-size:28px;font-weight:600;line-height:1.45;margin:0 0 4px}.space-title p{font-size:13px;margin:0;color:#5085af}.space-identity{position:absolute;left:0;bottom:22px;display:flex;gap:22px;align-items:center}.space-identity>div{min-width:0}.space-identity strong{font-size:24px;font-weight:500;color:#3e719b}.space-identity p{margin:7px 0 0;color:#5c839f;font-size:13px}.avatar{display:block;width:48px;height:48px;flex:none;overflow:hidden;border-radius:50%;background:#f2f3f4}.avatar>img{display:block;width:100%;height:100%;object-fit:cover}.avatar-placeholder{display:grid;place-items:center;width:100%;height:100%;color:#d4d7da;background:#f6f6f6}.avatar-placeholder>svg{width:76%;height:76%}.owner-avatar{width:116px;height:116px;border-radius:3px;border:5px solid #fff;box-shadow:0 1px 5px #6591ad24}.owner-avatar>img{border-radius:0}.space-nav{background:#ceeafb;border-bottom:1px solid #bcd9eb}.space-nav-inner{width:min(1040px,calc(100% - 40px));margin:auto;display:flex;gap:5px;padding-left:220px}.space-nav button{border:0;background:none;min-width:83px;height:46px;color:#3f5e72;border-bottom:3px solid transparent}.space-nav button:hover{background:#ffffff40}.space-nav button.is-active{color:#22638f;border-bottom-color:#418dc1;background:#ffffff38}
.archive-body{width:min(1040px,calc(100% - 40px));margin:20px auto 48px;display:grid;grid-template-columns:220px minmax(0,1fr) 80px;gap:18px;align-items:start}.profile-column{min-width:0}.profile-stats{display:grid;grid-template-columns:repeat(3,1fr);background:var(--surface);padding:19px 6px;border:1px solid #e0e0e0;margin-bottom:16px}.profile-stats>div{text-align:center;border-right:1px solid #e8e8e8}.profile-stats>div:last-child{border:0}.profile-stats strong{display:block;color:#3d4349;font:25px/1.35 Arial,sans-serif}.profile-stats span{font-size:12px;color:#737d84}.side-card{background:var(--surface);border:1px solid #e0e0e0;margin-bottom:16px;padding:0 16px 16px}.side-card h2{display:flex;align-items:center;justify-content:space-between;margin:0 -16px 14px;padding:10px 15px;font-size:14px;font-weight:500;background:#fafafa;border-bottom:1px solid #ededed}.side-card h2 button{font-size:12px;background:none;border:0;color:var(--blue);padding:0}.profile-name{color:var(--blue);font-weight:600;margin-top:6px}.side-card p{font-size:12px;color:#8b9298;margin:6px 0;line-height:1.85}.record-download{display:flex;align-items:center;gap:6px;font-size:12px;border-top:1px solid var(--line);margin-top:12px;padding-top:12px}.record-download svg{width:15px;height:15px}.photo-preview{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.photo-preview a{display:block;aspect-ratio:1;overflow:hidden;background:#f4f4f4}.photo-preview img{width:100%;height:100%;display:block;object-fit:cover}.archive-credit{font-size:11px;color:#a0a5aa;text-align:center;line-height:1.9}
.feed-column{min-width:0}.feed-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#fff;border:1px solid #e0e0e0;padding:12px 16px}.feed-toolbar h2{font-size:14px;font-weight:600;white-space:nowrap;margin:0}.feed-toolbar h2 span{font:12px Arial,sans-serif;color:#999;margin-left:5px}.archive-search{display:flex;align-items:center;gap:6px;width:170px;max-width:48%;border-bottom:1px solid #ddd;padding:3px 0;color:#9aa3aa}.archive-search svg{width:14px;height:14px}.archive-search input{width:100%;min-width:0;border:0;background:none;color:#56616c;font-size:12px;outline-offset:3px}.archive-search input::placeholder{color:#9aa3aa}.archive-progress{font-size:11px;color:#959ca2;margin:8px 0 -2px;padding:0 1px}.archive-notice{background:#fffdf5;border:1px solid #ede5cb;padding:8px 12px;margin-top:12px;font-size:12px;color:#887447}.archive-notice summary{cursor:pointer}.archive-notice summary span{font:11px Arial;margin-left:3px}.archive-notice p{margin:8px 0}.year-heading{font-size:14px;font-weight:500;display:flex;align-items:center;gap:10px;margin:18px 0 10px;color:#697d8e}.year-heading:before{content:"";width:5px;height:5px;border-radius:50%;background:#90abc1}.year-heading span{font-size:11px;color:#9aa3ab;font-weight:400}.feed-card{border:1px solid #dedede;background:#fff;margin:0 0 18px;padding:20px;border-radius:2px;scroll-margin-top:60px}.feed-header{display:flex;align-items:center;gap:12px;margin-bottom:14px;min-width:0}.feed-author{min-width:0;flex:1}.feed-author>strong{font-size:14px;font-weight:600;color:#387db0}.feed-meta{display:flex;flex-wrap:wrap;gap:0 12px;margin-top:4px;font-size:11px;line-height:1.8;color:#939ba3}.feed-type{flex:none;color:#a0a6ab;font-size:11px;align-self:flex-start;padding-top:1px}.feed-content{white-space:pre-wrap;font-size:14px;line-height:1.9;overflow-wrap:anywhere;margin-bottom:16px;color:#333}.qq-mention{color:#317aaf}.qq-emoji{display:inline-block!important;width:24px!important;height:24px!important;max-height:none!important;object-fit:contain!important;vertical-align:-6px;margin:0 2px}.space-title .qq-emoji,.space-identity strong .qq-emoji{width:28px!important;height:28px!important}.emoji-unavailable{font-size:12px;color:#999;white-space:nowrap}.feed-media{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;max-width:510px;align-items:start}.feed-media.count-0,.feed-media.count-1{grid-template-columns:minmax(0,1fr)}.feed-media.count-2,.feed-media.count-4{grid-template-columns:repeat(2,minmax(0,1fr));max-width:460px}.feed-media.count-2.all-portraits .feed-photo{aspect-ratio:3/4}.feed-media.count-2.all-landscapes .feed-photo{aspect-ratio:4/3}.feed-media figure{margin:0;min-width:0;overflow:hidden}.feed-photo{position:relative;display:block;overflow:hidden;aspect-ratio:1;background:#f5f6f7}.feed-photo img{display:block;width:100%;height:100%;object-fit:cover;transition:filter .15s}.feed-photo:hover img{filter:brightness(.96)}.feed-media.count-1 .feed-photo{aspect-ratio:auto;width:fit-content;max-width:100%;background:none}.feed-media.count-1 .feed-photo img{width:auto;height:auto;max-width:100%;aspect-ratio:auto;max-height:520px;object-fit:contain}.feed-media.count-1.all-portraits{max-width:340px}.feed-media .video-item{grid-column:1/-1;width:100%;max-width:510px;justify-self:start}.video-item video,.video-cover{display:block;width:100%;max-height:480px;aspect-ratio:16/9;object-fit:contain;background:#17191c}.video-item.is-portrait{max-width:300px}.video-item.is-portrait video{aspect-ratio:9/16}.video-item figcaption{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:7px 0 1px}.video-item figcaption a{display:flex;align-items:center;gap:4px;white-space:nowrap}.video-item figcaption svg{width:13px;height:13px}.video-error{font-size:12px;color:#a15c29;background:#fff7ec;padding:10px;margin:0}.video-cover{height:auto;max-height:400px}.video-item+.video-item{margin-top:6px}.feed-media figcaption{overflow-wrap:anywhere;font-size:12px;color:#617384;margin-top:4px}.media-unavailable{display:grid;place-items:center;min-height:120px;font-size:12px;color:#999;background:#f4f5f6;margin:0}.feed-stats{margin:16px -20px -20px;padding:10px 20px;border-top:1px solid #edf0f2;display:flex;flex-wrap:wrap;gap:18px;color:#8b969f;font-size:12px}.year-nav{position:sticky;top:24px;border-left:2px solid #d7dde2;padding-left:13px;margin-top:10px}.year-nav a{display:flex;align-items:center;gap:6px;position:relative;padding:6px 0;color:#7d8993;font-size:12px}.year-nav a:before{content:"";width:6px;height:6px;border:2px solid #ececec;background:#a3b5c4;border-radius:50%;position:absolute;left:-17px;box-sizing:content-box}.year-nav small{color:#acb2b8;font-size:10px}.year-nav .year-nav-top{color:#347caf;font-weight:600}.year-nav .back-top{font-size:10px;padding-top:18px}.year-nav .back-top:before{display:none}.archive-empty{padding:65px 15px;text-align:center;background:#fff;border:1px solid #e2e2e2;color:#8d979f}.timeline-end{display:flex;align-items:center;justify-content:center;gap:12px;color:#a7aeb4;font-size:11px;margin:24px 0}.timeline-end span{height:1px;background:#d8dde1;flex:1}
.feed-card.group-entry{padding:12px 16px;margin:0 0 5px;display:flex;align-items:center;gap:12px;overflow-wrap:anywhere}.group-entry .avatar{width:36px;height:36px}.group-entry p{margin:3px 0 0;font-size:12px;color:#637181}.group-entry .feed-type{margin-left:auto;flex:none}#viewer-caption{max-height:4.5em;overflow:auto;overflow-wrap:anywhere}
.photo-viewer{width:100vw;height:100dvh;max-width:none;max-height:none;border:0;margin:0;padding:36px 80px;background:#111e;color:#fff;overflow:hidden}.photo-viewer::backdrop{background:#000b}.photo-viewer[open]{display:flex;align-items:center;justify-content:center}.viewer-body{min-width:0;max-width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px}.viewer-body>img{display:block;max-width:100%;max-height:calc(100% - 120px);min-height:0;object-fit:contain}.viewer-body:has(.viewer-thumbs[hidden])>img{max-height:calc(100% - 50px)}.viewer-thumbs{display:flex;gap:7px;max-width:100%;overflow:auto;padding:3px;flex-shrink:0}.photo-viewer .viewer-thumb{position:static;flex-shrink:0;border-radius:2px;padding:2px;width:54px;height:54px;border:2px solid transparent;background:#ffffff17}.photo-viewer .viewer-thumb[aria-pressed="true"]{border-color:#69b9ed}.viewer-thumb img{width:100%;height:100%;object-fit:cover}.viewer-bottom{display:flex;justify-content:center;flex-wrap:wrap;gap:8px 22px;color:#bbc2c9;font-size:12px}.viewer-bottom a{color:#d3e6f7}.photo-viewer button{position:absolute;display:grid;place-items:center;background:#ffffff12;color:#eee;border:1px solid #ffffff1a;border-radius:50%;width:42px;height:42px;transition:background .15s}.photo-viewer button:hover{background:#ffffff2b}.viewer-close{right:22px;top:18px}.viewer-prev{left:18px;top:calc(50% - 20px)}.viewer-next{right:18px;top:calc(50% - 20px)}body:has(.photo-viewer[open]){overflow:hidden}
@media(max-width:1000px){.archive-body{grid-template-columns:200px minmax(0,1fr);gap:16px}.year-nav{display:none}.space-nav-inner{padding-left:216px}}@media(max-width:680px){.site-bar-inner,.space-cover-inner,.space-nav-inner,.archive-body{width:calc(100% - 24px)}.site-bar-inner{gap:20px}.space-cover{height:240px}.space-title{padding-top:24px}.space-title h1{font-size:23px}.space-title p{font-size:11px}.space-identity{bottom:20px;gap:15px}.owner-avatar{width:84px;height:84px;border-width:4px}.space-identity strong{font-size:21px}.space-nav-inner{padding-left:0;justify-content:space-around}.space-nav button{min-width:0;width:25%;height:44px}.archive-body{display:block;margin-top:12px}.profile-column{display:contents}.profile-stats{margin-bottom:12px;padding:12px 6px}.profile-stats strong{font-size:22px}.side-card,.archive-credit{display:none}.feed-card{padding:16px;margin-bottom:12px}.feed-toolbar{padding:12px 14px}.feed-header{gap:10px}.feed-header .avatar{width:40px;height:40px}.feed-author>strong{font-size:13px}.feed-meta{font-size:10px}.feed-content{font-size:14px;line-height:1.85}.feed-stats{margin:14px -16px -16px;padding:9px 16px}.feed-type{display:none}.archive-search{width:140px}.photo-viewer{padding:64px 12px}.viewer-prev,.viewer-next{top:auto;bottom:18px}.viewer-prev{left:calc(50% - 58px)}.viewer-next{right:calc(50% - 58px)}.viewer-close{right:14px;top:14px}}
${archiveSocialStyle}
${archiveDocumentStyle}
@media(prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}@media print{.site-bar,.space-nav,.profile-column,.year-nav,.archive-search,.photo-viewer,.archive-notice,.archive-progress{display:none!important}.space-cover{height:140px}.space-title{padding-top:15px}.space-identity{display:none}.archive-body{display:block;width:100%}.feed-card{break-inside:avoid;box-shadow:none}.feed-toolbar{border:0}.feed-photo img{max-height:400px}body{background:#fff}}
`
