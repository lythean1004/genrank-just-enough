import {readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {metadata,site,esc} from './metadata.mjs'
import {lessons} from './lessons.mjs'
import P from '../public/pairs.js'
const read=async name=>JSON.parse(await readFile(new URL(name,import.meta.url)))
const cases=lessons(await read('pair-notes.json')),archive=await read('edition-notes.json')
async function output(file,contents){
  const path=new URL('../public/'+file,import.meta.url)
  if(process.argv.includes('--check')) assert.equal(contents===await readFile(path,'utf8'),true,'갱신 필요 · '+file)
  else await writeFile(path,contents)
}
const compact=s=>s.replace(/ \(웹소설\)$/,'')
const labels=['펜타포트','서울재즈페스티벌','쿠팡플레이','전지적 독자 시점']
function page(r,index) {
  const {a,b,other,m,s,data:d,kind,label,title,verdict,detail,insight,lesson}=r
  const href='https://www.genrank.com/ko-kr/q/'+d.slug
  const cite=(text='출처: GenRank.com',id='')=>{
    const target=text.includes('GenRank.com')?'원본 질문':'GenRank.com 원본 질문'
    return `<a ${id?'id="'+id+'" ':''}href="${href}" target="_blank" rel="noopener" class="ref" aria-label="${esc(label)} · ${esc(text)} · ${target}">${esc(text)} ↗</a>`
  }
  const stamp=`<div class="stamp"><time datetime="${d.week}">${d.week} 측정</time>${cite()}</div>`
  const record=archive.find(t=>t.slug===d.slug)
  const next=cases[(index+1)%cases.length]
  const names=[a,b].map(i=>compact(i.name))
  const clues=[m.left,m.right].map((n,i)=>`<div class="clue"><span>${esc(names[i])}</span><strong>${n}<small>곳</small></strong></div>`).join('')
  const options=target=>d.items.map(i=>`<option value="${esc(i.id)}"${i===target?' selected':''}>${esc(i.name)}</option>`).join('')
  const evidence=(left,right)=>d.models.map((name,i)=>{
    const mask=1<<i,l=!!(mask&left.mask),r=!!(mask&right.mask)
    return `<tr><th scope="row">${cite(name)}</th><td>${l?'언급':'없음'}</td><td>${r?'언급':'없음'}</td></tr>`
  }).join('')
  const fmt=(right,t)=>`<li><span>${esc(compact(right.name))}</span><strong>${t.left} + ${t.right} − ${t.both} = ${t.either}곳</strong></li>`
  const witnesses=r.c.covers.length<=3?`<details><summary>모든 답을 담는 ${r.c.covers.length}쌍 확인하기</summary>${r.c.covers.map(pair=>`<p>${pair.map(x=>esc(compact(x.name))+' '+P.count(x.mask)+'곳').join(' + ')}</p>`).join('')}${cite('GenRank.com · '+d.week)}</details>`:''
  const meta=metadata(r.page,esc(title+' · '+label+' | 딱 그만큼만'),esc(d.week+' · '+verdict+' '+detail),esc(title+' · '+verdict))
  const mentioned=x=>d.models.filter((_,i)=>x.mask & 1<<i).map(esc).join(', ')
  const proof=r.shortest?`<h3>한 작품을 제외한 뒤의 최소 조합</h3><p>${esc(insight)}</p><ul class="four">${r.shortest.map(x=>`<li>${cite(compact(x.name))}<span>${mentioned(x)}</span></li>`).join('')}</ul>`:
  `  <h3>‘${esc(names[0])}’에 하나를 더하면</h3>
  <ul>${fmt(b,m)}${fmt(other,s)}</ul>
  <p class="foot">두 언급 수의 합에서 중복 답변을 한 번 뺍니다.</p>
  <p>${esc(insight)}</p>${witnesses}`
  const hint=r.shortest?`남은 ${d.items.length}개 중 가장 많이 언급된 작품도 ${r.max}곳에서만 등장합니다.`:
    [a,b].map(x=>`<p><b>${esc(compact(x.name))}</b><br>${mentioned(x)}</p>`).join('')
  const state={d,excluded:r.excluded?.id,left:a.id,right:b.id,other:other.id,correct:r.correct}
  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  ${meta}
  <link rel="icon" href="mark.svg">
  <link rel="stylesheet" href="type.css">
  <link rel="stylesheet" href="practice.css">
  <script defer src="pairs.js"></script>
  <script defer src="practice.js"></script>
</head>
<body data-theme="${kind}">
<header><div class="wrap"><a class="brand" href="index.html"><img src="mark.svg" alt="" width="30" height="30">딱 그만큼만</a>
<nav aria-label="도구"><a href="#more">다른 문제</a><a href="${record.page}.html#workbench">원고 교정 ↗</a></nav></div></header>
<main class="wrap">
<script id="facts" type="application/json">${JSON.stringify(state).replaceAll('<','\\u003c')}</script>
<section class="lead" aria-labelledby="question">
 <div class="challenge">
  <p class="issue"><span>AI 리터러시　/　${label}</span><b>0${index+1}　/　0${cases.length}</b></p>
  <h1 id="question">${r.prompt}</h1>
  <div class="slip"><p>${kind==='lead'?'한 작품 이상 언급한 AI를 중복 없이 세어 보세요.':r.shortest?'읽은 책을 빼고 남은 후보 두 작품의 언급 수':'AI '+m.total+'곳 중 각 '+(kind==="festival"?"축제":kind==="stream"?"앱":"작품")+'을 언급한 곳'}</p><div class="book">${clues}</div>${stamp}</div>
  <div id="choices" hidden>${r.choices.map((x,i)=>`<button data-answer="${i}" aria-pressed="false"><b>${'AB'[i]}</b>${esc(x)}</button>`).join('')}</div>
  <noscript><a href="#result">답과 근거 확인하기 ↓</a></noscript>
${index?`  <details class="hint"><summary>판단에 필요한 단서 보기</summary>${hint}${stamp}</details>`:''}
  <p id="return" aria-live="polite">다음 주에도 같은 조합을 다시 확인할 수 있어요. <a href="#follow">기억할 조합 확인 ↓</a></p>
 </div>
</section>
<section id="result" tabindex="-1" aria-labelledby="finding">
 <div class="conclusion">
  <p id="feedback" role="status">판단의 근거</p>
  <h2 id="finding">${esc(verdict).replace('다른 결과. ','다른 결과.<br>')}</h2>
  <p>${esc(detail)}</p>
  <p class="principle">${esc(lesson)}</p>
  <div class="publish"><h3>근거만큼만 쓴 문장</h3><p>${esc(r.headline)}</p>${stamp}</div>
  <div class="tools"><button id="redo" hidden>다시 풀기</button><a href="${next.page}.html">다음 문제 · ${next.label} →</a></div>
 </div>
 <div class="discover">
  ${proof}
  ${stamp}
 </div>
</section>
<section id="lab" aria-labelledby="pick">
 <div class="experiment">
  <p class="issue">직접 대조　/　${esc(label)}</p>
  <h2 id="pick">${r.shortest?'제외 후 남은 두 작품 대조하기':'두 이름을 바꿔 보세요.'}</h2>
  <p>“${esc(d.question)}”</p>
  ${stamp}
  <div id="pickers" hidden>
   <label>첫 번째<select id="left">${options(a)}</select></label>
   <label>두 번째<select id="right">${options(b)}</select></label>
   <div class="tools"><button id="swap">${esc(compact(other.name))} 조합 보기</button><button id="reset">원래 조합</button></div>
  </div>
  <p class="printOnly">두 이름 중 하나 이상이 등장하는 답변은 몇 개인가요? 둘 다 등장하는 답변은요? 근거를 한 문장으로 적어 보세요.</p>
  <p id="sentence" aria-live="polite">${esc(P.sentence(d,a,b))}</p>
  <div class="tools" id="exports" hidden><button id="copy">문장과 근거 복사</button><button id="print">수업용 활동지 인쇄</button></div>
  <textarea id="fallback" aria-label="직접 복사할 문장과 근거" readonly hidden></textarea>
 </div>
 <div class="evidence">
  <h3 id="summary">하나 이상 ${m.either}곳 · 둘 다 ${m.both}곳</h3>
  <table><caption>${d.week} 측정 · ${cite('GenRank.com 답변 대조','storySource')}</caption>
   <thead><tr><th scope="col">AI 서비스</th><th scope="col" id="nameA">${esc(names[0])}</th><th scope="col" id="nameB">${esc(names[1])}</th></tr></thead>
   <tbody id="proofRows">${evidence(a,b)}</tbody>
  </table>
  <p class="foot">GenRank.com의 이름 식별자별로 한 답변에서 한 번만 셉니다. 언급만으로 작품의 품질, 추천 강도나 AI의 동의를 판단할 수 없습니다.</p>
 </div>
</section>
<section id="follow">
 <div><h2>다음 측정에도 같은 결론일까요?</h2><p>고른 두 이름을 이 브라우저에만 기억합니다. 새 측정이 나오면 같은 질문에서 다시 셉니다.</p></div>
 <div id="saved" hidden><p id="pairLabel"></p><div class="tools"><button id="save">이 조합 기억하기</button><button id="refresh" hidden>최신 주 확인</button><button id="clear" hidden>기억 지우기</button></div>
 <p role="status" id="message"></p><p id="update"></p></div>
 <noscript>조합 저장과 최신 주 조회에는 자바스크립트가 필요합니다.</noscript>
</section>
<nav id="more" aria-label="다른 판단 연습"><h2>다른 판단 연습</h2>
 ${cases.map((item,i)=>i===index?'':`<div><a href="${item.page}.html"><small>${item.label}</small>${esc(item.title)} →</a><a class="ref" href="https://www.genrank.com/ko-kr/q/${item.data.slug}" target="_blank" rel="noopener">${item.data.week} · GenRank.com ↗</a></div>`).join('')}
</nav>
<nav class="archive" aria-label="실측 원고 교정"><h2>내 원고에 적용하기</h2><div>${archive.map((item,i)=>`<a href="${item.page}.html">${labels[i]} ↗</a>`).join('')}</div></nav>
</main>
<footer class="wrap">딱 그만큼만 · ${esc(d.question)} · 측정 방식 v${esc(d.version)} ${cite()}</footer>
</body></html>
`
}
for(const [i,r] of cases.entries()) await output(r.page+'.html',page(r,i))
const urls=[...cases,...archive].map(x=>site+(x.page==='index'?'':x.page+'.html'))
await output('sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u=>'  <url><loc>'+u+'</loc></url>').join('\n')}
</urlset>
`)
await output('robots.txt','User-agent: *\nAllow: /\nSitemap: '+site+'sitemap.xml\n')
