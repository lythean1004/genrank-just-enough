'use strict'
// Keep drafts in this tab only. A change of week, question or data source resets the sheet.
function initWorksheet({state,$,textElement,enterHeadline,currentDraft,copyOrSelect,fetchEdition,showCard,cite}) {
  const dialog=$('desk'), input=$('deskInput'), form=$('deskForm'), result=$('deskResults')
  let sheet=null, original=null, generation=0
  const labels={accept:'수량 일치',reject:'수정 필요',hold:'확인 보류'}
  function badge() {
    const n=sheet?.rows.length || Desk.readSheet(state.data,input.value)?.titles?.length || Desk.lines(input.value).length
    $('deskLabel').textContent=n ? (sheet?'검토한 제목 ':'작성 중 ')+n+'개' : '한 번에 최대 8개'
    $('deskAction').textContent=n ? (sheet?'교정표 다시 보기':'목록 이어쓰기') : '여러 제목 검토'
  }
  function clear() {
    generation++
    original=sheet=null
    input.value=''
    $('openDesk').hidden=true
    $('deskRows').replaceChildren()
    $('deskError').hidden=true
    result.hidden=true
    form.hidden=false
    badge()
  }
  function count() {
    const imported=Desk.readSheet(state.data,input.value)
    const n=imported?.titles?.length || Desk.lines(input.value).length
    $('lineCount').textContent=imported ? (imported.error?'교정표 확인 필요':'교정표 · '+n+'개') : n+' / '+Desk.limit
    $('lineCount').classList.toggle('over',n>Desk.limit)
    $('deskError').hidden=true
    $('useEarlier').hidden=!!n || !state.previousWeek
    $('useEarlier').textContent='이전 측정값으로 연습'
    $('useCurrent').disabled=!!imported || n>=Desk.limit || !state.report
    badge()
  }
  function fail(message) {
    $('deskError').textContent=message
    $('deskError').hidden=false
  }
  function edit(row) {
    const previous=sheet
    if (previous) input.value=previous.rows.map(r=>r.text).join('\n')
    original=sheet=null
    form.hidden=false
    result.hidden=true
    count()
    dialog.scrollTop=0
    input.focus()
    if (row) {
      const start=previous.rows.slice(0,row.number-1).reduce((n,r)=>n+r.text.length+1,0)
      input.setSelectionRange(start,start+row.text.length)
      if (row.error) fail(row.error)
    }
  }
  function rowItem(row) {
    const el=textElement('li')
    el.dataset.status=row.status
    const top=textElement('div','','rowTop')
    const title=textElement('p',row.text,'rowTitle')
    top.append(textElement('span',String(row.number).padStart(2,'0'),'lineNumber'),
      textElement('b',row.error?'입력 확인':labels[row.status],'rowStatus'))
    const action=textElement('button',row.error?'고치기':'근거 보기')
    action.setAttribute('aria-label',row.number+'번 '+action.textContent)
    action.onclick=()=>{
      if (row.error) return edit(row)
      dialog.close()
      enterHeadline(row.parsed,row.edit?'wording':'title')
      $('write').focus({preventScroll:true})
      $('board').scrollIntoView({block:'start'})
    }
    if (row.report) {
      const {parsed:p,stats:t,report:r}=row
      const name=row.metric+' '+(t.valid?t.yes+'/'+t.valid:'판독 불가')
      top.append(textElement('span',name,'rowMetric'))
      if (r.link) top.append(cite(r.link,'원문'))
      title.replaceChildren(row.text.slice(0,p.offset),textElement('mark',p.raw),row.text.slice(p.offset+p.raw.length))
      if (row.status==='reject') {
        const corrected=textElement('p','','rowCorrection')
        corrected.append(textElement('b',row.edit?'수량만 교정':'교정안'),' ',r.sentence)
        el.append(corrected)
      }
      if (row.status==='hold' || t.unknown || p.readableOnly) el.append(textElement('p',r.scopeNote || r.proof.message,'rowMessage'))
      if (r.caution) el.append(textElement('p',r.caution,'rowMessage'))
    } else el.append(textElement('p',row.error,'rowMessage'))
    top.append(action)
    el.prepend(top,title)
    return el
  }
  function render(next) {
    sheet=next
    form.hidden=true
    result.hidden=false
    badge()
    $('deskOrigin').textContent=sheet.origin
    $('deskOrigin').hidden=!sheet.origin
    $('deskSummary').textContent='교정표 · '+sheet.rows.length+'개'
    $('deskRows').replaceChildren(...sheet.rows.map(rowItem))
    const filters=$('deskFilters')
    const options={all:'전체',...labels}
    filters.replaceChildren(...Object.entries(options).map(([id,label])=>{
      const n=id==='all'?sheet.rows.length:sheet.counts[id]
      const button=textElement('button',label+' '+n)
      button.disabled=!n
      button.setAttribute('aria-pressed',String(id==='all'))
      button.onclick=()=>{
        for (const b of filters.children) b.setAttribute('aria-pressed',String(b===button))
        for (const el of $('deskRows').children) el.hidden=id!=='all' && el.dataset.status!==id
      }
      return button
    }))
    const rechecked=sheet!==original
    $('deskCorrect').textContent=rechecked?'처음 결과 보기':'교정안으로 재검토'
    $('deskCorrect').disabled=!rechecked && !sheet.counts.reject
    $('sheetCard').disabled=$('copyDesk').disabled=!sheet.text
    $('deskCopyNotice').textContent=sheet.text ? '저장·복사에는 전체 결과가 담깁니다. 보류한 줄은 사유만 담습니다.' : '입력할 제목을 확인해 주세요.'
    dialog.scrollTop=0
    $('deskSummary').focus({preventScroll:true})
  }
  function run(origin) {
    const next=Desk.review(state.data,input.value,origin)
    if (next.error) return fail(next.error)
    original=next
    input.value=next.rows.map(r=>r.text).join('\n')
    render(next)
  }
  $('openDesk').onclick=()=>{
    $('deskContext').textContent=state.report.date+' · '+state.data.question
    $('deskSource').hidden=!state.report.link
    if (state.report.link) $('deskSource').href=state.report.link
    else $('deskSource').removeAttribute('href')
    if (!sheet) count()
    dialog.showModal()
    if (!sheet) input.focus()
    else $('deskSummary').focus({preventScroll:true})
  }
  dialog.onclose=()=>{generation++}
  input.oninput=count
  $('deskEdit').onclick=()=>edit()
  $('useCurrent').onclick=()=>{
    input.value=[input.value.trim(),currentDraft()].filter(Boolean).join('\n')
    count()
    input.focus()
  }
  $('useEarlier').onclick=async()=>{
    const seq=++generation
    const {data,previousWeek,selection}=state
    const button=$('useEarlier')
    button.textContent='이전 측정 확인 중…'
    button.disabled=true
    try {
      const before=state.older || await fetchEdition(data.demo,data.slug,previousWeek)
      if (seq!==generation || !dialog.open || input.value.trim() || sheet) return
      if (before.week!==previousWeek) return fail('측정 주가 달라 검토를 중단했습니다.')
      state.older=before
      const prior=Desk.priorTitles(before,data,selection)
      if (prior.error) return fail(prior.error)
      input.value=prior.titles.join('\n')
      run(prior.origin)
    } catch(error) {
      if (seq===generation && !input.value.trim()) fail(error.message)
    } finally {
      button.disabled=false
      button.textContent='이전 측정값으로 연습'
    }
  }
  form.onsubmit=event=>{event.preventDefault();run('')}
  $('deskCorrect').onclick=()=>{
    if (sheet!==original) return render(original)
    const next=Desk.recheck(state.data,sheet)
    if (next.error) $('deskCopyNotice').textContent=next.error
    else render(next)
  }
  $('copyDesk').onclick=async()=>{
    const active=sheet
    if (await copyOrSelect(active.text) && active===sheet) $('deskCopyNotice').textContent='교정표 전체와 근거를 복사했습니다.'
  }
  $('sheetCard').onclick=()=>{
    const active=sheet,seq=generation
    showCard(Desk.card(active),$('sheetCard'),()=>active===sheet && dialog.open && generation===seq)
  }
  return {clear}
}
