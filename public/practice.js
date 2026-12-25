'use strict'
;(()=>{
  const $=id=>document.getElementById(id)
  const {d,left,right,other,correct,excluded}=JSON.parse($('facts').textContent)
  const selects=[$('left'),$('right')]
  const ids=()=>selects.map(el=>el.value)
  const source=$('storySource')
  const short=name=>name.replace(/ \(웹소설\)$/,'')
  const choices=[...$('choices').children]
  const link=text=>{
    const a=source.cloneNode(false)
    a.removeAttribute('id')
    a.setAttribute('aria-label',text+' · GenRank.com 원본 질문')
    a.textContent=text+' ↗'
    return a
  }
  $('choices').hidden=$('pickers').hidden=$('exports').hidden=$('saved').hidden=true
  function answer(button) {
    const ok=Number(button.dataset.answer)===correct
    for(const el of choices) el.setAttribute('aria-pressed',String(el===button))
    $('feedback').textContent=(ok?'맞아요. ':'다시 살펴볼까요? ')+'고른 답은 ‘'+button.lastChild.textContent+'’'
    $('result').hidden=$('redo').hidden=false
    $('result').focus({preventScroll:true})
    $('result').scrollIntoView({block:'start'})
  }
  for(const b of choices) b.onclick=()=>answer(b)
  $('redo').onclick=()=>{
    $('result').hidden=true
    for(const el of choices) el.setAttribute('aria-pressed','false')
    choices[0].focus({preventScroll:true})
    $('question').scrollIntoView({block:'start'})
  }
  $('result').hidden=true
  function render() {
    const [a,b]=Pairs.match(d,ids())
    const m=Pairs.measure(d,a,b)
    selects.forEach((select,i)=>{
      for(const opt of select.options) opt.disabled=opt.value===selects[1-i].value
    })
    $('nameA').textContent=short(a.name)
    $('nameB').textContent=short(b.name)
    $('pairLabel').textContent='현재 선택 · '+short(a.name)+' + '+short(b.name)
    $('sentence').textContent=Pairs.sentence(d,a,b)
    $('summary').textContent=`하나 이상 ${m.either}곳 · 둘 다 ${m.both}곳`
    ;[...$('proofRows').rows].forEach((row,i)=>{
      for(const [j,item] of [a,b].entries()){
        const yes=Boolean(item.mask&(1<<i))
        row.cells[j+1].textContent=yes?'언급':'없음'
        row.cells[j+1].classList.toggle('yes',yes)
      }
    })
    $('swap').textContent=short(Pairs.match(d,[other])[0].name)+' 조합 보기'
    $('swap').disabled=a.id===left && b.id===other
    $('copy').textContent='문장과 근거 복사'
    $('fallback').hidden=true
  }
  function choose(pair){
    selects.forEach((s,i)=>s.value=pair[i])
    render()
  }
  for(const select of selects) select.onchange=render
  $('swap').onclick=()=>choose([left,other])
  $('reset').onclick=()=>choose([left,right])
  $('copy').onclick=async()=>{
    const pair=Pairs.match(d,ids())
    const lines=d.models.map((n,i)=>n+' · '+(pair.filter(x=>x.mask&1<<i).map(x=>x.name).join(', ')||'두 이름 모두 없음'))
    const text=[$('sentence').textContent,d.week+' 측정 · '+d.question,...lines,source.href].join('\n')
    try {await navigator.clipboard.writeText(text);$('copy').textContent='복사 완료'}
    catch {
      $('fallback').hidden=false
      $('fallback').value=text
      $('fallback').select()
      $('copy').textContent='아래 문장 직접 복사'
    }
  }
  $('print').onclick=()=>window.print()
  render()
  $('choices').hidden=$('pickers').hidden=$('exports').hidden=$('saved').hidden=false

  // Only store opaque identifiers. Use the same baseline even on offline revisits.
  const key='just-enough:pair:v1:'+d.slug+(excluded?':except:'+excluded:'')
  let saved=null,seq=0
  const message=$('message'),update=$('update')
  function showSaved() {
    seq++
    update.textContent=''
    $('refresh').hidden=$('clear').hidden=!saved
    $('refresh').disabled=false
    if(!saved) return
    const pair=Pairs.match(d,saved)
    message.replaceChildren(d.week+' 기억한 조합 · '+Pairs.sentence(d,...pair)+' ',link('GenRank.com'))
    $('return').replaceChildren('이 브라우저에 기억한 조합이 있어요. ')
    const go=document.createElement('a')
    go.textContent='다시 확인하기 ↓'
    go.href='#follow'
    $('return').append(go)
  }
  const welcome=[...$('return').childNodes]
  $('save').onclick=()=>{
    try {
      localStorage.setItem(key,JSON.stringify(ids()))
      saved=ids()
      showSaved()
      check()
    } catch {message.textContent='이 브라우저에서 저장할 수 없습니다. 문장과 근거를 복사해 주세요.'}
  }
  $('clear').onclick=()=>{
    try {localStorage.removeItem(key)}
    catch {message.textContent='브라우저의 저장 설정을 확인해 주세요.';return}
    saved=null
    showSaved()
    message.textContent='기억한 두 이름을 지웠습니다.'
    $('return').replaceChildren(...welcome)
    $('save').focus()
  }
  async function get(path){
    const res=await fetch(path,{signal:AbortSignal.timeout(12000)})
    if(!res.ok) throw Error(res.status===429?'조회 한도에 도달했습니다. 잠시 뒤 다시 확인해 주세요.':'측정 자료를 읽지 못했습니다. 다시 시도해 주세요.')
    return res.json()
  }
  async function check() {
    const current=++seq
    $('refresh').disabled=true
    update.textContent='최근 완료 주를 확인하고 있습니다.'
    try {
      if(location.protocol==='file:') throw Error('저장된 실측 기록입니다. 최신 주 확인은 서버에서 열어 주세요.')
      const list=await get('/api/weeks')
      if(current!==seq)return
      if(!list.enabled)throw Error('서버에 키가 없어 저장된 측정 주만 볼 수 있습니다.')
      const week=list.dates?.[0]
      if(!week || week<d.week)throw Error('새로 대조할 수 있는 측정 주가 없습니다.')
      if(week===d.week){
        update.replaceChildren(week+' 측정이 최신입니다. 새 주가 나오면 이 페이지에서 다시 확인해요. ',link('GenRank.com'))
        return
      }
      const data=await get('/api/edition?'+new URLSearchParams({slug:d.slug,week}))
      if(current!==seq)return
      if(data.slug!==d.slug || data.week!==week || data.question!==d.question)throw Error('질문 또는 주가 달라 확인을 보류합니다.')
      const fresh=Pairs.project(data)
      const match=Pairs.match(fresh,saved)
      const names=Pairs.match(d,saved)
      const comparable=fresh.version && fresh.version===d.version &&
        fresh.models.length===d.models.length && fresh.models.every(n=>d.models.includes(n)) &&
        match.every((x,i)=>x.name===names[i].name)
      update.replaceChildren(week+' 측정 · '+Pairs.sentence(fresh,...match)+' ',link('GenRank.com'))
      if(!comparable) update.append(' 측정 방식, AI 구성 또는 표기가 달라 두 주의 증감 판단은 보류합니다.')
    } catch(e) {
      if(current===seq)update.textContent=e.name==='Error'?e.message:'최신 주 조회가 지연되거나 중단됐습니다. 다시 확인해 주세요.'
    } finally {if(current===seq)$('refresh').disabled=false}
  }
  $('refresh').onclick=check
  try {
    const data=JSON.parse(localStorage.getItem(key))
    if(Array.isArray(data) && data.length===2 && data[0]!==data[1]) {
      Pairs.match(d,data)
      saved=data
      choose(saved)
      showSaved()
      check()
    }
  } catch { /* Storage may be unavailable or the previous pair may have disappeared. */ }
})()
