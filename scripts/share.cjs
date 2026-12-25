'use strict'
// Optional offline artwork step. Requires Playwright with Chromium for Korean text.
const {chromium}=require('playwright')
const records=require('./edition-notes.json')
const fs=require('node:fs'), path=require('node:path')
const {pathToFileURL}=require('node:url')
const root=path.join(__dirname,'../public')
;(async()=>{
  const browser=await chromium.launch({headless:true})
  try {
    const page=await browser.newPage({viewport:{width:1200,height:630},locale:'ko-KR'})
    page.setDefaultTimeout(7000)
    for(const name of ['index',...require('./pair-notes.json').map(r=>'q-'+r.slug)]){
      await page.goto(pathToFileURL(path.join(root,name+'.html')).href)
      await page.addStyleTag({content:`
        .wrap{width:1096px}header .wrap{height:100px}.brand{font-size:36px}.hint{display:none}
        header nav,.lead~*,footer,#return,noscript,#choices{display:none!important}
        .lead{padding:64px 0}.challenge{grid-template-columns:1fr 495px;gap:0 30px}
        h1{font-size:54px}body:not([data-theme=lead]) h1{font-size:40px}
        .issue{font-size:23px;align-self:end}.issue b{margin-right:32px}
        .slip>p,.stamp,.stamp a{font-size:20px}.clue span{font-size:21px}
        .slip .stamp{margin-top:18px}.clue{min-height:296px}
        header .wrap:after{content:'AI 답변을 읽는 연습';font-size:22px;font-weight:700;color:var(--leaf)}
        .challenge:after{content:'GenRank.com  /  실측 기록';font:700 24px var(--body);color:var(--poppy)}
      `})
      await page.evaluate(async()=>{await document.fonts.ready})
      await page.screenshot({path:path.join(root,'share-'+name+'.png')})
    }
    if(process.argv.includes('--practice-only'))return
    for (const r of records) {
      const html=fs.readFileSync(path.join(root,r.page+'.html'),'utf8')
      const symbol=html.match(/<symbol id="illustration"[\s\S]*?<\/symbol>/)[0]
      const pick=selector=>html.match(new RegExp(selector+'>([^]*?)</'))[1]
      const claim=pick('id="finding"')
      const corrected=html.match(/id="fixedTitle">([^]*?)<\/span>/)[1]
      await page.setContent(`<!doctype html><html lang="ko"><meta charset="utf-8"><style>
       *{box-sizing:border-box;margin:0}body{background:#fffaf0;color:#142438;font:700 28px 'Apple SD Gothic Neo','Malgun Gothic',sans-serif;letter-spacing:-.04em}
       header,footer{display:flex;justify-content:space-between;align-items:center}
       header{margin:40px 58px 0;border-bottom:2px solid;padding-bottom:20px}
       header b{font-size:38px;letter-spacing:-.08em}header b:before{content:"❝";color:#bf3926;margin-right:12px}
       header span{color:#a63227;border:2px solid;padding:4px 15px;transform:rotate(-3deg)}
       main{margin:34px 58px}
       p{font-size:34px;color:#006a58}
       h1{font-family:AppleMyungjo,Batang,serif;font-size:${r.missing?59:67}px;line-height:1.32;letter-spacing:-.074em;margin:10px 0 26px}
       h2{font-size:33px;letter-spacing:-.045em}
       del{color:#bb3627}ins{color:#006a58;background:#d0efe3}
       svg{position:absolute;right:45px;top:172px;width:245px;transform:rotate(6deg)}
       footer{position:absolute;inset:auto 0 0;background:#182e45;color:white;padding:30px 58px;font-size:26px}
       footer span{color:#a8f0dd}</style>
       <header><b>딱 그만큼만</b><span>실측 교정 기록</span></header>
       <main><p>${pick('class="storyName"')}</p><h1>${claim}</h1><h2>${corrected}</h2></main>
       <svg viewBox="0 0 120 82" fill="none" stroke-width="2">${symbol}<use href="#illustration"/></svg>
       <footer><span>GenRank.com · ${r.label}</span>측정 주 ${r.dates.join(' → ')}</footer></html>`)
      await page.screenshot({path:path.join(root,'share-'+r.page+'.png')})
    }
  } finally {await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
