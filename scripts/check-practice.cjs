'use strict'
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const dir=path.resolve(__dirname,'../test-results/practice-'+Date.now())
const root='http://127.0.0.1:'+Number(process.env.PORT||4311)
const data=require('./pair-notes.json')
const pages=['/',...data.map(d=>'/q-'+d.slug+'.html')]
fs.mkdirSync(dir,{recursive:true})
console.log(dir)
;(async()=>{
  const browser=await chromium.launch()
  const errors=[]
  try {
    for(const width of [390,320,360,430,768,1024,1440]){
      const height=width===320?568:width===360?640:width>=768?980:844
      const p=await browser.newPage({viewport:{width,height},isMobile:width<500,hasTouch:width<500,locale:'ko-KR',permissions:['clipboard-read','clipboard-write']})
      p.setDefaultTimeout(4000)
      p.on('pageerror',e=>errors.push(e.message))
      p.on('response',r=>{if(!r.ok() && r.status()!==304)errors.push(r.url())})
      const calls=[]
      await p.route('**/*',r=>{
        const u=new URL(r.request().url())
        if(u.origin!==root){errors.push(u.hostname);return r.abort()}
        if(u.pathname.startsWith('/api/'))calls.push(u.pathname)
        return r.continue()
      })
      const fit=async label=>{
        const overflow=await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('main,section,table,button,.clue,.challenge')]
          .filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>[x.id||x.className,x.scrollWidth,x.clientWidth]))
        assert.deepEqual(overflow,[],label+' '+width)
      }
      const shot=async name=>p.screenshot({path:dir+'/'+name+'-'+width+'.png'})
      for(const [i,addr] of pages.entries()){
        await p.goto(root+addr)
        await p.evaluate(()=>document.fonts.ready)
        await fit('start '+addr)
        const bottom=await p.locator('#choices').evaluate(el=>el.getBoundingClientRect().bottom)
        if(i===0) console.log(width,'px · choices end',Math.round(bottom))
        assert.ok(bottom<=height+1,addr+' '+width+' '+bottom)
        if(!i||width===390)await shot('prompt'+i)
        if (i) {
          await p.locator('.hint summary').click()
          assert.ok(await p.locator('.hint a').isVisible())
          await fit('hint')
        }
        await p.locator('[data-answer="1"]').click()
        await fit('answer')
        assert.ok(await p.locator('#result').isVisible())
        if(addr.includes('manga-best-web-novel')){
          assert.equal(await p.locator('.four li').count(),4)
          assert.equal(await p.locator('#left option,#right option').filter({hasText:'전지적 독자 시점'}).count(),0)
          assert.equal(await p.locator('#left option').count(),30)
          for(const model of data[0].models) assert.ok((await p.locator('.four').innerText()).includes(model))
        }
        if(!i || width===390) await shot('answer'+i)
        await p.locator('#redo').click()
        await p.locator('[data-answer="0"]').click()
        assert.match(await p.locator('#feedback').innerText(),/고른 답/)
        await p.locator('#swap').click()
        await fit('swap')
        if(!i){
          assert.match(await p.locator('#summary').innerText(),/하나 이상 5곳 · 둘 다 1곳/)
          await p.locator('#lab').evaluate(el=>el.scrollIntoView({block:'start'}))
          if(width===390 || width===1440) await shot('experiment')
          await p.locator('#reset').click()
          assert.match(await p.locator('#summary').innerText(),/하나 이상 6곳 · 둘 다 0곳/)
        }
        assert.equal(await p.locator('#proofRows a[href^="https://www.genrank.com/ko-kr/q/"]').count(),6)
        await p.locator('#left').selectOption({index:8})
        await p.locator('#right').selectOption({index:10})
        await fit('direct select')
      }
      assert.deepEqual(calls,[])
      if(width===390){
        await p.goto(root+'/')
        await p.locator('#swap').click()
        assert.match(await p.locator('#pairLabel').innerText(),/달빛조각사/)
        await p.locator('#copy').click()
        assert.match(await p.evaluate(()=>navigator.clipboard.readText()),/달빛조각사.*[\s\S]*genrank\.com/)
        await p.pdf({path:dir+'/lesson.pdf',preferCSSPageSize:true})
        await p.locator('#save').click()
        await p.locator('#refresh:enabled').waitFor()
        await p.reload()
        await p.locator('#refresh:enabled').waitFor()
        assert.match(await p.locator('#message').innerText(),/달빛조각사/)
        assert.match(await p.locator('#summary').innerText(),/둘 다 1곳/)
        await p.locator('#clear').click()
        await p.reload()
        assert.ok(await p.locator('#clear').isHidden())
        await p.route('**/api/weeks',r=>r.fulfill({json:{enabled:true,dates:['2026-12-27']}}))
        await p.route('**/api/edition?**',r=>r.fulfill({json:{...data[0],week:'2026-12-27',demo:false,methodology_version:data[0].version,
          rows:data[0].models.map((name,i)=>({model:String(i),name,entities:data[0].items.filter(x=>x.mask&1<<i)}))}}))
        await p.locator('#save').click()
        await p.locator('#refresh:enabled').waitFor()
        assert.match(await p.locator('#update').innerText(),/2026-12-27.*6곳/)
        await p.route('**/api/weeks',r=>r.abort())
        await p.locator('#refresh').click()
        await p.locator('#refresh:enabled').waitFor()
        assert.match(await p.locator('#update').innerText(),/지연|중단/)
        await p.locator('#clear').click()
        await p.unroute('**/api/weeks')
        await p.unroute('**/api/edition?**')
        await p.locator('header a[href$="#workbench"]').click()
        await p.locator('#openFile').waitFor()
        await p.evaluate(async()=>{await document.fonts.ready})
        const anchorTop=await p.locator('#workbench').evaluate(el=>el.getBoundingClientRect().top)
        assert.ok(Math.abs(anchorTop)<80,'workbench at '+anchorTop)
      }
      await p.close()
    }
    const staticPage=await browser.newPage({javaScriptEnabled:false,viewport:{width:390,height:844}})
    for(const addr of pages){
      await staticPage.goto(root+addr)
      assert.ok(await staticPage.locator('#finding').isVisible())
      assert.equal(await staticPage.locator('tbody tr').count(),6)
    }
    assert.deepEqual(errors,[])
    console.log('4 pages × 7 sizes, first actions, evidence, copy, print, persistence, refresh, offline, static HTML OK')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
