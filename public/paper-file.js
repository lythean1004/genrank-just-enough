'use strict'
function initPaperFile({state,$,textElement,copyOrSelect,fetchEdition,cite}) {
  const dialog=$('manuscript'), input=$('fileInput'), status=$('fileStatus')
  const story=$('story').dataset
  const source=$('storySource')
  const labels={accept:'수량 일치',changed:'근거 교체',reject:'직접 수정',hold:'판단 보류'}
  let generation=0
  const storyText=()=>{
    const title=$('fixedTitle').cloneNode(true)
    title.querySelector('del')?.remove()
    const evidence=[...$('witnessRows').children].map(el=>[...el.children].map(e=>e.textContent).join('  '))
    return [title.textContent.replace(/\s+/g,' '),story.prev+' → '+story.week,
      document.querySelector('.origin p').textContent,$('finding').innerText,...evidence,source.href].join('\n')
  }
  $('copyStory').onclick=async()=>{
    if (await copyOrSelect(storyText())) {
      $('copyStory').querySelector('span').textContent='복사 완료'
      setTimeout(()=>$('copyStory').querySelector('span').textContent='이 기록 복사',2400)
    }
  }
  function clear() {
    generation++
    $('fileRows').replaceChildren()
    $('fileOutput').hidden=true
    $('saveFile').onclick=$('copyMemo').onclick=null
    input.value=''
    status.textContent=''
    $('copyMemo').textContent='교정 내역 복사'
  }
  dialog.onclose=clear
  function open(archive) {
    clear()
    const data=state.data
    const link=archive?source.href:state.report.link
    const basis=archive?'실측 예제 · '+story.prev+' → '+story.week+' · '+document.querySelector('.origin p').textContent:
      state.report.date+' · '+data.question
    $('fileBasis').replaceChildren(basis)
    if (link) {
      const a=textElement('a','GenRank.com 원본 질문 ↗')
      a.href=link
      a.target='_blank'
      a.rel='noopener'
      $('fileBasis').append(' ',a)
    }
    $('fileTitle').textContent=archive?'지난 호 원고 고쳐보기':'원고에서 제목만 교정'
    $('chooseFile').parentNode.hidden=archive
    $('tryFile').hidden=archive || !state.previousWeek
    dialog.querySelector('.fileIntro').textContent=archive?
      '지난 측정값으로 쓴 예제입니다. 표시한 수량만 바꿔 새 원고를 받으세요. 직접 고칠 줄과 본문은 그대로 남습니다.':
      '마크다운에서 #으로 시작하는 관련 제목을 32개까지 확인합니다. 원고는 이 탭에서만 읽고 선택한 수량만 새 파일에 반영합니다. UTF-8, 256KB 이하.'
    dialog.showModal()
    dialog.scrollTop=0
  }
  function display(sheet,filename,week,context) {
    if (sheet.error) {status.textContent=sheet.error;return}
    const selected=new Set()
    const manual=sheet.rows.filter(r=>!r.focus && r.status!=='accept').length
    const summary=context+' · 제목 '+sheet.rows.length+'개'+(manual?' · 직접 확인 '+manual+'개':'')
    status.textContent=summary
    const save=$('saveFile')
    function update() {
      save.disabled=!selected.size
      save.querySelector('span').textContent=selected.size?selected.size+'개 반영해 교정본 받기':'바꿀 수량을 선택하세요'
      $('copyMemo').textContent='교정 내역 복사'
    }
    for (const r of sheet.rows) {
      const item=textElement('li','',r.focus?'editable':r.status)
      const heading=textElement('div')
      const label=textElement('b',r.line+'행 · '+(r.focus?'수량 교정':labels[r.status]))
      const title=textElement('p',r.title)
      if (r.focus) {
        title.replaceChildren(r.title.slice(0,r.offset),textElement('del',r.raw),' ',textElement('ins',r.focus),r.title.slice(r.offset+r.raw.length))
        const toggle=textElement('label','반영')
        const box=document.createElement('input')
        box.type='checkbox'
        box.checked=true
        selected.add(r.line)
        box.setAttribute('aria-label',r.line+'행 '+r.focus+' 반영')
        box.onchange=()=>{
          if (box.checked) selected.add(r.line)
          else selected.delete(r.line)
          item.classList.toggle('ignored',!box.checked)
          update()
        }
        toggle.prepend(box)
        heading.append(toggle)
      }
      const href=$('fileBasis').querySelector('a')?.href
      if (href) label.append(' ',cite(href,'원문'))
      heading.prepend(label)
      item.append(heading,title,textElement('small',r.reason))
      $('fileRows').append(item)
    }
    update()
    $('fileOutput').hidden=false
    save.hidden=!sheet.rows.some(r=>r.focus)
    $('copyMemo').onclick=async()=>{
      const link=$('fileBasis').querySelector('a')?.href
      if (await copyOrSelect([$('fileBasis').firstChild.textContent,summary,Manuscript.memo(sheet.rows,selected),link].filter(Boolean).join('\n\n')))
        $('copyMemo').textContent='복사 완료'
    }
    save.onclick=()=>{
      if (!selected.size) return
      const blob=new Blob([sheet.apply(selected)],{type:'text/markdown;charset=utf-8'})
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download=filename+'-교정본-'+week+'.md'
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    }
  }
  $('tryStory').onclick=()=>{
    open(true)
    const {source,rows}=JSON.parse($('sampleProof').textContent)
    display({rows,apply:lines=>Manuscript.apply(source,rows,lines)},'지난호-연습',story.week,'실측 교정 예제')
  }
  $('openFile').onclick=()=>open(false)
  $('chooseFile').onclick=()=>input.click()
  input.onchange=()=>{if (input.files.length) run(input.files[0])}
  $('tryFile').onclick=()=>run()
  async function run(file) {
    clear()
    const seq=generation
    const {data,previousWeek,selection}=state
    let before,source
    try {
      if (file) {
        if (!/\.(md|markdown)$/i.test(file.name) || file.size>Manuscript.maxBytes)
          throw new Error('256KB 이하의 .md 또는 .markdown 원고를 선택하세요.')
        const bytes=await file.arrayBuffer()
        if (seq!==generation) return
        try {source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)}
        catch {throw new Error('UTF-8로 저장한 원고를 열어 주세요.')}
      }
      let context=file?'원고 검토':'지난 측정값으로 만든 연습 원고'
      if (previousWeek) {
        status.textContent='같은 수량을 뒷받침한 AI가 바뀌었는지 확인하고 있습니다.'
        try {
          before=state.older || await fetchEdition(data.demo,data.slug,previousWeek)
          if (seq!==generation) return
          if (before.week!==previousWeek || before.question!==data.question || WeekReview.compatibility(before,data))
            throw new Error('두 주의 조건을 비교할 수 없습니다.')
          state.older=before
          context+=' · 이전 측정 '+previousWeek
        } catch (error) {
          if (!file) throw error
          before=null
          context+=' · 이번 주만 검토 ('+error.message+')'
        }
      }
      if (seq!==generation) return
      if (!file) {
        if (!before) throw new Error('이전 측정값이 없습니다.')
        const draft=Desk.priorTitles(before,data,selection)
        if (draft.error) throw new Error(draft.error)
        source='# '+(data.demo?'가상 예시 · 실제 측정 결과 아님':'교정 연습')+'\n\n'+draft.titles.map(t=>'## '+t).join('\n\n')+
          '\n\n'+state.report.date+' · '+data.question+'\n'+state.report.link+'\n'
      }
      const stem=file?file.name.replace(/\.(md|markdown)$/i,''):'지난호-연습'
      display(Manuscript.review(data,source,before),(data.demo?'가상예시-':'')+stem,data.week,context)
    } catch (error) {if (seq===generation) status.textContent=error.message}
  }
}
