'use strict'
const $ = id => document.getElementById(id)
const state = { mode: 'first', format:'title', live: null, data: null, catalog: null, report: null, selection: null, seq: 0 }
const metricButtons = [...document.querySelectorAll('[data-m]')]

function fill(select, items) {
  select.replaceChildren(...items.map(([k, v]) => new Option(v, k)))
}
function textElement(tag, s, className = '') {
  const el = document.createElement(tag)
  el.textContent = s
  el.className = className
  return el
}
function cite(link,label) {
  const a=textElement('a',label+' ↗','citation')
  a.href=link
  a.target='_blank'
  a.rel='noopener'
  a.setAttribute('aria-label',label+' · GenRank.com 원본 질문')
  return a
}
function showChanges(messages) {
  $('changeNote').textContent = messages.join(' ')
  $('changeNote').hidden = !messages.length
}
function updatePickers() {
  for (const field of ['question','target']) {
    $(field+'Text').textContent = $(field).selectedOptions[0]?.text || '선택 대기 중'
  }
}
function renderEvidence(review, report, domain, within, id) {
  const {rows, joint} = review
  const {proof} = report
  const active = state.mode
  const expanded = new Set([...$('evidence').querySelectorAll('details[open]')].map(el => el.dataset.model))
  const siteLabel = within ? '언급 내 인용' : '인용'
  $('site').textContent = domain ? '인용처 · ' + domain : '인용처 없음'
  $('citeHead').textContent = within ? '동시 인용' : '인용'
  $('evidence').replaceChildren(...rows.map(row => {
    const item = textElement('details', '', 'row')
    item.dataset.model = row.model
    item.open = expanded.has(row.model)
    if (row === proof.row) item.classList.add('referenced')
    const line = textElement('summary', '', 'columns')
    const service = textElement('span', row.name, 'model')
    const status = row.issue || (joint && row.skip ? row.why : row.order)
    service.append(textElement('small', status))
    line.append(service)
    const descriptions = [row.name, status]
    for (const [metric,label] of [['first','첫 언급'],['any','언급'],['cite',siteLabel]]) {
      const skip = metric === 'cite' ? !domain || (within && row.any !== true) : !id
      const value = row[metric]
      const result = skip ? 'skip' : value === null ? 'unknown' : value ? 'yes' : 'no'
      const meaning = {skip:'집계 제외',unknown:'확인 불가',yes:'일치',no:'불일치'}[result]
      const cell = textElement('span', '', 'cell ' + result + (metric === active ? ' active' : ''))
      cell.title = label + ' · ' + meaning
      const symbol = textElement('i', {skip:'·',unknown:'?',yes:'✓',no:'–'}[result])
      cell.append(symbol)
      line.append(cell)
      descriptions.push(label + ' ' + meaning)
    }
    line.append(textElement('i', '', 'chevron'))
    line.setAttribute('aria-label', descriptions.join(', '))
    const info = textElement('div', '', 'rowDetail')
    if (row.issue) info.append(textElement('p', row.issue + '로 집계할 수 없습니다.'))
    else {
      const entries = [...row.entities].sort((a,b) => (a.rank ?? Infinity) - (b.rank ?? Infinity))
      info.append(textElement('b', '답변에 나온 순서'))
      const order = textElement('p', entries.length ? '' : '이름 목록 확인 불가')
      for (const e of entries) {
        const label = (e.rank ?? '?') + '. ' + (e.name || '이름 미상')
        order.append(textElement(e.id && e.id === id ? 'mark' : 'span', label),' ')
      }
      info.append(order, textElement('b','인용 도메인'))
      const sites = textElement('p', !row.domains ? '인용 확인 불가' : row.domains.length ? '' : '인용 기록 없음')
      for (const d of new Set(row.domains)) sites.append(textElement(d && d === domain ? 'mark' : 'span', d || '도메인 미상'),' ')
      info.append(sites)
    }
    if (report.link) info.append(cite(report.link,state.data.week+' · GenRank.com'))
    item.append(line,info)
    return item
  }))
  $('note').dataset.state = report.claim.status
  const heading = textElement('div','','kicker')
  heading.append(textElement('b', proof.title))
  if (proof.row) {
    const show = textElement('button','해당 AI 보기')
    show.onclick = () => {
      const item = [...$('evidence').children].find(el=>el.dataset.model === proof.row.model)
      if (!item) return
      item.open = true
      item.querySelector('summary').focus({preventScroll:true})
      item.scrollIntoView({block:'center'})
    }
    heading.append(show)
  }
  $('note').replaceChildren(heading)
  const row=proof.row
  if (active==='first' && row?.headName && row.any && row.place && row.first===false && !report.scopeNote) {
    const path=textElement('div','','orderPath')
    const node=(rank,name)=>{
      const el=textElement('div')
      el.append(textElement('small',rank),textElement('strong',name))
      return el
    }
    path.append(node('첫 번째',row.headName),textElement('span','→'),node(row.place,state.catalog.items.find(i=>i.id===id).label))
    $('note').append(textElement('p',row.name+'의 언급 순서'),path)
  } else $('note').append(textElement('p',proof.message))
}

function refresh(choice = $('claim').value || 'all', messages = [], entered = null) {
  const { data, mode, catalog } = state
  if (!data) return
  updatePickers()
  const id = $('target').value, domain = $('domain').value
  const target = catalog.items.find(e => e.id === id)?.label || '이름 없음'
  const within = $('within').checked
  const review = Proof.evaluate(data, id, domain, mode, within)
  const { result: t, rows, joint } = review
  const readableOnly = !!entered?.readableOnly
  const edit = Desk.wording(data,catalog,entered,review)
  $('wording').hidden = !edit
  if (state.format==='wording' && !edit) state.format='title'
  for (const b of formats) b.setAttribute('aria-pressed',String(state.format===b.dataset.format))
  const report = Proof.compose(data, target, domain, mode, review, choice, state.format, readableOnly, edit)
  const {claim} = report
  state.entered = entered
  const unit = joint ? '개' : '곳'
  if (choice !== claim.key && t.total) messages.push('선택한 숫자가 대상 수보다 커서 ‘모두’로 바꿨습니다.')
  showChanges(messages)
  state.selection = { id, domain, mode, within, readableOnly, choice: claim.key, slug: data.slug, demo: data.demo }
  state.report = report
  const scope = unit + t.total
  if ($('claim').dataset.scope !== scope) {
    fill($('claim'), [['all', '모두'], ['majority', '과반'],
      ...Array.from({length: t.total + 1}, (_, i) => [String(i), i + unit])])
    $('claim').dataset.scope = scope
  }
  $('claim').value = claim.key
  $('amount').textContent = entered?.raw ?? claim.label
  $('citeLabel').textContent = within ? '언급 내 인용' : '사이트 인용'
  for (const button of metricButtons) {
    const m = button.dataset.m
    const values = rows.filter(r => m !== 'cite' || !within || r.any === true).map(r => r[m])
    const n = Proof.tally(values)
    button.disabled = m === 'cite' ? !domain : !id
    button.setAttribute('aria-pressed', String(m === mode))
    const digits = button.querySelector('span')
    digits.replaceChildren(textElement('strong', n.valid ? n.yes : '–'), ' / ' + (n.valid || '–'))
    const bar = button.querySelector('small')
    bar.replaceChildren(...values.map(value =>
      textElement('i', '', value === true ? 'hit' : value === false ? '' : 'unknown')))
  }
  $('domains').hidden = mode !== 'cite'
  $('subject').textContent = t.total ? report.subject + (claim.key === 'all' ? ' ' : ' 중 ') : '검토할 자료가 부족합니다'
  $('particle').textContent = ''
  $('object').textContent = t.total ? report.object + ' ' + report.verb : ''
  $('manualStatus').hidden = !state.originalInput
  $('manualStatus').querySelector('span').textContent = entered ? '직접 입력한 제목입니다. 아래 기준을 바꿔 비교해 보세요.' :
    state.originalInput?.readableOnly ? '조건을 바꿔 미상 답변까지 포함한 전체 기준으로 검토합니다.' : '다른 조건으로 비교 중입니다.'
  $('restore').hidden = !!entered
  $('draft').classList.toggle('entered', Boolean(entered))
  if (entered) {
    $('subject').textContent = entered.text.slice(0, entered.offset)
    const tail = entered.text.slice(entered.offset + entered.raw.length)
    const particle = tail.match(/^(?:에서|이|가|는|은|의)/)?.[0] || ''
    $('particle').textContent = particle
    $('object').textContent = tail.slice(particle.length)
  }
  $('write').querySelector('span').textContent = entered ? '제목 다시 편집' : '제목 직접 입력'
  $('marked').hidden = !t.total
  $('draft').dataset.state = claim.status
  $('verdict').textContent = (readableOnly ? '판독 범위 · ' : '') + claim.verdict
  $('verdict').dataset.state = claim.status
  const proposed = t.unknown ? '판독 ' + t.yes + '/' + t.valid : t.yes + unit
  $('revision').textContent = !t.valid ? '' : claim.status==='accept' ? '수량 확인' : claim.label + ' → ' + proposed
  $('alternative').hidden = !report.alternative
  $('alternative').querySelector('span').textContent = report.alternative
  $('copyText').querySelector('span').textContent = state.format === 'body' ? '본문과 근거 복사' : '제목과 근거 복사'
  $('limit').textContent = report.scopeNote || [claim.rule, t.unknown && t.valid ? '가능한 수 ' + claim.range : ''].filter(Boolean).join(' · ')
  const match = report.sentence.match(/\d+(?:개|곳) 모두|중 (\d+(?:개|곳))/)
  if (state.format==='wording') {
    $('sentence').replaceChildren(report.sentence.slice(0,edit.offset),textElement('em',edit.focus),report.sentence.slice(edit.offset+edit.focus.length))
  } else if (match) {
    const focus = match[1] || match[0]
    const pos = match.index + match[0].length - focus.length
    $('sentence').replaceChildren(report.sentence.slice(0,pos), textElement('em',focus),report.sentence.slice(pos+focus.length))
  } else $('sentence').textContent = report.sentence
  $('detail').textContent = report.detail
  $('copyText').disabled = $('card').disabled = !t.valid
  $('original').textContent = '“' + data.question + '”'
  $('stamp').textContent = report.date
  const previousWeek = WeekReview.previous((data.demo ? mockEditions : state.live).dates, data.week)
  state.previousWeek = previousWeek
  $('compareWeeks').disabled = !previousWeek
  const gap = Date.parse(data.week) - Date.parse(previousWeek)
  $('compareWeeks').querySelector('span').textContent = !previousWeek ? '이전 측정 없음' :
    gap === 7 * 86400000 ? '이전 주 비교' : '이전 측정 비교'
  renderEvidence(review, report, domain, within, id)
  $('dataNote').textContent = data.demo ? '가상 예시로 연습 중입니다. 실제 서비스의 측정값과 무관합니다.' : '측정 주 ' + data.week + ' · 한국어 전국 질문 · 한 주 단위 자체 집계'
  $('source').hidden = !report.link
  for (const a of document.querySelectorAll('.liveRef')) {
    a.hidden=!report.link
    a.textContent=report.link?data.week+' · GenRank.com 원본 질문 ↗':''
    if (report.link) a.href=report.link
    else a.removeAttribute('href')
  }
  if (report.link) $('source').href = report.link
  else $('source').removeAttribute('href')
  $('contestLink').hidden = !data.demo
  $('openFile').hidden=false
  $('workSource').hidden=!report.link
  if (report.link) {
    $('workSource').href=report.link
    $('workSource').textContent=data.week+' · GenRank.com 질문 ↗'
  } else $('workSource').removeAttribute('href')
  $('openDesk').hidden=false
}
function lock(message, error = false) {
  $('newsroom').hidden=true
  $('seeFinding').onclick=$('nextFinding').onclick=null
  worksheet.clear()
  $('reading').textContent=''
  $('manual').querySelector('textarea').value=''
  $('preview').querySelector('textarea').value=''
  state.data = state.report = null
  state.older = state.previousWeek = null
  $('compareWeeks').disabled = true
  state.originalInput = state.entered = null
  $('inputTitle').value = ''
  $('examples').replaceChildren()
  showChanges([])
  $('board').hidden = true
  $('notice').hidden = false
  $('notice').querySelector('span').textContent = message
  $('retry').hidden = !error
  $('target').disabled = true
  $('evidence').replaceChildren()
  $('target').replaceChildren()
  updatePickers()
  $('openFile').hidden = $('workSource').hidden = true
  for (const a of document.querySelectorAll('.liveRef')) {
    a.hidden=true
    a.removeAttribute('href')
  }
  $('dataNote').textContent = ''
  $('contestLink').hidden = false
}
async function get(path) {
  let res
  try { res = await fetch(path, {signal: AbortSignal.timeout(24000)}) }
  catch { throw new Error('서버에 연결할 수 없습니다. 연결 상태를 확인해 주세요.') }
  const data = await res.json().catch(() => {throw new Error('서버 응답을 읽을 수 없습니다. 다시 시도하세요.')})
  if (!res.ok) {
    const delay = Number(res.headers.get('Retry-After'))
    const retry = delay >= 120 ? Math.ceil(delay / 60) + '분' : delay + '초'
    throw new Error((data.error || '조회 실패') + (delay ? ' ' + retry + ' 후 다시 시도하세요.' : ''))
  }
  return data
}
function changeSource(demo) {
  state.demo = demo
  state.selection = null
  const config = demo ? mockEditions : state.live
  fill($('question'), config.questions.map(q => [q.slug, q.label]))
  fill($('week'), config.dates.map(w => [w, w.replaceAll('-','. ')]))
  const story=$('story').dataset
  if (!demo && config.questions.some(q=>q.slug===story.slug)) {
    $('question').value=story.slug
    state.selection={slug:story.slug,demo:false,id:story.id,mode:story.metric,choice:story.choice,within:false}
  }
  $('mode').textContent = demo ? '가상 예시' : '실측 데이터'
  $('mode').dataset.demo = String(demo)
  $('example').querySelector('span').textContent = demo ? state.live || state.disconnected ? '실측 보기' : '예시 초기화' : '예시 보기'
  return loadEdition()
}
function fetchEdition(demo, slug, week) {
  return demo ? mockEditions.edition(slug, week) :
    get('/api/edition?' + new URLSearchParams({ slug, week }))
}
async function loadEdition() {
  const seq = ++state.seq
  const slug = $('question').value, week = $('week').value
  lock('측정 결과를 불러오는 중입니다.')
  try {
    const data = await fetchEdition(state.demo,slug,week)
    if (seq !== state.seq) return
    const catalog = Proof.catalog(data)
    if (!catalog.items.length && !catalog.domains.length) throw new Error('이 주에는 판독할 이름과 사이트가 없습니다.')
    fill($('target'), catalog.items.map(e => [e.id, e.label]))
    fill($('domain'), catalog.domains.map(d => [d, d]))
    const prev = state.selection
    const selected = Proof.selectionFor(catalog, prev?.slug === slug && prev.demo === data.demo ? prev : null)
    $('target').disabled = $('within').disabled = !catalog.items.length
    $('target').value = selected.id
    $('domain').value = selected.domain
    $('within').checked = selected.within
    Object.assign(state, {data, catalog, mode: selected.mode})
    refresh(selected.choice, selected.notices)
    $('board').hidden = false
    $('notice').hidden = true
    if (state.previousWeek) loadReplacements(data,state.previousWeek,seq)
  } catch (error) { if (seq === state.seq) lock(error.message, true) }
}
async function init() {
  if (location.protocol === 'file:') return changeSource(true)
  const seq = ++state.seq
  lock('완료된 측정 주를 확인하고 있습니다.')
  try {
    const config = await get('/api/weeks')
    if (seq !== state.seq) return
    state.live = config.enabled ? config : null
    state.disconnected = false
    return changeSource(!state.live)
  } catch (error) {
    if (seq === state.seq) {
      state.disconnected = true
      state.demo = false
      $('mode').textContent = '조회 중단'
      $('example').querySelector('span').textContent = '예시 열기'
      lock(error.message, true)
    }
  }
}
$('example').onclick = () => {
  const result=state.demo && state.disconnected ? init() : changeSource(!state.demo || !state.live)
  $('workbench').scrollIntoView({block:'start'})
  return result
}
$('retry').onclick = () => state.live ? loadEdition() : init()
$('question').onchange = $('week').onchange = loadEdition
$('target').onchange = $('domain').onchange = $('within').onchange = $('claim').onchange = () => refresh()
function selectMetric(mode) {
  if (state.mode === mode) return
  state.mode = mode
  refresh()
}
metricButtons.forEach(b => b.onclick = () => selectMetric(b.dataset.m))
$('toMention').onclick = () => {
  selectMetric('any')
  metricButtons.find(b=>b.dataset.m === 'any').focus({preventScroll:true})
}
const formats = [...document.querySelectorAll('[data-format]')]
formats.forEach(button => button.onclick = () => {
  if (state.format === button.dataset.format) return
  state.format = button.dataset.format
  refresh(state.selection.choice, [], state.entered)
})
$('about').onclick = () => $('guide').showModal()
function clearInputError() {
  $('editError').hidden = true
  $('inputTitle').removeAttribute('aria-invalid')
  const input = $('inputTitle').value
  const reading = $('reading')
  reading.hidden = !input.trim()
  if (reading.hidden) return
  const parsed = Headline.parse(input,state.catalog,state.data.rows.length)
  reading.classList.toggle('partial',!!parsed.error)
  if (parsed.error) {
    const hint = Headline.recognize(input,state.catalog)
    reading.textContent = hint ? '입력에서 찾은 표현 · ' + hint : '아래 예시를 눌러 제목을 편집해 보세요.'
  } else {
    const name = state.catalog.items.find(i=>i.id===parsed.id)?.label
    const mode = {first:'첫 언급',any:'언급',cite:'사이트 인용'}[parsed.mode]
    reading.textContent = [name,parsed.domain,parsed.raw,mode,parsed.readableOnly?'판독 범위':''].filter(Boolean).join(' · ')
  }
}
$('inputTitle').oninput = clearInputError
function currentDraft() {
  const {report,entered}=state
  return entered?.text || (report.subject + ' ' + (report.claim.key==='all' ? '모두' : '중 ' + report.claim.label) +
    ' ' + report.object + ' ' + report.verb)
}
$('write').onclick = () => {
  const {catalog, data, report} = state
  const input = $('inputTitle')
  const target = catalog.items.find(item => item.id === $('target').value)
  const start = 'AI ' + data.rows.length + '곳 '
  const examples = []
  if (target) {
    examples.push(start + '모두 ‘' + target.label + '’ 첫 언급')
    examples.push(start + '중 ' + target.count + '곳 ‘' + target.label + '’ 언급')
  }
  if ($('domain').value) examples.push(start + '중 과반 ‘' + $('domain').value + '’ 인용')
  $('examples').replaceChildren(...examples.map(sample => {
    const b = textElement('button', sample)
    b.type = 'button'
    b.onclick = () => {input.value = sample; clearInputError(); input.focus()}
    return b
  }))
  $('editorContext').textContent = report.date + ' · ' + data.question
  $('editorSource').hidden=!report.link
  if (report.link) $('editorSource').href=report.link
  else $('editorSource').removeAttribute('href')
  input.value = currentDraft()
  clearInputError()
  $('editor').showModal()
  input.select()
}
$('editForm').onsubmit = e => {
  e.preventDefault()
  const result = Headline.parse($('inputTitle').value, state.catalog, state.data.rows.length)
  if (result.error) {
    $('editError').textContent = result.error
    $('editError').hidden = false
    $('inputTitle').setAttribute('aria-invalid','true')
    $('inputTitle').focus()
    return
  }
  enterHeadline(result)
  $('editor').close()
}
function enterHeadline(result,format='title') {
  state.format=format
  state.originalInput = {...result, savedId:result.id || $('target').value, savedDomain:result.domain || $('domain').value}
  restoreTitle()
}
function restoreTitle() {
  const result = state.originalInput
  if (!result) return
  $('target').value = result.savedId
  $('domain').value = result.savedDomain
  $('within').checked = !!result.within
  state.mode = result.mode
  refresh(result.choice, [], result)
}
$('restore').onclick = restoreTitle
document.querySelectorAll('.close').forEach(b => b.onclick = () => b.closest('dialog').close())

async function copyOrSelect(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = $('manual').querySelector('textarea')
    area.value = text
    $('manual').showModal()
    area.select()
    return false
  }
}
let feedback
$('copyText').onclick = async () => {
  const report = state.report
  if (!await copyOrSelect(report.text) || report !== state.report) return
  $('toast').textContent = '교정안과 근거를 복사했습니다.'
  $('toast').hidden = false
  clearTimeout(feedback)
  feedback = setTimeout(() => $('toast').hidden = true, 2300)
}

let comparisonId=0
function renderComparison(result) {
  const currentId=comparisonId
  const {scope,weeks,rows,summary,hint,alias,source,link,caution} = result
  $('weekScope').textContent = scope
  $('weekRows').hidden = !!result.restriction
  $('periods').classList.toggle('independent',!!result.restriction)
  $('periods').replaceChildren(...weeks.map((w,index) => {
    const item = textElement('div','','period')
    const verdict = textElement('b',w.claim.verdict)
    verdict.dataset.state = w.claim.status
    item.append(textElement('time',w.date), textElement('strong',w.count))
    if (rows.length && rows.length<=12) {
      const track=textElement('div','','weekTrack')
      track.setAttribute('aria-hidden','true')
      for (const row of rows) {
        const cell=index ? row.to : row.from
        const tile=textElement('i',cell.value===true?'✓':cell.value===false?'–':'·',
          cell.value===true?'match':cell.value===false?'':'unread')
        tile.title=row.name+' · '+cell.label
        track.append(tile)
      }
      item.append(track)
    }
    item.append(verdict, textElement('small',w.detail))
    if (link) item.append(cite(link,'GenRank.com'))
    return item
  }))
  $('weekSummary').replaceChildren()
  if (result.insight) $('weekSummary').append(textElement('strong',result.insight))
  $('weekSummary').append(textElement('span',summary))
  function rowOf(cells, header = false) {
    const row = textElement('div','','weekRow')
    row.setAttribute('role','row')
    cells.forEach((cell,i) => {
      cell.setAttribute('role',header ? 'columnheader' : i === 0 ? 'rowheader' : 'cell')
      row.append(cell)
    })
    return row
  }
  const labels = ['AI 서비스', ...weeks.map(w=>w.date.slice(5,10).replace('-','. '))]
  const header = rowOf(labels.map(l=>textElement('span',l)),true)
  $('weekRows').replaceChildren(header, ...rows.map(row => {
    const cells = [row.from,row.to].map(cell => {
      const label = cell.value === true ? '✓ ' + cell.label : cell.label
      return textElement('span',label,cell.value === true ? 'positive' : cell.value === false ? '' : 'unread')
    })
    const service = textElement('strong',link?'':row.name)
    if (link) service.append(cite(link,row.name))
    if (row.changed) service.append(textElement('small','변경'))
    return rowOf([service,...cells])
  }))
  $('weekHint').textContent = [hint,alias,caution].filter(Boolean).join(' ')
  $('weekSource').hidden = !link
  $('weekSource').textContent = source + (link ? ' ↗' : '')
  if (link) $('weekSource').href = link
  else $('weekSource').removeAttribute('href')
  const copy = $('copyWeek')
  copy.querySelector('span').textContent = '비교 결과 복사'
  copy.onclick = async () => {
    if (await copyOrSelect(result.text)) copy.querySelector('span').textContent = '복사 완료'
  }
  $('weekCard').onclick = () => showCard(result,$('weekCard'),()=>currentId===comparisonId)
  $('weekBody').hidden = false
  $('weekProgress').hidden = true
}
async function loadReplacements(data,week,seq) {
  const area=$('newsroom')
  const stamp=$('newsStamp')
  stamp.textContent=(data.demo?'가상 예시 · ':'측정 주 ')+week+' → '+data.week
  if (!data.demo) {
    const a=textElement('a','GenRank.com 질문 ↗')
    a.href=state.report.link
    a.target='_blank'
    a.rel='noopener'
    stamp.append(' ',a)
  }
  const message=s=>{
    $('newsHeadline').textContent=s
    area.querySelector('.newsEntry').hidden=true
    area.hidden=false
  }
  message('두 주의 언급 근거를 대조하고 있습니다.')
  try {
    const older=await fetchEdition(data.demo,data.slug,week)
    if (seq!==state.seq) return
    if (older.week!==week) return message('측정 주가 달라 근거 비교를 보류했습니다.')
    state.older=older
    const scan=WeekReview.replacements(older,data)
    if (!scan) return message('질문이나 측정 조건이 달라 근거 비교를 보류했습니다.')
    const {matches:notes,checked,held}=scan
    const excluded=held?' · 판독 보류 '+held+'개':''
    if (!checked) return message(held?'두 주의 공통 이름 '+held+'개 모두 판독이 불완전해 비교를 보류했습니다.':'두 주에서 동일한 이름과 식별자를 찾지 못했습니다.')
    if (!notes.length) return message('공통 이름 '+checked+'개에서 언급 수가 같고 근거가 바뀐 사례는 없었습니다.'+excluded)
    area.querySelector('.newsEntry').hidden=false
    let index=0
    function show() {
      const note=notes[index]
      $('newsHeadline').textContent='숫자는 맞고 근거가 바뀐 제목  '+(index+1)+' / '+notes.length+excluded
      $('newsFinding').replaceChildren(
        textElement('strong','‘'+note.label+'’ 언급은 두 주 모두 '+note.count+'곳'),
        textElement('p','빠진 AI · '+note.out.join(', ')+'　 새로 언급 · '+note.added.join(', ')))
      $('seeFinding').onclick=()=>{
        comparisonId++
        $('weekContext').textContent=(data.demo?'가상 예시 · ':'')+'“'+data.question+'”'
        $('retryCompare').hidden=true
        renderComparison(note.result)
        $('weekly').showModal()
        $('weekly').scrollTop=0
      }
    }
    $('nextFinding').hidden=notes.length===1
    $('nextFinding').onclick=()=>{index=(index+1)%notes.length;show()}
    show()
  } catch (error) {
    if (seq===state.seq) message('근거 비교만 중단했습니다. '+error.message+' 측정 주 옆의 비교 버튼으로 다시 확인하세요.')
  }
}
async function compareWeeks() {
  const {data,previousWeek} = state
  if (!data || !previousWeek) return
  const currentId=++comparisonId
  const dialog = $('weekly')
  $('weekSource').hidden = true
  $('weekContext').textContent = (data.demo ? '가상 예시 · ' : '') + '“' + data.question + '”'
  $('weekBody').hidden = $('retryCompare').hidden = true
  $('weekProgress').hidden = false
  $('weekProgress').textContent = previousWeek + ' 측정 결과를 불러오는 중입니다.'
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  try {
    const older = state.older || await fetchEdition(data.demo,data.slug,previousWeek)
    if (currentId!==comparisonId || state.data !== data || !dialog.open) return
    if (older.week !== previousWeek) throw new Error('요청한 주와 응답의 날짜가 다릅니다.')
    state.older = older
    const result = WeekReview.compare(older,data,state.selection)
    if (result.error) $('weekProgress').textContent = result.error
    else renderComparison(result)
  } catch (error) {
    if (currentId!==comparisonId || state.data !== data || !dialog.open) return
    $('weekProgress').textContent = error.message + ' 현재 주의 교정안은 그대로 유지됩니다.'
    $('retryCompare').hidden = false
  }
}
$('compareWeeks').onclick = $('retryCompare').onclick = compareWeeks
let previewUrl
$('preview').onclose = () => {
  if (previewUrl) URL.revokeObjectURL(previewUrl)
  previewUrl = null
  $('preview').querySelector('img').removeAttribute('src')
  $('preview').querySelector('a').removeAttribute('href')
  $('cardSource').removeAttribute('href')
}
$('card').onclick = () => showCard(state.report,$('card'))
async function showCard(report,button,isCurrent=()=>true) {
  const dialog = $('preview'), img = dialog.querySelector('img'), download = dialog.querySelector('a')
  const current = state.report
  let blob
  button.disabled = true
  try {
    blob = await ProofCard.render(report)
  } catch {
    // Text remains available when the device cannot allocate the canvas.
  }
  if (current !== state.report && !report.weeks && !report.items) return
  button.disabled = false
  if (!isCurrent() || current !== state.report || (report.weeks && !$('weekly').open)) return
  $('cardTitle').textContent = report.items ? '교정표 카드' : report.weeks ? '비교 카드' : '근거 카드'
  $('cardSource').hidden=!report.link
  if (report.link) $('cardSource').href=report.link
  const area = dialog.querySelector('textarea')
  area.value = report.text
  area.onfocus = () => area.select()
  img.hidden = download.hidden = $('saveTip').hidden = !blob
  $('imageError').hidden = Boolean(blob)
  dialog.querySelector('details').open = !blob
  if (blob) {
    previewUrl = URL.createObjectURL(blob)
    img.src = download.href = previewUrl
    img.alt = report.text
    const label = report.weeks ? '주간비교-' : state.format === 'body' ? '본문-' : '제목-'
    const filename=report.items ? '교정표-'+state.data.week : label+state.data.week+'-'+current.verb
    download.download = (state.data.demo ? '예시-' : '') + filename + '.png'
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
const worksheet=initWorksheet({state,$,textElement,enterHeadline,currentDraft,copyOrSelect,fetchEdition,showCard,cite})
initPaperFile({state,$,textElement,copyOrSelect,fetchEdition,cite})
for (const el of document.querySelectorAll('.tools,.workbench,.storyButtons')) el.hidden=false
// The workbench starts hidden. Restore a direct link after data and web
// fonts settle, unless someone already navigated or started reading.
const direct=location.hash==='#workbench'
let moved=false
const interacted=()=>{moved=true}
if(direct){
  for(const event of ['pointerdown','keydown','wheel','touchstart']) window.addEventListener(event,interacted,{passive:true})
  $('workbench').scrollIntoView({block:'start'})
}
Promise.all([init(),document.fonts?.ready]).then(()=>{
  if(!direct)return
  for(const event of ['pointerdown','keydown','wheel','touchstart'])window.removeEventListener(event,interacted)
  if(!moved && location.hash==='#workbench')$('workbench').scrollIntoView({block:'start'})
})
