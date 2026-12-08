import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { app, BrowserWindow } from 'electron'
import { setTimeout as delay } from 'node:timers/promises'

app.setPath('userData', process.env.QZONE_ARCHIVE_BROWSER_DIR)
app.disableHardwareAcceleration()
app
  .whenReady()
  .then(async () => {
    app.dock?.hide()
    const window = new BrowserWindow({
      show: false,
      webPreferences: {
        sandbox: true,
        backgroundThrottling: false,
        partition: `archive-${process.pid}`
      }
    })
    const errors = []
    const remote = []
    window.webContents.on('console-message', (event) => {
      if (event.level === 'error') errors.push(event.message)
    })
    window.webContents.session.webRequest.onBeforeRequest(
      { urls: ['http://*/*', 'https://*/*'] },
      (details, callback) => {
        remote.push(details.url)
        callback({ cancel: true })
      }
    )
    window.webContents.session.enableNetworkEmulation({ offline: true })
    try {
      for (const width of [375, 768, 1280]) {
        window.setContentSize(width, 900)
        await window.loadFile(process.env.QZONE_ARCHIVE_BROWSER_HTML)
        await window.webContents.executeJavaScript(
          `document.querySelectorAll('img').forEach(image => image.loading = 'eager')`
        )
        let result
        for (let attempt = 0; attempt < 100; attempt++) {
          result = await window.webContents.executeJavaScript(
            `({images:[...document.images].filter(image=>image.hasAttribute('src')).map(image=>({complete:image.complete,width:image.naturalWidth})),articles:document.querySelectorAll('article').length,overflow:document.documentElement.scrollWidth>innerWidth+1,script:!!window.__archiveAttack,years:document.querySelectorAll('[data-year-link]').length,hasText:document.body.innerText.includes('<script>window.__archiveAttack = true</script>'),rawEmoji:document.querySelector('main').innerText.includes('[em]'),emoji:[...document.querySelectorAll('.feed-content .qq-emoji')].map(image=>({width:image.getBoundingClientRect().width,display:getComputedStyle(image).display}))})`
          )
          if (result.images.every((image) => image.complete)) break
          await delay(20)
        }
        assert.equal(result.articles, 12)
        assert.ok(
          result.images.every((image) => image.width > 0),
          JSON.stringify(result)
        )
        assert.equal(result.overflow, false)
        assert.equal(result.script, false)
        assert.equal(result.hasText, true)
        assert.equal(result.rawEmoji, false)
        assert.ok(result.emoji.length > 0)
        assert.ok(
          result.emoji.every((emoji) => emoji.width >= 24 && emoji.display === 'inline-block')
        )
        assert.ok(result.years > 5)
        const layout = await window.webContents.executeJavaScript(`(() => {
          const grids=[...document.querySelectorAll('.feed-media')];
          return {
            counts: grids.map(grid=>grid.querySelectorAll('.feed-photo').length),
            overflow: grids.some(grid=>[...grid.querySelectorAll('figure')].some(item=>item.getBoundingClientRect().right>grid.getBoundingClientRect().right+1)),
            single: (()=>{const image=document.querySelector('.count-1 .feed-photo img'); const rect=image.getBoundingClientRect(); return {ratio:rect.width/rect.height,natural:image.naturalWidth/image.naturalHeight,height:rect.height}})(),
            thumbnails: grids.flatMap(grid=>{
              const images=[...grid.querySelectorAll('.feed-photo img')];
              if(images.length<2)return [];
              const expected=images.length===2?(grid.classList.contains('all-portraits')?3/4:grid.classList.contains('all-landscapes')?4/3:1):1;
              return images.filter(image=>image.getBoundingClientRect().width>0).map(image=>{const rect=image.getBoundingClientRect();return {ratio:rect.width/rect.height,expected}});
            }),
            initialVideos: [...document.querySelectorAll('video')].map(video=>({paused:video.paused,autoplay:video.autoplay,preload:video.preload,volume:video.volume,ready:video.readyState}))
          };
        })()`)
        assert.ok(
          layout.counts.includes(2) && layout.counts.includes(4) && layout.counts.includes(9)
        )
        assert.equal(layout.overflow, false)
        assert.ok(Math.abs(layout.single.ratio - layout.single.natural) < 0.01)
        assert.ok(layout.single.height <= 520)
        assert.ok(
          layout.thumbnails.every((image) => Math.abs(image.ratio - image.expected) < 0.02),
          JSON.stringify(layout.thumbnails)
        )
        assert.equal(layout.initialVideos.length, 2)
        assert.ok(
          layout.initialVideos.every(
            (video) =>
              video.paused &&
              !video.autoplay &&
              video.preload === 'none' &&
              video.volume === 0.25 &&
              video.ready === 0
          )
        )
        await window.webContents.executeJavaScript(
          'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))'
        )
        if (width === 1280 && process.env.QZONE_ARCHIVE_SCREENSHOT)
          await fs.writeFile(
            process.env.QZONE_ARCHIVE_SCREENSHOT,
            (await window.webContents.capturePage()).toPNG()
          )
        const filters = await window.webContents.executeJavaScript(`(() => {
          const visible=()=>[...document.querySelectorAll('.feed-card')].filter(card=>!card.hidden);
          const results={};
          for(const type of ['say','photos','video']){
            document.querySelector('.space-nav [data-filter="'+type+'"]').click();
            results[type]={count:visible().length,valid:visible().every(card=>card.dataset[type]==='true')};
          }
          document.querySelector('.space-nav [data-filter="all"]').click();
          const input=document.querySelector('#archive-search');input.value='XOXO';input.dispatchEvent(new Event('input',{bubbles:true}));
          results.search=visible().length;
          input.value='不存在的搜索结果';input.dispatchEvent(new Event('input',{bubbles:true}));
          results.empty=!document.querySelector('#archive-empty').hidden&&visible().length===0;
          input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));
          return results;
        })()`)
        for (const type of ['say', 'photos', 'video']) {
          assert.ok(filters[type].count > 0)
          assert.equal(filters[type].valid, true)
        }
        assert.equal(filters.search, 1)
        assert.equal(filters.empty, true)
        const social = await window.webContents.executeJavaScript(`(() => {
          const social=document.querySelector('.archive-social');
          const summaries=[...social.querySelectorAll('summary')];
          summaries.forEach(summary=>summary.click());
          return {comments:social.querySelectorAll('.archive-comment').length,likers:social.querySelector('.archive-likes').querySelectorAll('.archive-person').length,expanded:[...social.querySelectorAll('details')].every(details=>details.open),emoji:[...social.querySelectorAll('.qq-emoji')].every(image=>image.complete&&image.naturalWidth>0),overflow:document.documentElement.scrollWidth>innerWidth+1};
        })()`)
        assert.equal(social.comments, 14)
        assert.equal(social.likers, 10)
        assert.equal(social.expanded, true)
        assert.equal(social.emoji, true)
        assert.equal(social.overflow, false)
        assert.equal(
          await window.webContents.executeJavaScript(
            `[...document.querySelectorAll('.archive-comment-media')].every(grid => grid.getBoundingClientRect().width > 0 && grid.getBoundingClientRect().width <= 240)`
          ),
          true,
          'comment image grids must remain compact at every viewport width'
        )
        const playback = await window.webContents.executeJavaScript(
          `(async () => {
          const [first,second]=document.querySelectorAll('video');
          await first.play();
          await new Promise(resolve=>first.requestVideoFrameCallback(resolve));
          const frame={width:first.videoWidth,height:first.videoHeight,duration:first.duration,paused:first.paused};
          first.currentTime=2;
          if(first.seeking) await new Promise(resolve=>first.addEventListener('seeked',resolve,{once:true}));
          frame.seek=first.currentTime;
          await second.play();
          frame.exclusive=first.paused&&!second.paused;
          second.volume=0.12;
          await new Promise(resolve=>setTimeout(resolve,20));
          frame.volume=first.volume;
          document.querySelector('.space-nav [data-filter="photos"]').click();
          frame.filteredPaused=second.paused;
          document.querySelector('.space-nav [data-filter="all"]').click();
          await first.play();
          return frame;
        })()`,
          true
        )
        assert.equal(playback.width, 320)
        assert.equal(playback.height, 180)
        assert.ok(playback.duration >= 3.9)
        assert.equal(playback.paused, false)
        assert.ok(playback.seek >= 2)
        assert.equal(playback.exclusive, true)
        assert.equal(playback.filteredPaused, true)
        assert.equal(playback.volume, 0.12)
        await window.webContents.executeJavaScript(
          `document.querySelector('.feed-card > .feed-media.count-2 [data-view-photo]').click()`
        )
        const gallery = await window.webContents.executeJavaScript(
          `({open:document.querySelector('#photo-viewer').open,source:document.querySelector('#viewer-image').getAttribute('src')})`
        )
        assert.equal(gallery.open, true)
        assert.equal(
          await window.webContents.executeJavaScript(
            `document.querySelectorAll('.viewer-thumb').length`
          ),
          2
        )
        assert.equal(
          await window.webContents.executeJavaScript(
            `[...document.querySelectorAll('video')].every(video=>video.paused)`
          ),
          true
        )
        assert.match(gallery.source, /^images\/image-\d{6}\.png$/)
        const next = await window.webContents.executeJavaScript(
          `document.querySelector('[data-viewer-next]').click();document.querySelector('#viewer-position').textContent`
        )
        assert.match(next, /^2 \/ /)
        await window.webContents.executeJavaScript(
          `document.querySelector('.viewer-thumb').click()`
        )
        assert.equal(
          await window.webContents.executeJavaScript(
            `document.querySelector('#viewer-position').textContent`
          ),
          '1 / 2'
        )
        window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
        window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
        for (let attempt = 0; attempt < 50; attempt++) {
          if (
            await window.webContents.executeJavaScript(
              `!document.querySelector('#photo-viewer').open`
            )
          )
            break
          await delay(10)
        }
        assert.equal(
          await window.webContents.executeJavaScript(
            `document.querySelector('#photo-viewer').open`
          ),
          false
        )
      }
      assert.deepEqual(remote, [])
      assert.deepEqual(errors, [])
      console.log(
        'FEED_ARCHIVE_BROWSER_OK: moved folder, offline photos/avatars/emoji/video, default paused and no video preload, decoded frame/seek, one player and synced volume, filters/search, gallery/Escape, 1–9 photo layouts, 3 viewport sizes, zero remote requests'
      )
      window.destroy()
      app.exit(0)
    } catch (error) {
      console.error(error)
      console.error('Renderer errors:', errors)
      window.destroy()
      app.exit(1)
    }
  })
  .catch((error) => {
    console.error(error)
    app.exit(1)
  })
