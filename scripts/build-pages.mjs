import {readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const site='https://genrank-just-enough.vercel.app/'
const records=JSON.parse(await readFile(new URL('edition-notes.json',import.meta.url)))
const root=new URL('../public/',import.meta.url)
const template=await readFile(new URL('index.html',root),'utf8')
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const titleOf={index:'펜타포트', 'seoul-jazz':'서울재즈페스티벌','coupang-play':'쿠팡플레이','omniscient-reader':'전지적 독자 시점'}
const short=d=>d.slice(5).replace('-','.')
const date=d=>d.replaceAll('-','.')
function finding(r) {
  const [a,b]=r.any,[x,y]=r.first
  const movers=r.evidence.filter(row=>row.changed)
  if (r.missing) {
    assert.ok(x>y+r.missing)
    return ['첫 언급 '+x+'곳은 틀렸지만,',y+'곳으로 단정할 수도 없습니다.',
      '첫 순서를 확인할 수 없는 AI가 '+r.missing+'곳입니다. 전체 기준으로는 '+y+'~'+(y+r.missing)+'곳이 가능해, 판독 범위를 밝혀야 합니다.']
  }
  if (r.mode==='any') {
    assert.ok(a===b && movers.length===2)
    return ['두 주 모두 '+b+'곳이 언급했지만,','같은 '+b+'곳은 아닙니다.',
      '제목에 쓴 숫자는 맞습니다. 지난 호에 인용한 AI 이름까지 그대로 옮기면 한 곳이 틀립니다.']
  }
  assert.ok(x>y && b>=a)
  return [a===b?'언급은 '+b+'곳 그대로,':'언급은 '+a+'곳에서 '+b+'곳으로 늘고,',
    '첫 언급은 '+x+'곳에서 '+y+'곳으로.',
    a===b?'지난 호의 두 제목 중 ‘언급’은 그대로 쓰고, ‘첫 언급’에 쓴 숫자만 고칩니다.':
    '언급한 AI가 늘었지만 이번 주에 가장 먼저 꼽은 곳은 없습니다. 두 제목의 숫자는 반대로 움직였습니다.']
}
function page(r) {
  const [old,now]=r.dates
  const [a,b,why]=finding(r).map(esc)
  const title=esc(titleOf[r.page]+' · '+r.label+' AI 인용 제목 교정 | 딱 그만큼만')
  const description=esc(r.name)+' · '+old+' → '+now+'. '+a+' '+b+' '+why
  const url=site+(r.page==='index'?'':r.page+'.html')
  const image=site+'share-'+r.page+'.png'
  const alt=esc(r.name)+' · '+a+' '+b
  const head=`<title>${title}</title>
  <meta name="description" content="${description}">
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="article">
  <meta property="og:locale" content="ko_KR">
  <meta property="og:title" content="${title}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${image}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${alt}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:image" content="${image}">`
  const row=({name,from,to})=>`<li><strong>${esc(name)}</strong><span>${esc(from)} <i>→</i> ${esc(to)}</span></li>`
  const changed=r.evidence.filter(e=>e.unknown||e.changed).sort((a,b)=>Number(b.unknown)-Number(a.unknown))
  const others=r.evidence.filter(e=>!e.unknown&&!e.changed)
  const tabs=records.map(item=>`<a href="${item.page}.html"${item.page===r.page?' aria-current="page"':''}>${esc(titleOf[item.page])}</a>`).join('\n    ')
  const verdict=r.draft===r.sentence?'수량 유지 · 근거 교체':r.missing?'판독 범위 명시':'수량 교정'
  const prev=r.mode==='any'?r.any[0]:r.first[0], next=r.mode==='any'?r.any[1]:r.first[1]
  const markup=esc(r.sentence).replace('중 '+next+'곳',`중 ${prev!==next&&!r.missing?'<del>'+prev+'곳</del> ':''}<ins>${next}곳</ins>`)
  const story=`<article id="story" aria-labelledby="finding" data-slug="${esc(r.slug)}" data-id="${esc(r.id)}" data-week="${now}" data-prev="${old}" data-metric="${r.mode}" data-choice="${prev}">
   <script type="application/json" id="sampleProof">${JSON.stringify(r.sample).replaceAll('<','\\u003c')}</script>
   <div class="storyLead">
    <p class="mission">뉴스레터 발행 전, AI 언급 수를 원고에서 바로 교정하세요.</p>
    <div class="byline"><b>실측 교정 기록</b> <span>측정 주 <time datetime="${old}">${date(old)}</time> → <time datetime="${now}">${short(now)}</time></span></div>
    <p class="storyName">${esc(r.name)}</p>
    <h2 id="finding">${a}<br>${b}</h2>
    <p class="why">${why}</p>
    <p class="corrected"><b>${verdict}</b><span id="fixedTitle">${markup}</span></p>
    <div class="storyButtons" hidden>
     <button id="tryStory" aria-haspopup="dialog">지난 호 원고 고쳐보기 <svg><use href="#pen"/></svg></button>
     <button id="copyStory"><svg><use href="#copy"/></svg><span>이 기록 복사</span></button>
     <a href="#workbench">내 원고 교정 ↓</a>
    </div>
   </div>
   <div class="witness">
    <div class="evidenceTitle"><div><b>${short(old)} → ${short(now)} · AI ${r.total}곳</b><h3>${r.missing?'순서가 바뀌거나 불분명한 답변':r.mode==='any'?'언급한 AI가 바뀐 자리':'첫 언급이 바뀐 답변'}</h3></div>
     <svg aria-hidden="true" viewBox="0 0 120 82"><use href="#illustration"/></svg>
    </div>
    <ul id="witnessRows">${changed.map(row).join('')}</ul>
    <details><summary>나머지 ${others.length}곳의 언급 순서</summary><ul>${others.map(row).join('')}</ul></details>
    <div class="origin"><p>“${esc(r.question)}”</p>
    <a id="storySource" href="${esc(r.link)}" target="_blank" rel="noopener">출처: GenRank.com 원본 질문 ↗</a>
    <small>${date(old)} v${r.versions[0]} → ${date(now)} v${r.versions[1]}</small></div>
   </div>
  </article>
  <nav class="editions" aria-label="주제별 실측 교정 기록">${tabs}</nav>`
  return template.replace(/<!-- meta:start -->[\s\S]*?<!-- meta:end -->/,()=>'<!-- meta:start -->\n  '+head+'\n  <!-- meta:end -->')
    .replace(/<!-- edition:start -->[\s\S]*?<!-- edition:end -->/,()=>'<!-- edition:start -->\n  '+story+'\n <!-- edition:end -->')
}
for (const r of records) {
  const html=page(r)
  const dest=new URL(r.page+'.html',root)
  if (process.argv.includes('--check')) assert.equal((await readFile(dest,'utf8'))===html,true,r.page+' 정적 문서 갱신 필요')
  else await writeFile(dest,html)
}
