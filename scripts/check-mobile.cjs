'use strict'
// Optional end-to-end test. Use only a local server with a prepared cache.
const {chromium}=require('playwright')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const records=require('./edition-notes.json')
const base='http://127.0.0.1:'+Number(process.env.PORT||4311)
const dir=path.join(__dirname,'../test-results','proof-'+Date.now())
fs.mkdirSync(dir,{recursive:true})
console.log(dir)
;(async()=>{
  const browser=await chromium.launch({headless:true})
  const errors=[],badRequests=[]
  async function open(width,height,js=true) {
    const page=await browser.newPage({viewport:{width,height},javaScriptEnabled:js,locale:'ko-KR',
      deviceScaleFactor:1,hasTouch:width<=430,isMobile:width<=430})
    page.setDefaultTimeout(4500)
    page.on('pageerror',e=>errors.push(e.message))
    await page.route('**/*',route=>{
      const request=route.request()
      const url=new URL(request.url())
      if (url.origin!==base || request.method()!=='GET' || decodeURIComponent(url.href).includes('비공개원고')) {
        badRequests.push(url.pathname)
        return route.abort()
      }
      return route.continue()
    })
    return page
  }
  const shot=(p,label)=>p.screenshot({path:dir+'/'+label+'.png'})
  const fit=async(p,label)=>{
    const overflow=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open],.storyLead,.witness')]
      .filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>[x.id||x.className,x.scrollWidth,x.clientWidth]))
    assert.deepEqual(overflow,[],label)
  }
  try {
    const nojs=await open(390,844,false)
    for(const r of records) {
      await nojs.goto(base+'/'+r.page+'.html')
      await fit(nojs,r.page+' noJS')
      assert.equal(await nojs.locator('#storySource').getAttribute('href'),r.link)
      assert.ok(await nojs.locator('#fixedTitle').isVisible())
      if (r.page==='pentaport') await shot(nojs,'static')
    }
    await nojs.close()
    for (const width of [390,320,360,430,768,1024,1440]) {
      const p=await open(width,width>=768?960:844)
      for (const r of records) {
        const url=base+'/'+r.page+'.html'
        await p.goto(url)
        await p.locator('#openFile').waitFor()
        await fit(p,r.page+' '+width)
        if (width===390 || (width===1440&&r.page==='pentaport') || width===320&&r.page==='pentaport') await shot(p,r.page+'-'+width)
        if (!await p.locator('#mode[data-demo=true]').count()) {
          assert.equal(await p.locator('#question').inputValue(),r.slug)
          assert.equal(await p.locator('#source').getAttribute('href'),r.link)
        }
        await p.locator('#tryStory').click()
        await fit(p,r.page+' file '+width)
        if(width===390) await shot(p,r.page+'-proof')
        const checks=p.locator('#fileRows input')
        assert.ok(await checks.count())
        await checks.first().uncheck()
        if (await checks.count()===1) assert.ok(await p.locator('#saveFile').isDisabled())
        await checks.first().check()
        await p.locator('#manuscript .close').click()
      }
      console.log(width+'px · '+records.length+' pages, archive dialogs OK')
      if (width===390) {
        await p.goto(base+'/pentaport.html')
        await p.locator('#openFile').click()
        const demo=await p.locator('#mode[data-demo=true]').count()
        if (!demo) {
          const week='2026-12-20'
          const pin=async()=>{
            if (await p.locator('#week').inputValue()!==week) {
              await p.locator('#week').selectOption(week)
              await p.locator('#openFile').waitFor()
            }
          }
          await p.locator('#manuscript .close').click()
          await pin()
          await p.locator('#write').click()
          assert.equal(await p.locator('#editorSource').getAttribute('href'),records[0].link)
          await p.locator('#editor .close').click()
          await p.locator('#card').click()
          await p.locator('#cardSource').waitFor()
          assert.equal(await p.locator('#cardSource').getAttribute('href'),records[0].link)
          assert.ok(await p.locator('#preview img').isVisible())
          await p.locator('#preview .close').click()
          await p.locator('#openFile').click()
          const original='\uFEFF# 비공개원고\r\n\r\n## AI 6곳 중 1곳, ‘인천 펜타포트 락 페스티벌’ 첫 언급\r\n\r\n비공개원고 1곳\r\n## AI 6곳 중 4곳, ‘인천 펜타포트 락 페스티벌’ 언급\r\n'
          await p.locator('#fileInput').setInputFiles({name:'비공개원고.md',mimeType:'text/markdown',buffer:Buffer.from(original)})
          await p.locator('#fileRows input').nth(1).uncheck()
          await fit(p,'live file')
          await shot(p,'file-selection')
          const event=p.waitForEvent('download')
          await p.locator('#saveFile').click()
          const download=await event
          assert.equal(download.suggestedFilename(),'비공개원고-교정본-'+week+'.md')
          assert.deepEqual(fs.readFileSync(await download.path()),Buffer.from(original.replace('중 1곳','중 3곳')))
          await p.locator('#manuscript .close').click()
          await p.goto(base+'/coupang-play.html')
          await p.locator('#openFile').waitFor()
          await pin()
          await p.locator('#seeFinding').waitFor()
          assert.match(await p.locator('#newsFinding').innerText(),/쿠팡플레이/)
          await p.locator('#workbench').evaluate(el=>el.scrollIntoView({block:'start'}))
          await shot(p,'weekly-desk')
          await p.locator('#nextFinding').click()
          await p.locator('#seeFinding').click()
          await p.locator('#weekBody').waitFor()
          assert.match(await p.locator('#weekScope').innerText(),/YouTube/)
          assert.match(await p.locator('#weekSummary').innerText(),/Naver AI Tab.*Gemini/)
          await p.locator('#weekly .close').click()
          assert.equal(await p.locator('#target').inputValue(),records[2].id)
          await p.locator('#openFile').click()
          await p.locator('#tryFile').click()
          await p.locator('#fileRows .changed').waitFor()
          assert.match(await p.locator('#fileRows .changed').innerText(),/Google AI Overviews.*Naver AI Briefing/)
          await shot(p,'live-change')
          await p.locator('#manuscript .close').click()
          await p.locator('#compareWeeks').click()
          await p.locator('#weekBody').waitFor()
          assert.match(await p.locator('#weekSummary').innerText(),/근거가 바뀌었습니다/)
          await p.locator('#weekly .close').click()
          await p.locator('#openDesk').click()
          assert.equal(await p.locator('#deskSource').getAttribute('href'),records[2].link)
          await p.locator('#desk .close').click()
          await p.locator('#example').click()
          await p.locator('#mode[data-demo=true]').waitFor()
          await p.locator('#openFile').click()
          assert.equal(await p.locator('#fileBasis a').count(),0)
          await p.locator('#manuscript .close').click()
          await p.locator('#write').click()
          assert.equal(await p.locator('#editorSource').getAttribute('href'),null)
          await p.locator('#editor .close').click()
          console.log('Live file select, byte preservation, evidence replacement, comparison, worksheet source OK')
        }
      }
      await p.close()
    }
    const offline=await open(390,844)
    await offline.route('**/api/weeks',r=>r.abort())
    await offline.goto(base+'/pentaport.html')
    await offline.locator('#retry').waitFor()
    await offline.locator('#tryStory').click()
    await offline.locator('#saveFile').click()
    await offline.close()
    const partial=await open(390,844)
    await partial.route('**/api/edition?**',async route=>{
      const url=new URL(route.request().url())
      if (url.searchParams.get('week')==='2026-12-13') return route.abort()
      await route.continue()
    })
    await partial.goto(base+'/pentaport.html')
    await partial.locator('#openFile').waitFor()
    if (await partial.locator('#week').inputValue()==='2026-12-20') {
      await partial.getByText(/근거 비교만 중단/).waitFor()
      assert.ok(await partial.locator('#board').isVisible())
    }
    await partial.close()
    // A slow, dismissed manual comparison must not replace a subsequently
    // opened, different automatic discovery (including its copy and PNG).
    const race=await open(390,844)
    const calls=[]
    await race.route('**/api/edition?**',async route=>{
      if (new URL(route.request().url()).searchParams.get('week')==='2026-12-13') {
        calls.push(route)
        return
      }
      await route.continue()
    })
    await race.goto(base+'/coupang-play.html')
    await race.locator('#openFile').waitFor()
    if (await race.locator('#week').inputValue()==='2026-12-20') {
      const next=race.waitForRequest(r=>r.url().includes('week=2026-12-13') && calls.length>=1)
      await race.locator('#compareWeeks').click()
      await next
      await race.locator('#weekly .close').click()
      assert.equal(calls.length,2)
      const response=await calls[0].fetch()
      await calls[0].fulfill({response})
      await race.locator('#nextFinding').click()
      await race.locator('#seeFinding').click()
      const late=race.waitForResponse(r=>r.url().includes('week=2026-12-13'))
      await calls[1].fulfill({response})
      await (await late).finished()
      await race.locator('#weekCard').click()
      await race.locator('#preview').waitFor()
      assert.match(await race.locator('#weekScope').innerText(),/YouTube/)
      assert.match(await race.locator('#preview textarea').inputValue(),/YouTube/)
      console.log('Late comparison and evidence card OK')
    }
    await race.close()
    assert.deepEqual(errors,[])
    assert.deepEqual(badRequests,[])
    console.log('Static HTML, API down, GET-only network, script errors OK')
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
