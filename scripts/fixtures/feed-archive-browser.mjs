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
        await window.webContents.executeJavaScript(
          `document.querySelector('.feed-media [data-view-photo]').click()`
        )
        const gallery = await window.webContents.executeJavaScript(
          `({open:document.querySelector('#photo-viewer').open,source:document.querySelector('#viewer-image').getAttribute('src')})`
        )
        assert.equal(gallery.open, true)
        assert.match(gallery.source, /^images\/image-\d{6}\.png$/)
        const next = await window.webContents.executeJavaScript(
          `document.querySelector('[data-viewer-next]').click();document.querySelector('#viewer-position').textContent`
        )
        assert.match(next, /^2 \/ /)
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
        'FEED_ARCHIVE_BROWSER_OK: moved folder, offline photos/avatars/emoji, escaped text, filters/search, gallery/Escape, 3 viewport sizes, zero remote requests'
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
