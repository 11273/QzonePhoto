import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { app, BrowserWindow } from 'electron'
import { setTimeout as delay } from 'node:timers/promises'
import {
  normalizeFeedArchive,
  buildFeedArchiveFiles,
  feedArchiveScript
} from '../../src/shared/feed-archive.mjs'

app.setPath('userData', process.env.QZONE_SPACE_PROFILE)
app.disableHardwareAcceleration()
app
  .whenReady()
  .then(async () => {
    app.dock?.hide()
    const win = new BrowserWindow({
      // Xvfb needs a mapped window for animation frames and transitions.
      show: process.platform === 'linux',
      width: 1080,
      height: 750,
      webPreferences: { sandbox: true, backgroundThrottling: false, partition: 'space-controls' }
    })
    const errors = []
    win.webContents.on('console-message', (event) => {
      if (event.level === 'error') errors.push(event.message)
    })
    const evaluate = (code) => win.webContents.executeJavaScript(code)
    const wait = async (code, message = code) => {
      for (let i = 0; i < 700; i++) {
        if (await evaluate(code)) return
        await delay(25)
      }
      throw Error('Timed out: ' + message)
    }
    const button = (label, root = 'document') =>
      `([...${root}.querySelectorAll('button')].find(button => button.textContent.trim() === ${JSON.stringify(label)}))`
    const pointerClick = async (target) => {
      await wait(
        `(() => {
        const element=${target};
        if(!element) return false;
        const rect=element.getBoundingClientRect();
        const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
        return rect.width>0 && rect.height>0 && element.contains(hit);
      })()`,
        'control must not be covered by the collection panel or a modal overlay'
      )
      const point = await evaluate(`(() => {
        const rect=${target}.getBoundingClientRect();
        return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)};
      })()`)
      win.webContents.sendInputEvent({ type: 'mouseMove', ...point })
      win.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point })
      win.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point })
    }
    const typeLimit = async (text) => {
      await pointerClick('document.querySelector(".archive-source-limit input")')
      await wait('document.activeElement === document.querySelector(".archive-source-limit input")')
      await evaluate('document.activeElement.select()')
      await win.webContents.insertText(text)
      await wait(
        `document.querySelector('.archive-source-limit input').value===${JSON.stringify(text)}`
      )
    }
    const compactGeometry = async () => {
      await evaluate(
        'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))'
      )
      const fit = await evaluate(`(() => {
        const panel=document.querySelector('.archive-progress').getBoundingClientRect();
        return {height:panel.height,top:panel.top,bottom:panel.bottom,width:panel.width,viewHeight:innerHeight};
      })()`)
      assert.ok(Math.abs(fit.height - 114) < 1, JSON.stringify(fit))
      assert.ok(fit.top >= 0 && fit.bottom <= fit.viewHeight, JSON.stringify(fit))
      assert.equal(
        await evaluate(`(() => {
        const panel=document.querySelector('.archive-progress').getBoundingClientRect();
        return [...document.querySelectorAll('.archive-progress [role=progressbar], .archive-compact-activity, .archive-progress-summary, .archive-progress-close')].every(element=>{
          const rect=element.getBoundingClientRect();
          return rect.top>=panel.top&&rect.bottom<=panel.bottom&&rect.left>=panel.left&&rect.right<=panel.right;
        });
      })()`),
        true,
        'compact controls and meters must fit inside the fixed height'
      )
      return fit
    }
    const open = async () => {
      await wait('!window.archiveQA.store.busy')
      await evaluate(`${button('离线保存')}.click()`)
      await wait(
        '!!document.querySelector(".space-archive-dialog") && document.querySelector(".space-archive-dialog").getBoundingClientRect().width > 0'
      )
      await wait(
        'getComputedStyle(document.querySelector(".space-archive-dialog")).transform === "none"',
        'chooser opening transition'
      )
      await evaluate(`(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        await Promise.all(document.querySelector('.space-archive-dialog').closest('.el-overlay')
          .getAnimations({subtree:true}).map(animation => animation.finished.catch(() => {})));
      })()`)
    }
    const select = async (keys) =>
      evaluate(
        `(async () => {const wanted=${JSON.stringify(keys)};for(const input of document.querySelectorAll('.archive-source-options input[type=checkbox]'))if(input.checked !== wanted.includes(input.value)){input.click();await new Promise(resolve=>requestAnimationFrame(resolve))}})()`
      )
    const chooseContent = async (keys) => {
      for (const key of ['media', 'comments', 'likes']) {
        const target = `[...document.querySelectorAll('.archive-content-checks .el-checkbox')].find(label=>label.querySelector('input').value===${JSON.stringify(key)})`
        if ((await evaluate(`${target}.querySelector('input').checked`)) === keys.includes(key))
          continue
        await evaluate(`${target}.scrollIntoView({block:'nearest'})`)
        await pointerClick(target)
        await wait(`${target}.querySelector('input').checked===${keys.includes(key)}`)
      }
    }
    const start = async () =>
      evaluate(`${button('开始保存', 'document.querySelector(".space-archive-dialog")')}.click()`)
    try {
      win.webContents.session.webRequest.onBeforeRequest(
        { urls: ['https://*/*', 'http://*.qq.com/*'] },
        (_request, done) =>
          done({
            redirectURL: process.env.QZONE_SPACE_URL + '/scripts/fixtures/download-preview.svg'
          })
      )
      await win.loadURL(
        process.env.QZONE_SPACE_URL + '/scripts/fixtures/space-archive-controls.html'
      )
      await wait(
        'typeof window.archiveQA?.parse === "function" && [...document.querySelectorAll("button")].some(button => button.textContent.includes("离线保存") && !button.disabled)'
      )
      await pointerClick(button('空间记录'))
      await wait('document.querySelector(".history-body")?.textContent.includes("未记录时间")')
      await evaluate(`${button('历史装扮')}.click()`)
      await wait('!!document.querySelector(".history-body .dress-card img")')
      assert.equal(await evaluate('document.querySelectorAll(".dress-day").length'), 1)
      assert.equal(await evaluate('document.querySelectorAll(".dress-card").length'), 2)
      await evaluate(`${button('离线保存', 'document.querySelector(".history-dialog")')}.click()`)
      await wait('window.archiveQA.results.length===1')
      assert.equal(await evaluate('window.archiveQA.results[0].feeds[0].archiveSection'), 'dress')
      await win.loadURL(
        process.env.QZONE_SPACE_URL + '/scripts/fixtures/space-archive-controls.html?faces'
      )
      await pointerClick('document.querySelector(".recovery-entry")')
      await wait('document.querySelectorAll(".deleted-list li").length === 2')
      assert.equal(
        await evaluate('document.querySelector(".deleted-list").textContent.includes("20002")'),
        false
      )
      await evaluate('window.archiveQA.privacy.setPrivacyMode(false)')
      await wait('document.querySelector(".deleted-list").textContent.includes("20002")')
      await evaluate('window.archiveQA.privacy.setPrivacyMode(true)')
      await evaluate('document.querySelector(".friend-recovery .el-dialog__headerbtn").click()')
      await wait('!document.querySelector(".deleted-list")')
      await evaluate('window.archiveQA.hold="history";window.archiveQA.emptyFaces=true')
      await pointerClick(button('面孔墙'))
      const checkWallCenter = async (selector) => {
        await wait(`!!document.querySelector('.wall-body ${selector}')`)
        const offset = await evaluate(`(() => {
          const wall = document.querySelector('.wall-body').getBoundingClientRect()
          const message = document.querySelector('.wall-body ${selector}').getBoundingClientRect()
          return Math.abs((wall.top + wall.bottom - message.top - message.bottom) / 2)
        })()`)
        assert.ok(offset < 2, selector + ' 应在面孔墙内容区垂直居中')
      }
      await checkWallCenter('.loading-content')
      await evaluate('window.archiveQA.hold="";window.archiveQA.release()')
      await checkWallCenter('.empty-content')
      await evaluate('document.querySelector(".album-face-wall .el-dialog__headerbtn").click()')
      await wait('!document.querySelector(".wall-body")')
      await evaluate('window.archiveQA.emptyFaces=false')
      await pointerClick(button('面孔墙'))
      await wait(
        'document.querySelector(".album-face-wall figcaption")?.textContent.includes("2 处面孔记录")'
      )
      assert.equal(await evaluate('document.querySelector(".face-link").disabled'), true)
      await evaluate('window.archiveQA.privacy.privacyMode = false')
      await evaluate('document.querySelector(".face-link").click()')
      await wait('document.querySelectorAll(".face-position").length === 2')
      await evaluate('document.querySelector(".detail-heading button:last-child").click()')
      await wait('!!document.querySelector(".media-preview-mask .mp-action-close")')
      await evaluate('document.querySelector(".mp-action-close").click()')
      await wait('!document.querySelector(".media-preview-mask")')
      await evaluate('document.querySelector(".detail-heading button").click()')
      await wait('!!document.querySelector(".face-link")')
      await evaluate(`${button('离线保存', 'document.querySelector(".album-face-wall")')}.click()`)
      await wait('window.archiveQA.results.length===1')
      assert.equal(await evaluate('window.archiveQA.results[0].feeds[0].archiveSection'), 'faces')
      await win.loadURL(
        process.env.QZONE_SPACE_URL + '/scripts/fixtures/space-archive-controls.html'
      )
      await wait(
        'typeof window.archiveQA?.parse === "function" && !!document.querySelector(".feeds-module")'
      )
      await open()
      assert.deepEqual(
        await evaluate(
          `[...document.querySelectorAll('.archive-content-checks input:checked')].map(input=>input.value)`
        ),
        ['media', 'comments', 'likes'],
        'all content types remain included by default'
      )
      assert.deepEqual(
        await evaluate(
          `[...document.querySelectorAll('.archive-source-options input:checked')].map(input=>input.value)`
        ),
        ['home', 'blog', 'messageBoard']
      )
      assert.equal(
        await evaluate('document.querySelector(".archive-profile input").checked'),
        false
      )
      await evaluate('document.querySelector(".archive-profile input").click()')
      const callsBefore = await evaluate('window.archiveQA.calls.length')
      for (const [width, height] of [
        [375, 812],
        [540, 375],
        [1080, 750]
      ]) {
        win.setContentSize(width, height)
        await evaluate(
          'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))'
        )
        const fit = await evaluate(
          `(() => { const dialog=document.querySelector('.space-archive-dialog').getBoundingClientRect();const footer=document.querySelector('.space-archive-dialog .el-dialog__footer').getBoundingClientRect();return {overflow:document.documentElement.scrollWidth>innerWidth+1,top:dialog.top,bottom:dialog.bottom,footer:footer.bottom,height:innerHeight} })()`
        )
        assert.equal(fit.overflow, false)
        assert.ok(
          fit.top >= 0 && fit.bottom <= fit.height + 1 && fit.footer <= fit.height + 1,
          JSON.stringify(fit)
        )
        await evaluate(
          'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))'
        )
        if (process.env.QZONE_SPACE_SCREENSHOTS)
          await fs.writeFile(
            path.join(process.env.QZONE_SPACE_SCREENSHOTS, `space-options-${width}.png`),
            (await win.webContents.capturePage()).toPNG()
          )
      }
      assert.equal(
        await evaluate('window.archiveQA.calls.length'),
        callsBefore,
        'opening/resizing the chooser must not start collecting'
      )
      await start()
      await wait('window.archiveQA.results.length === 1', 'complete three-column archive')
      const payload = await evaluate('window.archiveQA.results[0]')
      assert.deepEqual(
        payload.sections.map((section) => section.key),
        ['home', 'blog', 'messageBoard']
      )
      assert.ok(payload.ownerFields.some((field) => field.label === '签名'))
      assert.equal(payload.feeds.length, 5)
      assert.equal(payload.complete, true)
      assert.equal(await evaluate('window.archiveQA.events[0].event'), 'export_started')
      assert.equal(await evaluate('window.archiveQA.events[0].properties.scope'), 'history')
      assert.equal(
        await evaluate('window.archiveQA.events[0].properties.mode'),
        'media+comments+likes'
      )
      assert.equal(payload.ownerName, '归档测试')
      const blog = payload.feeds.find((feed) => feed.isBlog)
      assert.equal(blog.archiveDocument.complete, true)
      assert.match(blog.contentText, /图片之后的文字/)
      assert.doesNotMatch(blog.contentText, /正文外的控件文字|原网页隐藏的文字/)
      assert.equal(blog.media.length, 1, 'wrapper tracking/spacer images are outside the article')
      assert.equal(blog.comments.length, 1)
      assert.match(blog.comments[0].text, /日志回复\[em\]e100\[\/em\]/)
      assert.equal(blog.comments[0].responses.length, 1)
      assert.equal(blog.comments[0].publishedAt, 1500000001)
      assert.equal(blog.comments[0].responses[0].publishedAt, 1500000002)
      const board = payload.feeds.find((feed) => feed.appType === '留言' && feed.floor === 2)
      assert.equal(board.secret, true)
      assert.equal(board.comments[0].targetNick, '来访的人')
      assert.match(board.contentText, /图片后的话/)
      assert.equal(payload.feeds.filter((feed) => feed.archiveSection === 'home').length, 2)
      assert.equal(await evaluate('!!window.__archiveAttack'), false)

      await open()
      await evaluate(`document.querySelector('.archive-scope input[value=loaded]').click()`)
      const homeBefore = await evaluate(
        'window.archiveQA.calls.filter(call=>call.name==="home"||call.name==="says").length'
      )
      await evaluate('window.archiveQA.hold="profile"')
      await start()
      await wait('window.archiveQA.pending === "profile"')
      const frozenRange = await evaluate('window.archiveQA.store.job.rangeLabel')
      await pointerClick(
        `[...document.querySelectorAll('.fm-sources [role=tab]')].find(tab=>tab.textContent.trim()==="我的日志")`
      )
      await wait(
        'document.querySelector(".fm-sources [aria-selected=true]").textContent.trim()==="我的日志"'
      )
      assert.equal(await evaluate('window.archiveQA.store.job.rangeLabel'), frozenRange)
      assert.match(frozenRange, /我的主页.*已加载 1 条/)
      await evaluate('window.archiveQA.hold="";window.archiveQA.release()')
      await wait('window.archiveQA.results.length === 2')
      assert.equal(
        await evaluate(
          'window.archiveQA.calls.filter(call=>call.name==="home"||call.name==="says").length'
        ),
        homeBefore
      )
      assert.equal(await evaluate('window.archiveQA.results[1].sections[0].scope'), 'loaded')
      assert.equal(await evaluate('window.archiveQA.results[1].feeds.length'), 1)
      assert.equal(await evaluate('window.archiveQA.results[1].sections[0].key'), 'home')
      await pointerClick(
        `[...document.querySelectorAll('.fm-sources [role=tab]')].find(tab=>tab.textContent.trim()==="我的主页")`
      )
      await wait(
        'document.querySelector(".fm-sources [aria-selected=true]").textContent.trim()==="我的主页"'
      )

      await open()
      await select(['friend'])
      for (const [width, height] of [
        [375, 812],
        [540, 375],
        [1080, 750]
      ]) {
        win.setContentSize(width, height)
        await evaluate(
          'document.querySelector(".archive-source-limit").closest(".archive-source-row").scrollIntoView({block:"nearest"});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))'
        )
        assert.equal(await evaluate('document.documentElement.scrollWidth > innerWidth+1'), false)
        assert.equal(
          await evaluate(`(() => [...document.querySelectorAll('.archive-limit-quick button')].every(button=>{
          const rect=button.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(button);
          const text=range.getBoundingClientRect();
          return rect.height>=24&&text.top>=rect.top&&text.bottom<=rect.bottom&&text.width<=rect.width;
        }))()`),
          true,
          'quick-count text must fit inside each button'
        )
        if (process.env.QZONE_SPACE_SCREENSHOTS)
          await fs.writeFile(
            path.join(process.env.QZONE_SPACE_SCREENSHOTS, `space-limit-${width}.png`),
            (await win.webContents.capturePage()).toPNG()
          )
      }
      const limitRowHeight = await evaluate(
        'document.querySelector(".archive-source-row:has(.archive-source-limit)").getBoundingClientRect().height'
      )
      for (const invalid of ['0', '10001', '1.5', 'abc', '']) {
        if (invalid) await typeLimit(invalid)
        else {
          await evaluate('document.querySelector(".archive-source-limit input").select()')
          await win.webContents.insertText(' ')
          await wait('document.querySelector(".archive-source-limit input").value.trim()===""')
        }
        await start()
        await wait('document.querySelector(".archive-limit-error").textContent.includes("整数")')
        assert.equal(await evaluate('window.archiveQA.results.length'), 2)
        assert.equal(
          await evaluate(
            'document.activeElement===document.querySelector(".archive-source-limit input")'
          ),
          true
        )
        assert.equal(
          await evaluate(
            'document.querySelector(".archive-source-row:has(.archive-source-limit)").getBoundingClientRect().height'
          ),
          limitRowHeight,
          'validation must not change the row height'
        )
      }
      await pointerClick(`document.querySelector('.archive-source-limit button[data-limit="500"]')`)
      await wait(
        'document.querySelector(".archive-source-limit input").value === "500"',
        'selected read limit must be applied before starting'
      )
      await start()
      await wait('window.archiveQA.results.length === 3')
      assert.equal(
        await evaluate('window.archiveQA.calls.filter(call=>call.name==="friend").length'),
        2
      )
      assert.equal(await evaluate('window.archiveQA.results[2].sections[0].scope'), 'limited')
      assert.equal(await evaluate('window.archiveQA.results[2].sections[0].maxItems'), 500)

      await open()
      await select(['blog'])
      await evaluate('window.archiveQA.failBlog=true')
      await start()
      await wait('window.archiveQA.results.length === 4')
      assert.equal(await evaluate('!!document.querySelector(".el-message-box")'), false)
      assert.equal(await evaluate('window.archiveQA.results[3].complete'), false)
      assert.equal(
        await evaluate('window.archiveQA.results[3].feeds[0].archiveDocument.complete'),
        false
      )

      await evaluate(`(() => {
        const read=QzoneAPI.getMessageBoard;
        QzoneAPI.getMessageBoard=async (...args)=>{
          const response=await read(...args);
          response.comments.unshift({id:'hidden-board',secret:1,pubtime:'2021-01-01 00:00:00'});
          response.total++;
          return response;
        };
      })()`)
      await open()
      await select(['messageBoard'])
      await start()
      await wait('window.archiveQA.results.length === 5')
      assert.equal(await evaluate('window.archiveQA.results[4].sections[0].complete'), false)
      assert.match(
        await evaluate('window.archiveQA.results[4].feeds[0].archiveDocument.unavailableReason'),
        /未返回这条留言的正文/
      )

      await open()
      await select(['blog', 'messageBoard'])
      await evaluate('window.archiveQA.failBlog=false;window.archiveQA.hold="blog-detail"')
      await start()
      await wait('window.archiveQA.pending === "blog-detail"')
      for (const label of ['好友动态', '我的日志']) {
        await pointerClick(
          `[...document.querySelectorAll('.fm-sources [role=tab]')].find(tab=>tab.textContent.trim()===${JSON.stringify(label)})`
        )
        await wait(
          `document.querySelector('.fm-sources [aria-selected=true]').textContent.trim()===${JSON.stringify(label)}`,
          'source tabs remain usable while collecting'
        )
      }
      await evaluate(
        `document.querySelector('.fm-sources [aria-selected=true]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`
      )
      await wait(
        'document.querySelector(".fm-sources [aria-selected=true]").textContent.trim()==="留言板"',
        'keyboard source switching while collecting'
      )
      assert.equal(
        await evaluate(
          'document.querySelector(".archive-progress").closest(".el-overlay") === null'
        ),
        true
      )
      for (const [width, height] of [
        [375, 812],
        [540, 375],
        [1080, 750]
      ]) {
        win.setContentSize(width, height)
        await evaluate(
          'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))'
        )
        const fit = await evaluate(
          `(() => { const panel=document.querySelector('.archive-progress').getBoundingClientRect();return {left:panel.left,right:panel.right,bottom:panel.bottom,top:panel.top,width:innerWidth,height:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth+1} })()`
        )
        assert.ok(
          fit.left >= 0 && fit.top >= 0 && fit.right <= fit.width && fit.bottom <= fit.height,
          JSON.stringify(fit)
        )
        assert.equal(fit.overflow, false)
        assert.equal(
          await evaluate(
            'document.querySelector(".archive-progress").getBoundingClientRect().height'
          ),
          Math.min(480, height - 96)
        )
        assert.equal(
          await evaluate(
            'document.querySelector(".archive-progress-actions").getBoundingClientRect().bottom <= document.querySelector(".archive-progress").getBoundingClientRect().bottom'
          ),
          true
        )
        if (process.env.QZONE_SPACE_SCREENSHOTS)
          await fs.writeFile(
            path.join(process.env.QZONE_SPACE_SCREENSHOTS, `space-progress-${width}.png`),
            (await win.webContents.capturePage()).toPNG()
          )
      }
      assert.equal(
        await evaluate(
          'document.querySelector(".archive-progress-summary").getAttribute("aria-expanded")'
        ),
        'true'
      )
      assert.equal(
        await evaluate(
          'getComputedStyle(document.querySelector(".archive-progress-chevron")).transform'
        ),
        'none',
        'expanded panel arrow points down to collapse'
      )
      await pointerClick(button('收起进度'))
      await wait(
        'new DOMMatrix(getComputedStyle(document.querySelector(".archive-progress-chevron")).transform).m11 < -0.99',
        'collapsed panel arrow points up to expand'
      )
      assert.equal(
        await evaluate(
          'document.querySelector(".archive-progress-summary").getAttribute("aria-expanded")'
        ),
        'false'
      )
      assert.equal(
        await evaluate('document.querySelectorAll(".archive-progress [role=progressbar]").length'),
        2
      )
      assert.equal(await evaluate('!!document.querySelector(".archive-progress-range")'), false)
      assert.equal(
        await evaluate('!!document.querySelector(".archive-progress-heading small")'),
        false
      )
      assert.equal(await evaluate('!!document.querySelector(".archive-progress-close")'), false)
      for (const [width, height] of [
        [375, 812],
        [540, 375],
        [1080, 750]
      ]) {
        win.setContentSize(width, height)
        await compactGeometry()
        if (process.env.QZONE_SPACE_SCREENSHOTS)
          await fs.writeFile(
            path.join(process.env.QZONE_SPACE_SCREENSHOTS, `space-compact-${width}.png`),
            (await win.webContents.capturePage()).toPNG()
          )
      }
      await evaluate('window.archiveQA.hold="board";window.archiveQA.release()')
      await wait('window.archiveQA.pending === "board"')
      await compactGeometry()
      assert.equal(
        await evaluate(
          'document.querySelector("[aria-label=栏目读取进度]").getAttribute("aria-valuenow")'
        ),
        '1'
      )
      assert.equal(
        await evaluate(
          'document.querySelectorAll(".archive-meter-track")[1].hasAttribute("aria-valuenow")'
        ),
        false,
        'unknown totals must not invent a percentage'
      )
      if (process.env.QZONE_SPACE_SCREENSHOTS)
        await fs.writeFile(
          path.join(process.env.QZONE_SPACE_SCREENSHOTS, 'space-progress-collapsed.png'),
          (await win.webContents.capturePage()).toPNG()
        )
      await evaluate('window.archiveQA.hideFeeds()')
      await wait('!document.querySelector(".feeds-module")')
      await evaluate('window.archiveQA.setHost("20002")')
      assert.equal(
        await evaluate(
          'document.querySelector(".archive-progress").classList.contains("is-collapsed")'
        ),
        true
      )
      await evaluate('window.archiveQA.hold="";window.archiveQA.release()')
      await wait('window.archiveQA.results.length === 6')
      assert.equal(
        await evaluate('window.archiveQA.results[5].feeds[0].archiveDocument.complete'),
        true
      )
      assert.equal(
        await evaluate('window.archiveQA.downloads.showDownloadManager'),
        false,
        'background saving must not steal focus'
      )
      assert.equal(
        await evaluate(
          'window.archiveQA.calls.filter(call=>call.name==="board"&&call.meta?.background).at(-1).payload.hostUin'
        ),
        '10001',
        'navigation cannot change the space being archived'
      )
      await evaluate('window.archiveQA.setHost("");window.archiveQA.showFeeds()')
      await wait('!!document.querySelector(".feeds-module")')

      await open()
      await select(['blog', 'messageBoard'])
      await evaluate('window.archiveQA.hold="blog-comments"')
      await start()
      await wait('window.archiveQA.pending === "blog-comments"')
      const likesBeforeStop = await evaluate(
        'window.archiveQA.calls.filter(call=>call.name==="likes"&&call.meta?.background).length'
      )
      await evaluate(
        `${button('停止读取并保存')}.click();window.archiveQA.hold="";window.archiveQA.release()`
      )
      await wait('window.archiveQA.results.length === 7')
      const stopped = await evaluate('window.archiveQA.results[6]')
      assert.equal(stopped.complete, false)
      assert.equal(stopped.feeds.length, 1)
      assert.equal(stopped.feeds[0].comments.length, 1)
      assert.equal(
        stopped.sections.find((section) => section.key === 'messageBoard').complete,
        false
      )
      assert.equal(
        await evaluate(
          'window.archiveQA.calls.filter(call=>call.name==="likes"&&call.meta?.background).length'
        ),
        likesBeforeStop
      )

      await open()
      await select(['blog'])
      await evaluate('window.archiveQA.failSaveOnce=true')
      await start()
      await wait('window.archiveQA.store.job.state === "save-error"')
      await pointerClick('document.querySelector(".archive-progress-close")')
      await wait('!document.querySelector(".archive-progress")')
      await pointerClick(button('查看保存进度'))
      await wait('!!document.querySelector(".archive-progress")')
      const readsBeforeRetry = await evaluate(
        'window.archiveQA.calls.filter(call=>call.meta?.background).length'
      )
      await evaluate(`${button('重试保存')}.click();${button('重试保存')}.click()`)
      await wait('window.archiveQA.results.length === 8')
      assert.equal(
        await evaluate('window.archiveQA.calls.filter(call=>call.meta?.background).length'),
        readsBeforeRetry,
        'retry only submits the prepared snapshot'
      )
      await evaluate(
        'window.archiveQA.tasks[window.archiveQA.store.job.taskId]={id:window.archiveQA.store.job.taskId,status:"paused",progress:45,backup_detail:"测试暂停状态"}'
      )
      await wait('window.archiveQA.store.job.state === "paused"')
      await pointerClick('document.querySelector(".archive-progress-summary")')
      await wait('!window.archiveQA.store.expanded')
      await compactGeometry()
      assert.equal(
        await evaluate(
          'document.querySelector("[aria-label=本地保存进度]").getAttribute("aria-valuenow")'
        ),
        '45'
      )
      assert.equal(
        await evaluate(
          'document.querySelector(".archive-progress").textContent.includes("已暂停保存")'
        ),
        true
      )
      await evaluate(
        'window.archiveQA.tasks[window.archiveQA.store.job.taskId]={id:window.archiveQA.store.job.taskId,status:"error",progress:78,error:"测试文件保存失败：已保留可读取的文字和时间。".repeat(12)}'
      )
      await wait('window.archiveQA.store.job.state === "error"')
      await compactGeometry()
      assert.equal(
        await evaluate(
          'document.querySelector("[aria-label=本地保存进度]").getAttribute("aria-valuenow")'
        ),
        '78'
      )
      assert.equal(
        await evaluate(
          'document.querySelector(".archive-progress").textContent.includes("测试文件保存失败")'
        ),
        true
      )
      await pointerClick('document.querySelector(".archive-progress-close")')
      await wait('!document.querySelector(".archive-progress")')
      assert.equal(
        await evaluate('!!window.archiveQA.tasks[window.archiveQA.store.job.taskId]'),
        true
      )
      await evaluate(
        'window.archiveQA.tasks[window.archiveQA.store.job.taskId]={id:window.archiveQA.store.job.taskId,status:"completed",progress:100,backup_detail:"真实队列状态模拟：保存完成"}'
      )
      await wait('window.archiveQA.store.job.state === "completed"')
      assert.equal(
        await evaluate('!!document.querySelector(".archive-progress")'),
        false,
        'status refresh must not reopen a dismissed panel'
      )
      await evaluate('window.archiveQA.store.show()')
      await wait('!!document.querySelector(".archive-progress")')
      assert.equal(
        await evaluate(
          'document.querySelector("[aria-label=本地保存进度]").getAttribute("aria-valuenow")'
        ),
        '100'
      )
      assert.equal(
        await evaluate(
          'document.querySelector(".archive-progress").textContent.includes("已保存到本地")'
        ),
        true
      )
      assert.equal(await evaluate('!!document.querySelector(".el-message-box")'), false)
      await pointerClick('document.querySelector(".archive-progress-close")')
      await wait('!document.querySelector(".archive-progress")')
      assert.equal(
        await evaluate('window.archiveQA.tasks[window.archiveQA.store.job.taskId].status'),
        'completed'
      )

      await open()
      await select(['blog', 'messageBoard'])
      await evaluate('window.archiveQA.failBlog=true;window.archiveQA.hold="board"')
      await start()
      await wait('window.archiveQA.pending === "board"')
      assert.equal(
        await evaluate(
          'document.querySelector(".archive-section-warning")?.textContent.includes("当前无权读取正文")'
        ),
        true,
        'the actual warning reason is visible before collection finishes'
      )
      if (process.env.QZONE_SPACE_SCREENSHOTS)
        await fs.writeFile(
          path.join(process.env.QZONE_SPACE_SCREENSHOTS, 'space-progress-warning.png'),
          (await win.webContents.capturePage()).toPNG()
        )
      await evaluate(
        `${button('停止读取并保存')}.click();window.archiveQA.hold="";window.archiveQA.release()`
      )
      await wait('window.archiveQA.results.length === 9')

      await open()
      await select(['friend'])
      await evaluate(
        'document.querySelector(".archive-source-limit").closest(".archive-source-row").scrollIntoView({block:"nearest"})'
      )
      await typeLimit('1500')
      await start()
      await wait('window.archiveQA.results.length === 10')
      assert.equal(await evaluate('window.archiveQA.results[9].sections[0].maxItems'), 1500)

      await open()
      await select(['home', 'blog'])
      await chooseContent([])
      await evaluate('window.archiveQA.failBlog=false')
      const lightStart = await evaluate('window.archiveQA.calls.length')
      await start()
      await wait('window.archiveQA.results.length === 11')
      const lightPayload = await evaluate('window.archiveQA.results[10]')
      assert.equal(
        await evaluate(
          'window.archiveQA.events.filter(event=>event.event==="export_started").at(-1).properties.mode'
        ),
        'text'
      )
      assert.deepEqual(lightPayload.contentOptions, { media: false, comments: false, likes: false })
      assert.equal(lightPayload.feeds.length, 3)
      assert.equal(lightPayload.complete, true)
      assert.ok(lightPayload.feeds.every((feed) => !feed.comments.length && !feed.likers.length))
      assert.deepEqual(
        await evaluate(
          `window.archiveQA.calls.slice(${lightStart}).filter(call=>call.meta?.background&&['comments','html-comments','blog-comments','likes'].includes(call.name)).map(call=>call.name)`
        ),
        [],
        'opting out skips all extra interaction requests'
      )
      assert.match(await evaluate('window.archiveQA.store.job.rangeLabel'), /未选择.*评论.*点赞/)

      await open()
      assert.equal(
        await evaluate('document.querySelectorAll(".archive-content-checks input:checked").length'),
        3,
        'a new archive starts with all content selected'
      )
      await select(['blog'])
      await chooseContent(['comments'])
      const commentsStart = await evaluate('window.archiveQA.calls.length')
      await start()
      await wait('window.archiveQA.results.length === 12')
      const commentsPayload = await evaluate('window.archiveQA.results[11]')
      assert.deepEqual(commentsPayload.contentOptions, {
        media: false,
        comments: true,
        likes: false
      })
      assert.equal(commentsPayload.feeds[0].comments[0].responses.length, 1)
      assert.equal(commentsPayload.complete, true)
      const commentsCalls = await evaluate(
        `window.archiveQA.calls.slice(${commentsStart}).filter(call=>call.meta?.background).map(call=>call.name)`
      )
      assert.ok(commentsCalls.includes('blog-comments'))
      assert.ok(!commentsCalls.includes('likes'))

      await open()
      await select(['home'])
      await chooseContent(['likes'])
      const likesStart = await evaluate('window.archiveQA.calls.length')
      await start()
      await wait('window.archiveQA.results.length === 13')
      const likesPayload = await evaluate('window.archiveQA.results[12]')
      assert.equal(likesPayload.complete, true)
      assert.ok(likesPayload.feeds.some((feed) => feed.likers.length > 0))
      assert.ok(likesPayload.feeds.every((feed) => !feed.comments.length))
      const likesCalls = await evaluate(
        `window.archiveQA.calls.slice(${likesStart}).filter(call=>call.meta?.background).map(call=>call.name)`
      )
      assert.ok(likesCalls.includes('likes'))
      assert.ok(!likesCalls.some((name) => /comments/.test(name)))
      const analytics = await evaluate('window.archiveQA.events')
      assert.ok(analytics.some((event) => event.properties.scope === 'loaded'))
      assert.ok(analytics.some((event) => event.properties.mode === 'comments'))
      assert.equal(analytics.at(-1).properties.mode, 'likes')
      assert.equal(
        analytics.filter(
          (event) => event.event === 'export_failed' && event.properties.stage === 'queue'
        ).length,
        1
      )
      assert.doesNotMatch(
        JSON.stringify(analytics),
        /10001|20002|归档测试|图片之后|谢谢|token|p_skey/
      )

      await evaluate(
        `[...document.querySelectorAll('.fm-source')].find(button=>button.textContent.trim()==='分享').click()`
      )
      await wait('document.querySelector(".fc-link-card")?.textContent.includes("游记第1篇")')
      await evaluate(`${button('好友分享')}.click()`)
      await wait(
        'document.querySelector(".fc-link-card") && document.body.innerText.includes("朋友测试")',
        '好友分享'
      )
      const changeSelect = (label, value) =>
        evaluate(
          `{ const select=document.querySelector('select[aria-label="${label}"]'); select.value="${value}"; select.dispatchEvent(new Event('change',{bubbles:true})) }`
        )
      await changeSelect('分享分类', 2)
      await wait(
        'window.archiveQA.calls.some(c=>c.name==="shares"&&c.payload.friends&&c.payload.type===2) && !!document.querySelector(".fc-link-card")',
        '按分类查看好友分享'
      )
      await changeSelect('分享分类', 0)
      await wait('!!document.querySelector(".fc-link-card")')
      await evaluate(`${button('我的分享')}.click()`)
      await wait(
        'document.querySelector(".fc-link-card") && !document.body.innerText.includes("朋友测试")',
        '重新查看我的分享'
      )
      assert.equal(await evaluate('!!window.__archiveAttack'), false)
      await open()
      assert.deepEqual(
        await evaluate(
          `[...document.querySelectorAll('.archive-source-options input:checked')].map(i=>i.value)`
        ),
        ['share']
      )
      await chooseContent(['media', 'comments'])
      await start()
      await wait('window.archiveQA.results.length===14', 'save both share pages')
      const sharePayload = await evaluate('window.archiveQA.results[13]')
      assert.deepEqual(sharePayload.ownerFields, [])
      assert.equal(sharePayload.complete, true)
      assert.equal(sharePayload.feeds.length, 2)
      assert.equal(sharePayload.feeds[0].contentText, '分享留言 & 回忆')
      assert.equal(sharePayload.feeds[0].linkCard.url, 'https://example.org/notes')
      assert.equal(sharePayload.feeds[1].linkCard.url, '')
      assert.equal(sharePayload.feeds[0].comments[0].author, '读者')
      assert.equal(sharePayload.feeds[0].cmtCount, 1)
      assert.equal(await evaluate('window.archiveQA.events.at(-1).properties.target'), 'share')
      await open()
      await chooseContent([])
      const shareCalls = await evaluate('window.archiveQA.calls.length')
      await start()
      await wait('window.archiveQA.results.length===15')
      assert.equal(
        await evaluate(
          `window.archiveQA.calls.slice(${shareCalls}).some(call=>call.name==='share-comments')`
        ),
        false
      )

      await evaluate(`${button('好友分享')}.click()`)
      await wait(
        'document.querySelector(".fc-link-card") && document.body.innerText.includes("朋友测试")'
      )
      await open()
      assert.deepEqual(
        await evaluate(
          '[...document.querySelectorAll(".archive-source-options input:checked")].map(i=>i.value)'
        ),
        ['friendShares']
      )
      await start()
      await wait('window.archiveQA.results.length===16', '离线保存好友分享')
      const friendShares = await evaluate('window.archiveQA.results[15]')
      assert.equal(friendShares.feeds.length, 2)
      assert.equal(friendShares.feeds[0].archiveSection, 'friendShares')
      assert.equal(friendShares.feeds[0].uin, '20002')
      assert.equal(
        await evaluate(
          'window.archiveQA.calls.filter(c=>c.name==="share-comments").at(-1).payload.author'
        ),
        '20002'
      )

      await win.loadURL(
        process.env.QZONE_SPACE_URL + '/scripts/fixtures/space-archive-controls.html?calendar=1'
      )
      await wait('!!document.querySelector(".photo-module .feed-card")', '照片时间线')
      await evaluate(`${button('日历')}.click()`)
      await wait('document.querySelectorAll(".calendar-grid button").length===2', '按上传时间')
      assert.equal(await evaluate('document.querySelectorAll(".calendar-grid").length'), 1)
      await changeSelect('日历时间依据', 'true')
      await wait(
        'document.querySelectorAll(".calendar-grid").length===2',
        '同一条动态分出拍摄日期未知的照片'
      )
      await changeSelect('日历月份', '2012-07')
      await wait(
        'document.querySelectorAll(".calendar-grid button").length===1',
        '仅筛选指定月份的照片'
      )
      assert.ok(
        await evaluate(
          'document.querySelector(".photo-calendar h3").textContent.includes("2012-07-05")'
        )
      )
      await evaluate('document.querySelector(".calendar-grid button").click()')
      await wait(
        'document.querySelector(".mp-cap-index")?.textContent.includes("1 / 1")',
        '预览筛选后的照片'
      )
      await evaluate(`document.querySelector('button[aria-label="关闭媒体预览"]').click()`)
      await wait('!document.querySelector(".media-preview-mask")')
      await evaluate(`${button('时间线')}.click()`)
      await wait('!!document.querySelector(".photo-module .feed-card")')
      await evaluate(`${button('好友照片')}.click()`)
      await wait(
        'window.archiveQA.stats?.authors.length === 2 && document.querySelectorAll(".friend-photo-card").length===3',
        '好友照片统计'
      )
      assert.deepEqual(
        await evaluate(
          '[window.archiveQA.stats.photos,window.archiveQA.stats.videos,window.archiveQA.stats.authors[0].count]'
        ),
        [2, 1, 2]
      )
      await evaluate('window.archiveQA.privacy.setPrivacyMode(true)')
      await wait(
        'window.archiveQA.stats.authors[0].name === "好友 1" && !document.querySelector(".card-avatar")'
      )
      await evaluate('window.archiveQA.privacy.setPrivacyMode(false)')
      await wait('window.archiveQA.stats.authors[0].name === "同名"')
      await evaluate('window.archiveQA.privacy.setPrivacyMode(true)')
      await evaluate("window.archiveQA.filters.owner='20002'")
      await wait('document.querySelectorAll(".friend-photo-card").length===2', '同名好友按账号区分')
      await evaluate('window.archiveQA.filters.year=2020')
      await wait('document.querySelectorAll(".friend-photo-card").length===1')
      await evaluate(`${button('日历')}.click()`)
      await wait(
        'document.querySelectorAll(".calendar-grid button").length===1 && window.archiveQA.filters.year === 2020',
        '日历保留同一时间依据的年份筛选'
      )
      await evaluate("window.archiveQA.filters.media='video'")
      await wait('document.querySelector(".photo-calendar")?.textContent.includes("没有匹配")')
      await evaluate("window.archiveQA.filters.owner='';window.archiveQA.filters.year='all'")
      await wait('document.querySelectorAll(".calendar-grid button").length===1')

      await win.loadURL(
        process.env.QZONE_SPACE_URL + '/scripts/fixtures/space-archive-controls.html?friend=1'
      )
      await wait(
        'typeof window.archiveQA?.parse === "function" && [...document.querySelectorAll("button")].some(button => button.textContent.includes("离线保存") && !button.disabled)'
      )
      await open()
      assert.deepEqual(
        await evaluate(
          `[...document.querySelectorAll('.archive-source-options input')].map(input=>input.value)`
        ),
        ['home', 'blog', 'messageBoard']
      )
      await evaluate(`${button('取消', 'document.querySelector(".space-archive-dialog")')}.click()`)

      const malicious = await evaluate(
        `window.archiveQA.parse('<div id="blogDetailDiv" style="text-align:center;color:red;font-size:18px"><p>正文</p><img src="https://a.qpic.cn/one.png"><script>window.__archiveAttack=true</script><iframe src="https://evil.invalid/"></iframe><form><input value="private"></form></div>')`
      )
      assert.equal(malicious.complete, false)
      assert.equal(malicious.media.length, 1)
      assert.equal(await evaluate('!!window.__archiveAttack'), false)
      const hidden = await evaluate(
        `window.archiveQA.parse('<div id="blogDetailDiv"><span style="font-size:0px">不显示<img src="https://a.qpic.cn/visible.png"><span style="font-size:14px">可见文字</span></span><p hidden>隐藏段落</p><p style="visibility:hidden">隐藏内容</p><p style="display:none"><img src="https://a.qpic.cn/hidden.png"></p></div>')`
      )
      assert.equal(hidden.media.length, 1, 'zero-size text does not hide an inline image')
      assert.equal(hidden.text, '可见文字')

      await win.loadURL(
        process.env.QZONE_SPACE_URL + '/scripts/fixtures/space-archive-controls.html?group=1'
      )
      await wait('!!window.archiveQA?.store')
      const groupClick = async (selector) => {
        const target = 'document.querySelector(' + JSON.stringify(selector) + ')'
        await wait('!!' + target, selector)
        await evaluate(target + '.click()')
      }
      await groupClick('button[aria-label="群"]')
      await wait('document.querySelector(".album-cover")?.title === "冬日出游"')
      await wait('document.querySelector(".group-number")?.textContent.includes("555555")')
      assert.equal(
        await evaluate(
          '!!document.querySelector(".leave-group") || document.querySelector(".in-group").textContent.includes("返回空间")'
        ),
        false
      )
      await groupClick('.in-group .drawer-back-slot.visible button')
      await wait('!document.querySelector(".group-space")')
      await groupClick('button[aria-label="群"]')
      await wait('!!document.querySelector(".album-cover")')
      assert.equal(
        await evaluate('!!document.querySelector(".group-scroll .spring-snow-cap")'),
        false
      )
      await evaluate(`{
        document.documentElement.dataset.themeFamily = 'festival'
        document.documentElement.dataset.theme = window.archiveQA.theme.value = 'spring-festival-dark'
        window.archiveQA.cleared = 0
        document.addEventListener('qzone-holiday-action', event => {
          if (event.detail === 'snow_scroll') window.archiveQA.cleared++
        })
      }`)
      const checkSnowRow = async (columns) => {
        await wait(
          `(() => {
          const rects = selector => Array.from(document.querySelectorAll(selector), node => node.getBoundingClientRect())
          const covers = rects('.album-grid .cover')
          const row = covers.filter(cover => cover.top === covers[0].top)
          const snow = rects('.album-grid .spring-snow-piece')
          const onCover = (r, c) => r.left >= c.left && r.right <= c.right && r.top < c.top && r.bottom > c.top
          return row.length === ${columns} && row.every(c => snow.some(r => onCover(r, c)))
            && snow.every(r => row.some(c => onCover(r, c)))
        })()`,
          '只在首排每个封面上积雪，避开列间隙'
        )
      }
      const clearSnow = async (selector, top, hits) => {
        await wait(`!!document.querySelector('${selector} .spring-snow-piece')`)
        await evaluate(`document.querySelector('.group-scroll').scrollTop = ${top}`)
        await wait(
          `window.archiveQA.cleared === ${hits} && !document.querySelector('${selector} .spring-snow-mound')`,
          '滚动到搜索栏清雪'
        )
        await evaluate("document.querySelector('.group-scroll').scrollTop = 0")
        await wait(`!!document.querySelector('${selector} .spring-snow-mound')`, '回到顶部重新积雪')
      }
      await checkSnowRow(4)
      await evaluate("document.querySelector('.album-grid').style.maxWidth = '510px'")
      await checkSnowRow(3)
      await evaluate("document.querySelector('.album-grid').style.maxWidth = ''")
      await checkSnowRow(4)
      await clearSnow('.album-grid', 100, 1)
      await groupClick('.group-tabs [aria-label="群公告"]')
      await wait('!!document.querySelector(".notice-pin")')
      await evaluate('window.archiveQA.privacy.setPrivacyMode(true)')
      await wait('document.querySelector(".notice-header")?.textContent.includes("已隐藏")')
      assert.equal(
        await evaluate('document.querySelector(".group-scroll").textContent.includes("明天集合")'),
        false
      )
      await evaluate('window.archiveQA.privacy.setPrivacyMode(false)')
      await wait('document.querySelector(".group-scroll")?.textContent.includes("明天集合")')
      assert.equal(
        await evaluate('document.querySelector(".notice-tag").textContent'),
        '发给新成员'
      )
      assert.match(
        await evaluate('document.querySelector(".notice-header").textContent'),
        /2 人已读/
      )
      assert.match(
        await evaluate('document.querySelector(".group-scroll").textContent'),
        /明天集合\n小组 出发/
      )
      assert.equal(await evaluate('!!document.querySelector("#unexpected-notice-image")'), false)
      await evaluate('window.archiveQA.privacy.setPrivacyMode(true)')
      await groupClick('.group-tabs [aria-label="群动态"]')
      await wait('document.querySelector(".post-replies")?.textContent.includes("下次见")')
      await wait('!!document.querySelector(".post .spring-snow-piece")')
      assert.equal(await evaluate('document.querySelectorAll(".post .spring-snow-cap").length'), 1)
      await clearSnow('.post', 22, 2)
      await evaluate(`{
        window.archiveQA.theme.value = ''
        delete document.documentElement.dataset.theme
        delete document.documentElement.dataset.themeFamily
      }`)
      await wait('!document.querySelector(".group-scroll .spring-snow-cap")')
      assert.equal(
        await evaluate('document.querySelector(".group-heading .is-group img")?.src'),
        'https://p.qlogo.cn/gh/555555/555555/100'
      )
      assert.equal(
        await evaluate(
          '!!document.querySelector(".directory-modes") || document.querySelector(".group-space").textContent.includes("网页版")'
        ),
        false
      )
      const visit = async (selector, uin) => {
        await evaluate('window.archiveQA.visited=null')
        await groupClick(selector)
        await wait('window.archiveQA.visited === ' + JSON.stringify(uin), selector)
      }
      await evaluate(`${button('只看我上传的')}.click()`)
      await wait(`!!${button('显示全部动态')}`)
      await evaluate(`${button('显示全部动态')}.click()`)
      await visit('.post-author img', '20002')
      await visit('.post-likes .identity-label', '30003')
      await visit('.comment-line .identity-label', '30003')
      await visit('.comment-line.response .identity-label', '40004')
      await groupClick('.post-album')
      await visit('.album-creator img', '30003')
      await wait('!!document.querySelector(".group-album .photo-item")')
      const photoDates = await evaluate(
        '[...document.querySelectorAll(".group-album .date-title")].map(h=>h.textContent.trim())'
      )
      assert.match(photoDates[0], /^2023年11月\d+日$/)
      assert.equal(photoDates[1], '时间未知')
      assert.equal(await evaluate('!!document.querySelector(".photo-uploader")'), false)
      await evaluate('window.archiveQA.privacy.setPrivacyMode(false)')
      await visit('.photo-uploader .identity-label', '20002')
      await evaluate(`${button('筛选', 'document.querySelector(".group-album")')}.click()`)
      await changeSelect('按上传人筛选', '10001')
      await wait(`!!${button('显示全部上传人')}`)
      await evaluate(`${button('显示全部上传人')}.click()`)
      await wait('document.querySelectorAll(".group-album .photo-item").length === 2')
      await changeSelect('按上传人筛选', '20002')
      await wait('document.querySelectorAll(".group-album .photo-item").length === 1', '筛选上传人')
      await changeSelect('按上传人筛选', '')
      await wait('document.querySelectorAll(".group-album .photo-item").length === 2', '清空筛选')
      assert.equal(await evaluate('document.querySelector(".album-back").textContent.trim()'), '')
      await groupClick('.group-heading .album-back[aria-label="返回"]')
      await wait('document.activeElement.matches(".post-album")')
      await groupClick('.group-directory button:nth-child(2)')
      await wait('document.querySelector(".group-number")?.textContent.includes("666666")')
      assert.equal(
        await evaluate(
          'document.querySelector(".group-tabs [aria-pressed=true]").textContent.trim()'
        ),
        '群动态'
      )
      await evaluate(
        `{const input=document.querySelector('.in-group .drawer-search input'); input.value='555555';input.dispatchEvent(new Event('input',{bubbles:true}))}`
      )
      await wait('document.querySelectorAll(".group-directory button").length===1')
      await groupClick('.group-directory button:first-child')
      await wait('document.querySelector(".group-number")?.textContent.includes("555555")')
      await groupClick('.contact-panel-heading .locate-group')
      await wait('document.activeElement.matches(".group-directory button.active")')
      await groupClick('.group-tabs [aria-label="与我相关"]')
      await wait(
        'document.querySelectorAll(".group-scroll .post").length===2',
        '短列表应自动填充下一页'
      )
      await groupClick('.group-tabs [aria-label="回收站"]')
      await wait('document.querySelector(".cover-label")?.textContent.includes("滑雪")')
      await visit('.album-details .identity-label', '20002')
      assert.ok(
        await evaluate(`(() => {
        const tile = document.querySelector('.recycle-grid .album-tile:last-child')
        const name = tile.querySelector('.identity-label')
        const date = tile.querySelector('.identity-text small')
        return !tile.querySelector('.cover-label') && tile.scrollWidth <= tile.clientWidth + 1 &&
          name.offsetHeight <= 22 && date.offsetTop >= name.offsetTop + name.offsetHeight &&
          date.scrollWidth <= date.clientWidth + 1
      })()`),
        '回收站未命名照片隐藏占位标题，长昵称和日期分行且不溢出'
      )
      await evaluate('window.archiveQA.busyAlbums=true')
      await groupClick('.recycle-tabs button:nth-child(2)')
      await wait(
        'document.querySelector(".group-space [role=alert]")?.textContent.includes("相册服务繁忙")'
      )
      assert.equal(
        await evaluate(
          'window.archiveQA.calls.filter(c=>c.name==="group" && c.payload.section==="recycleAlbums").length'
        ),
        2
      )
      assert.ok(
        await evaluate(
          'parseFloat(getComputedStyle(document.querySelector(".group-space .empty-actions button")).paddingLeft) >= 12'
        )
      )
      assert.ok(
        await evaluate('!!document.querySelector(".group-scroll > .empty-state:only-child")'),
        '首次读取失败时不保留空列表'
      )
      await evaluate('window.archiveQA.busyAlbums=false')
      await groupClick('.group-space .empty-actions button')
      await wait('document.querySelector(".cover-label")?.textContent.includes("毕业季")')
      await visit('.album-details .identity-label', '30003')
      await groupClick('.recycle-tabs button:nth-child(3)')
      await wait('document.querySelector(".deletions")?.textContent.includes("删除了影像")')
      await visit('.deletions .identity-label', '40004')
      assert.equal(
        await evaluate('document.querySelector(".group-space").textContent.includes("离线保存")'),
        false
      )
      await evaluate("window.archiveQA.fileLoginNeeded=true;window.archiveQA.verifyAccount='20002'")
      await groupClick('.group-tabs [aria-label="群文件"]')
      await wait(`!!${button('扫码验证')}`)
      await groupClick('.group-tabs [aria-label="群动态"]')
      await evaluate('window.archiveQA.fileLoginNeeded=false')
      await groupClick('.group-tabs [aria-label="群文件"]')
      await wait('!!document.querySelector(".open-folder")', '切换标签后重试失败的目录')
      await evaluate('window.archiveQA.fileLoginNeeded=true')
      await groupClick('.open-folder')
      await wait(`!!${button('扫码验证')}`)
      await evaluate(`${button('扫码验证')}.click()`)
      await wait(
        'document.querySelector(".group-login-dialog")?.textContent.includes("账号不同")',
        '拒绝切换为不同账号'
      )
      await evaluate("window.archiveQA.verifyAccount='10001'")
      await evaluate(`${button('重新获取二维码')}.click()`)
      await wait(
        '!document.querySelector(".group-login-dialog") && document.querySelector(".open-file")?.title === "计划.txt"',
        '验证后停留在原文件夹'
      )
      await groupClick('.group-tabs [aria-label="群动态"]')
      await groupClick('.group-directory button:nth-child(2)')
      await groupClick('.group-directory button:first-child')
      await evaluate("window.archiveQA.hold='files'")
      await groupClick('.group-tabs [aria-label="群文件"]')
      await wait('document.querySelector(".file-stats")?.textContent.includes("78")')
      await wait('!!document.querySelector(".collection-loading .loading-content")')
      const statsTop = 'document.querySelector(".file-stats").getBoundingClientRect().top'
      const loadingTop = await evaluate(statsTop)
      assert.ok(
        await evaluate(`(() => {
        const rect = s => document.querySelector(s).getBoundingClientRect()
        const controls = rect('.file-controls'), stats = rect('.file-stats')
        const spinner = rect('.collection-loading .loading-content')
        return Math.abs(stats.bottom - rect('.group-space').bottom) <= 1 &&
          Math.abs(spinner.top + spinner.height / 2 - (controls.bottom + stats.top) / 2) <= 1
      })()`),
        '内容加载居中，统计栏固定在底部'
      )
      await evaluate('window.archiveQA.hold=null;window.archiveQA.release()')
      await wait('document.querySelectorAll(".file-row").length===30')
      assert.equal(await evaluate(statsTop), loadingTop)
      assert.equal(
        await evaluate('document.querySelector(".file-heading .file-downloads").textContent'),
        '下载次数'
      )
      assert.equal(
        await evaluate('document.querySelector(".file-row .file-downloads").textContent'),
        '2'
      )
      assert.equal(await evaluate('document.querySelectorAll(".file-row .file-action").length'), 0)
      await groupClick('.open-folder')
      await visit('.file-row .file-owner .identity-label', '20002')
      await groupClick('.open-file')
      await wait('document.querySelector(".group-file-dialog h3")?.textContent === "计划.txt"')
      assert.equal(
        await evaluate(
          'document.querySelector(".group-file-dialog").textContent.includes("活动安排")'
        ),
        true
      )
      assert.equal(
        await evaluate(
          '/预览|另存为|网页版|下载文件/.test(document.querySelector(".group-file-dialog").textContent)'
        ),
        false
      )
      await visit('.group-file-dialog .identity-label', '20002')
      await wait('!document.querySelector(".group-file-dialog")')
      await groupClick('.open-file[aria-label^="查看详情"]')
      await wait('!!document.querySelector(".group-file-dialog .file-facts")')
      await groupClick('.group-file-dialog .el-dialog__headerbtn')
      await wait('!document.querySelector(".group-file-dialog")')
      await groupClick('.group-tabs [aria-label="群成员"]')
      await wait('document.querySelectorAll(".member-row").length>=30')
      await wait('document.querySelector(".member-dates")?.textContent.includes("Q 龄 10 年")')
      await evaluate(
        '{const el=document.querySelector(".group-scroll");el.scrollTop=el.scrollHeight}'
      )
      await wait('document.querySelectorAll(".member-row").length>=60', '群成员滚动翻页')
      await evaluate(
        '{const el=document.querySelector(".group-scroll");el.scrollTop=el.scrollHeight}'
      )
      await wait('document.querySelectorAll(".member-row").length===65')
      assert.equal(await evaluate('document.querySelectorAll(".group-directory button").length'), 2)
      await groupClick('.group-tabs [aria-label="群文件"]')
      await wait('document.querySelector(".open-file")?.title === "计划.txt"')
      await groupClick('.group-space .album-path button')
      await wait('document.activeElement.classList.contains("open-folder")')
      assert.equal(
        await evaluate('document.querySelector(".group-space").textContent.includes("加载更多")'),
        false
      )
      await evaluate(
        '{const el=document.querySelector(".group-scroll"); el.scrollTop=el.scrollHeight}'
      )
      await wait('document.querySelectorAll(".file-row").length===31', '滚动自动翻页')
      await evaluate("window.archiveQA.fileLoginNeeded='next-page'")
      await evaluate(`${button('搜索全群')}.click()`)
      await wait('document.querySelector(".global-status")?.textContent.includes("扫码验证")')
      assert.equal(await evaluate('document.querySelectorAll(".file-row").length'), 30)
      await evaluate(`${button('扫码验证')}.click()`)
      await wait(
        'document.querySelector(".global-status")?.textContent.includes("全群搜索完成")',
        '全群搜索'
      )
      assert.equal(await evaluate('document.querySelectorAll(".file-row").length'), 32)
      assert.ok(
        await evaluate(
          '[...document.querySelectorAll(".result-path")].some(p=>p.textContent.includes("活动安排"))'
        )
      )
      await evaluate(`${button('返回目录')}.click()`)
      await wait('document.querySelectorAll(".file-row").length===31', '还原当前目录')
      await evaluate(
        `{const input=document.querySelector('.file-filter input');input.value='下页';input.dispatchEvent(new Event('input',{bubbles:true}))}`
      )
      await wait('document.querySelector(".open-file")?.title === "下页.txt"')
      await groupClick('.group-tabs [aria-label="群动态"]')
      await groupClick('.group-tabs [aria-label="群文件"]')
      await wait('document.querySelector(".open-file")?.title === "下页.txt"')
      assert.ok(
        await evaluate(`(() => {
        const root=document.querySelector('.group-scroll')
        const gap=root.querySelector('.file-heading').getBoundingClientRect().top-root.getBoundingClientRect().top
        return root.scrollTop===0 && gap>=0 && gap<=24
      })()`),
        '筛选短列表并切换栏目后从顶部显示'
      )
      await groupClick('.group-tabs [aria-label="群相册"]')
      await evaluate("window.archiveQA.hold='group'")
      await groupClick('.group-directory button:nth-child(2)')
      await wait("window.archiveQA.pending==='group'")
      await evaluate('window.archiveQA.hold=null')
      await groupClick('.group-directory button:first-child')
      await wait('document.querySelector(".album-cover")?.title === "冬日出游"')
      await evaluate('window.archiveQA.release()')
      await wait('!window.archiveQA.pending')
      await delay(80)
      assert.equal(await evaluate('document.querySelector(".album-cover")?.title'), '冬日出游')
      await evaluate('window.archiveQA.browsing=false')
      const archiveStart = await evaluate('window.archiveQA.calls.length')
      await open()
      assert.deepEqual(
        await evaluate(
          `[...document.querySelectorAll('.archive-source-options input:checked')].map(input=>input.value)`
        ),
        ['groupAlbums']
      )
      await select(['groupAlbums', 'groupFiles'])
      await start()
      await wait('window.archiveQA.results.length === 1', 'group archive submission')
      const groupPayload = await evaluate('window.archiveQA.results[0]')
      assert.equal(groupPayload.groupId, '555555')
      assert.equal(groupPayload.complete, true)
      assert.equal(groupPayload.feeds.length, 2)
      assert.equal(
        await evaluate(
          `window.archiveQA.calls.slice(${archiveStart}).every(call=>call.meta.background)`
        ),
        true
      )
      win.setContentSize(1080, 750)
      await win.loadURL(
        process.env.QZONE_SPACE_URL + '/scripts/fixtures/space-archive-controls.html'
      )
      await evaluate(`${button('与我相关')}.click()`)
      await wait('document.querySelectorAll(".fc-interaction-original").length === 25')
      assert.equal(
        await evaluate(
          'window.archiveQA.calls.filter(entry=>entry.name==="mobileInteractions" && entry.payload.stream===2).length'
        ),
        2
      )
      assert.equal(await evaluate('!!document.querySelector(".content-partial-notice")'), false)
      const mentions = `(el) => [el.textContent.includes('@小企鹅'), el.textContent.includes('@QQ 用户'), /@\\{uin:|30003|40004/.test(el.textContent)]`
      assert.deepEqual(
        await evaluate(`(${mentions})(document.querySelector('.fc-interaction-original'))`),
        [true, true, false]
      )
      const initialInteractionCalls = await evaluate(
        'window.archiveQA.calls.filter(entry=>entry.name==="mobileInteractions").length'
      )
      await evaluate('window.archiveQA.failInteractionPage = true')
      await evaluate(`(() => {
        const el=document.querySelector('.fm-scroll .el-scrollbar__wrap');
        el.scrollTop=el.scrollHeight;
        el.dispatchEvent(new Event('scroll'));
      })()`)
      await wait(
        `window.archiveQA.calls.filter(entry=>entry.name==="mobileInteractions").length > ${initialInteractionCalls}`
      )
      await wait(
        'document.querySelector(".content-partial-notice")?.textContent.includes("移动端通知")'
      )
      assert.equal(
        await evaluate('document.querySelectorAll(".fc-interaction-original").length'),
        25
      )
      await evaluate(
        'window.archiveQA.failInteractionPage=false; document.querySelector(".content-partial-notice button").click()'
      )
      await wait('document.querySelectorAll(".fc-interaction-original").length === 26')
      await evaluate(
        `${button('提及', 'document.querySelector(\'[aria-label="互动类型"]\')')}.click()`
      )
      await wait('document.querySelectorAll(".fc-interaction-original").length === 1')
      await evaluate('document.querySelector(".fc-interaction-original").click()')
      await wait(
        'document.querySelector(".interaction-original-body")?.textContent.includes("原动态测试正文")'
      )
      assert.deepEqual(
        await evaluate(`(${mentions})(document.querySelector('.interaction-original-body'))`),
        [true, true, false]
      )
      await evaluate(
        'document.querySelector(".interaction-original-body").closest(".el-dialog").querySelector(".el-dialog__headerbtn").click()'
      )
      await wait('!document.querySelector(".interaction-original-body")')
      await open()
      await evaluate('document.querySelector(\'.archive-scope input[value="loaded"]\').click()')
      await start()
      await wait('window.archiveQA.results.length === 1')
      const interactionPayload = await evaluate('window.archiveQA.results[0]')
      assert.equal(interactionPayload.feeds.length, 26)
      assert.equal(
        interactionPayload.feeds.filter((feed) => feed.interaction.kind === 'mention').length,
        1
      )

      const writeArchive = async (input, name) => {
        const output = path.join(process.env.QZONE_SPACE_PROFILE, name)
        await fs.mkdir(path.join(output, 'images'), { recursive: true })
        await fs.mkdir(path.join(output, 'assets'))
        const snapshot = normalizeFeedArchive(input)
        const saved = {}
        for (const asset of snapshot.assets) {
          const file = `images/${asset.id}.png`
          await fs.copyFile(
            path.join(process.env.QZONE_SPACE_PROFILE, 'media/landscape.png'),
            path.join(output, file)
          )
          saved[asset.id] = { file, width: 800, height: 450 }
        }
        const files = buildFeedArchiveFiles(snapshot, saved)
        await fs.writeFile(path.join(output, 'index.html'), files.html)
        await fs.writeFile(path.join(output, '动态记录.json'), files.json)
        await fs.writeFile(path.join(output, 'assets/archive.css'), files.styles)
        await fs.writeFile(path.join(output, 'assets/archive.js'), feedArchiveScript)
        return output
      }
      const output = await writeArchive(payload, 'offline')
      const groupOutput = await writeArchive(groupPayload, 'offline-group')
      const shareOutput = await writeArchive(sharePayload, 'offline-share')
      const interactionOutput = await writeArchive(interactionPayload, 'offline-interactions')
      const remote = []
      win.webContents.session.webRequest.onBeforeRequest(
        { urls: ['http://*/*', 'https://*/*'] },
        (request, done) => {
          remote.push(request.url)
          done({ cancel: true })
        }
      )
      await win.webContents.session.enableNetworkEmulation({ offline: true })
      await win.loadFile(path.join(interactionOutput, 'index.html'))
      const offlineInteractions = await evaluate(`(() => {
        const filter=document.querySelector('#archive-interaction')
        filter.value='mention'
        filter.dispatchEvent(new Event('change'))
        const visible=[...document.querySelectorAll('.feed-card')].filter(card=>!card.hidden)
        const original=visible[0].querySelector('.archive-interaction-original')
        original.querySelector('summary').click()
        return [visible.length,original.open,original.textContent.includes('原动态测试正文')]
      })()`)
      assert.deepEqual(offlineInteractions, [1, true, true])
      for (const width of [375, 768, 1280]) {
        win.setContentSize(width, 900)
        await win.loadFile(path.join(shareOutput, 'index.html'))
        const shareView = await evaluate(`(async()=>{
          const card=[...document.querySelectorAll('article[data-section="share"]')].find(el=>el.textContent.includes('游记第1篇'))
          const image=card.querySelector('.archive-link img')
          await image.decode()
          return [document.querySelectorAll('article[data-section="share"]').length,
            card.innerText.includes('游记第1篇'),card.textContent.includes('来自分享的评论'),
            card.textContent.includes('https://example.org/notes'),image.naturalWidth>0,
            document.documentElement.scrollWidth<=innerWidth,!!window.__archiveAttack]
        })()`)
        assert.deepEqual(shareView, [2, true, true, true, true, true, false])
        const dates = await evaluate(`(()=>{
          const month=document.querySelector('#memory-month'),day=document.querySelector('#memory-day')
          const count=()=>document.querySelectorAll('.feed-card:not([hidden])').length
          month.value='2';month.onchange()
          const leap=day.options.length
          month.value='1';month.onchange()
          day.value='2';day.onchange()
          const one=count()
          document.querySelector('#memory-clear').click()
          return [leap,one,count()]
        })()`)
        assert.deepEqual(dates, [30, 1, 2])
        await win.loadFile(path.join(groupOutput, 'index.html'))
        const groupView = await evaluate(`(async()=>{
          const visible=()=>[...document.querySelectorAll('article:not([hidden])')];
          const first = visible()[0];
          const photos=first.querySelectorAll('.feed-photo')
          const count=visible().length
          photos[0].click()
          document.querySelector('[data-viewer-next]').click()
          const image = document.querySelector('#viewer-image')
          await image.decode()
          const title=document.querySelector('#viewer-caption').textContent
          document.querySelector('[data-viewer-close]').click()
          document.querySelector('button[data-section="groupFiles"]').click()
          const file = visible()[0].textContent.includes('出游计划.pdf')
          const search=document.querySelector('#archive-search')
          search.value='不匹配'
          search.dispatchEvent(new Event('input'))
          const empty = !visible().length
          search.value='小明'
          search.dispatchEvent(new Event('input'))
          return [count,photos.length,title,file,empty,visible().length,document.documentElement.scrollWidth>innerWidth+1]
        })()`)
        assert.deepEqual(groupView, [1, 2, '第二天', true, true, 1, false])
        await win.loadFile(path.join(output, 'index.html'))
        await evaluate(
          `(async()=>{for(const image of [...document.images].filter(image=>image.hasAttribute('src'))){image.loading='eager';await image.decode()}await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))})()`
        )
        assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth+1'), false)
        await evaluate(
          `document.querySelector('button[data-section=blog]').click();document.querySelector('.blog-entry>summary').click()`
        )
        await wait('document.querySelector(".blog-entry").open')
        assert.equal(
          await evaluate(
            `[...document.querySelectorAll('.feed-card')].filter(card=>!card.hidden).length`
          ),
          1
        )
        assert.equal(
          await evaluate(
            `getComputedStyle(document.querySelector('.archive-document .doc-color-336699')).color`
          ),
          'rgb(51, 102, 153)'
        )
        assert.equal(
          await evaluate(
            `document.querySelector('.blog-entry .archive-document').textContent.includes('图片之后的文字')`
          ),
          true
        )
        const documentLayout = await evaluate(`(() => {
          const body=document.querySelector('.blog-entry .archive-document');
          const rows=[...body.querySelectorAll('div')].filter(row=>/^连续文字第[一二]行$/.test(row.textContent));
          const pre=body.querySelector('pre');
          return {whiteSpace:getComputedStyle(body).whiteSpace,
            rowGap:rows[1].getBoundingClientRect().top-rows[0].getBoundingClientRect().bottom,
            preText:pre.innerText, preSpace:getComputedStyle(pre).whiteSpace,
            emoji:body.querySelector('.qq-emoji')?.naturalWidth,
            rawEmoji:/\\[em\\]e\\d+/.test(body.innerText)};
        })()`)
        assert.equal(
          documentLayout.whiteSpace,
          'normal',
          'HTML indentation is not visible blank lines'
        )
        assert.ok(
          Math.abs(documentLayout.rowGap) < 1,
          'consecutive DIV lines keep the original spacing'
        )
        assert.equal(documentLayout.preText, '预排第一行\n  预排第二行')
        assert.equal(documentLayout.preSpace, 'pre-wrap')
        assert.ok(documentLayout.emoji > 0, 'body emoji decodes from a local file while offline')
        assert.equal(documentLayout.rawEmoji, false)
        assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth+1'), false)
        await evaluate(
          'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))'
        )
        if (process.env.QZONE_SPACE_SCREENSHOTS)
          await fs.writeFile(
            path.join(process.env.QZONE_SPACE_SCREENSHOTS, `space-blog-${width}.png`),
            (await win.webContents.capturePage()).toPNG()
          )
        await evaluate(
          `document.querySelector('.blog-entry .archive-document [data-view-photo]').click()`
        )
        assert.equal(await evaluate('document.querySelector("#photo-viewer").open'), true)
        await evaluate('document.querySelector("#photo-viewer").close()')
        await evaluate(`document.querySelector('button[data-section=messageBoard]').click()`)
        assert.equal(
          await evaluate(
            `[...document.querySelectorAll('.archive-board-card')].filter(card=>!card.hidden).length`
          ),
          2
        )
        assert.equal(
          await evaluate(`document.querySelector('.board-private').textContent`),
          '仅彼此可见'
        )
        assert.equal(
          await evaluate(
            `document.querySelector('.archive-board-card').textContent.includes('第 2 楼')`
          ),
          true
        )
        assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth+1'), false)
        await evaluate(
          'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))'
        )
        if (process.env.QZONE_SPACE_SCREENSHOTS)
          await fs.writeFile(
            path.join(process.env.QZONE_SPACE_SCREENSHOTS, `space-board-${width}.png`),
            (await win.webContents.capturePage()).toPNG()
          )
        await evaluate(`document.querySelector('button[data-section=all]').click()`)
        assert.equal(
          await evaluate(
            `[...document.querySelectorAll('.feed-card')].filter(card=>!card.hidden).length`
          ),
          5
        )
        assert.equal(await evaluate('!!window.__archiveAttack'), false)
      }
      for (const [name, chosenPayload] of [
        ['text-only', lightPayload],
        ['comments-only', commentsPayload],
        ['likes-only', likesPayload]
      ]) {
        const chosenOutput = path.join(process.env.QZONE_SPACE_PROFILE, name)
        await fs.mkdir(path.join(chosenOutput, 'images'), { recursive: true })
        await fs.mkdir(path.join(chosenOutput, 'assets'))
        const chosenSnapshot = normalizeFeedArchive(chosenPayload)
        assert.ok(chosenSnapshot.assets.every((asset) => !['photo', 'video'].includes(asset.kind)))
        const chosenSaved = {}
        for (const asset of chosenSnapshot.assets) {
          const file = `images/${asset.id}.png`
          await fs.copyFile(
            path.join(process.env.QZONE_SPACE_PROFILE, 'media/landscape.png'),
            path.join(chosenOutput, file)
          )
          chosenSaved[asset.id] = { file, width: 800, height: 450 }
        }
        const chosenFiles = buildFeedArchiveFiles(chosenSnapshot, chosenSaved)
        assert.equal(JSON.parse(chosenFiles.json).complete, true)
        assert.equal(chosenFiles.missing, 0)
        await fs.writeFile(path.join(chosenOutput, 'index.html'), chosenFiles.html)
        await fs.writeFile(path.join(chosenOutput, 'assets/archive.css'), chosenFiles.styles)
        await fs.writeFile(path.join(chosenOutput, 'assets/archive.js'), feedArchiveScript)
        for (const width of [375, 768, 1280]) {
          win.setContentSize(width, 900)
          await win.loadFile(path.join(chosenOutput, 'index.html'))
          await evaluate(
            `(async()=>{for(const image of [...document.images].filter(image=>image.hasAttribute('src'))){image.loading='eager';await image.decode()}await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))})()`
          )
          assert.equal(await evaluate('document.documentElement.scrollWidth>innerWidth+1'), false)
          assert.equal(await evaluate('!!document.querySelector(".archive-content-note")'), true)
          assert.equal(await evaluate('!!document.querySelector(".feed-photo, video")'), false)
          assert.equal(
            await evaluate('!!document.querySelector(".archive-comments")'),
            chosenPayload.contentOptions.comments
          )
          assert.equal(
            await evaluate('!!document.querySelector(".archive-likes")'),
            chosenPayload.contentOptions.likes
          )
          assert.equal(
            await evaluate('/未读全|图片暂未保存/.test(document.body.textContent)'),
            false,
            'deliberate exclusions must not look like failed collection'
          )
          if (chosenPayload.sections.some((section) => section.key === 'blog')) {
            assert.equal(
              await evaluate('document.body.textContent.includes("图片之后的文字")'),
              true
            )
            assert.ok(await evaluate('document.querySelector(".qq-emoji")?.naturalWidth'))
          }
          if (process.env.QZONE_SPACE_SCREENSHOTS && width === 1280)
            await fs.writeFile(
              path.join(process.env.QZONE_SPACE_SCREENSHOTS, `space-${name}.png`),
              (await win.webContents.capturePage()).toPNG()
            )
        }
      }
      assert.deepEqual(remote, [])
      assert.deepEqual(errors, [])
      console.log(
        'SPACE_ARCHIVE_OK: group gallery, directory and search, native content selection skips excluded requests and assets, preserves text and emoji, and stays complete; defaults and independent comments/likes verified; fixed progress heights, custom limits, close/retry; three offline viewport sizes, zero remote requests and zero console errors'
      )
      win.destroy()
      app.exit(0)
    } catch (error) {
      console.error(error)
      console.error(errors)
      win.destroy()
      app.exit(1)
    }
  })
  .catch((error) => {
    console.error(error)
    app.exit(1)
  })
