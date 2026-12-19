'use strict'
const $ = id => document.getElementById(id)
const state = { mode: 'first', live: null, data: null, catalog: null, report: null, selection: null, seq: 0 }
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
function showChanges(messages) {
  $('changeNote').textContent = messages.join(' ')
  $('changeNote').hidden = !messages.length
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
    item.append(line,info)
    return item
  }))
  $('note').dataset.state = report.claim.status
  $('note').replaceChildren(textElement('b', proof.title), textElement('p', proof.message))
}

function refresh(choice = $('claim').value || 'all', messages = [], entered = null) {
  const { data, mode, catalog } = state
  if (!data) return
  const id = $('target').value, domain = $('domain').value
  const target = catalog.items.find(e => e.id === id)?.label || '이름 없음'
  const within = $('within').checked
  const review = Proof.evaluate(data, id, domain, mode, within)
  const { result: t, rows, joint } = review
  const report = Proof.compose(data, target, domain, mode, review, choice)
  const {claim} = report
  state.entered = entered
  const unit = joint ? '개' : '곳'
  if (choice !== claim.key && t.total) messages.push('선택한 숫자가 대상 수보다 커서 ‘모두’로 바꿨습니다.')
  showChanges(messages)
  state.selection = { id, domain, mode, within, choice: claim.key, slug: data.slug, demo: data.demo }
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
  $('manualStatus').querySelector('span').textContent = entered ? '직접 입력한 제목입니다. 아래 기준을 바꿔 비교해 보세요.' : '다른 조건으로 비교 중입니다.'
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
  $('verdict').textContent = claim.verdict
  $('verdict').dataset.state = claim.status
  $('limit').textContent = [claim.rule, t.unknown && t.valid ? '가능한 수 ' + claim.range : ''].filter(Boolean).join(' · ')
  const match = report.sentence.match(/\d+(?:개|곳) 모두|중 (\d+(?:개|곳))/)
  if (match) {
    const focus = match[1] || match[0]
    const pos = match.index + match[0].length - focus.length
    $('sentence').replaceChildren(report.sentence.slice(0,pos), textElement('em',focus),report.sentence.slice(pos+focus.length))
  } else $('sentence').textContent = report.sentence
  $('detail').textContent = report.detail
  $('copyText').disabled = $('card').disabled = !t.valid
  $('original').textContent = '“' + data.question + '”'
  $('stamp').textContent = report.date
  renderEvidence(review, report, domain, within, id)
  $('dataNote').textContent = data.demo ? '가상 예시로 연습 중입니다. 실제 서비스의 측정값과 무관합니다.' : '측정 주 ' + data.week + ' · 한국어 전국 질문 · 한 주 단위 자체 집계'
  $('source').hidden = !report.link
  if (report.link) $('source').href = report.link
  else $('source').removeAttribute('href')
  $('contestLink').hidden = !data.demo
  $('case').hidden = data.demo || !state.live.dates.includes('2026-12-13') ||
    (data.week === '2026-12-13' && data.slug === 'entertainment-best-general-4')
}
function lock(message, error = false) {
  state.data = state.report = null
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
  $('case').hidden = true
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
  $('mode').textContent = demo ? '가상 예시' : '실측 데이터'
  $('mode').dataset.demo = String(demo)
  $('example').querySelector('span').textContent = demo ? state.live || state.disconnected ? '실측 열기' : '예시 초기화' : '가상 예시 열기'
  return loadEdition()
}
async function loadEdition() {
  const seq = ++state.seq
  const slug = $('question').value, week = $('week').value
  lock('측정 결과를 불러오는 중입니다.')
  try {
    const data = state.demo ? mockEditions.edition(slug, week) :
      await get('/api/edition?' + new URLSearchParams({ slug, week }))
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
$('example').onclick = () => state.demo && state.disconnected ? init() : changeSource(!state.demo || !state.live)
$('case').onclick = () => {
  state.selection = null
  $('week').value = '2026-12-13'
  $('question').value = 'entertainment-best-general-4'
  loadEdition()
}
$('retry').onclick = () => state.live ? loadEdition() : init()
$('question').onchange = $('week').onchange = loadEdition
$('target').onchange = $('domain').onchange = $('within').onchange = $('claim').onchange = () => refresh()
metricButtons.forEach(b => b.onclick = () => {
  if (state.mode === b.dataset.m) return
  state.mode = b.dataset.m
  refresh()
})
$('about').onclick = () => $('guide').showModal()
function clearInputError() {
  $('editError').hidden = true
  $('inputTitle').removeAttribute('aria-invalid')
}
$('inputTitle').oninput = clearInputError
$('write').onclick = () => {
  const {catalog, data, entered, report} = state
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
  clearInputError()
  const quantity = report.claim.key === 'all' ? '모두' : '중 ' + report.claim.label.replace(/개$/,'곳')
  input.value = entered?.text || start + quantity + ' ' + report.object + ' ' + report.verb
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
  state.originalInput = {...result, id:result.id || $('target').value, domain:result.domain || $('domain').value}
  restoreTitle()
  $('editor').close()
}
function restoreTitle() {
  const result = state.originalInput
  if (!result) return
  $('target').value = result.id
  $('domain').value = result.domain
  $('within').checked = false
  state.mode = result.mode
  refresh(result.choice, [], result)
}
$('restore').onclick = restoreTitle
document.querySelectorAll('.close').forEach(b => b.onclick = () => b.closest('dialog').close())

let feedback
$('copyText').onclick = async () => {
  const { text } = state.report
  try {
    await navigator.clipboard.writeText(text)
    $('toast').textContent = '교정문과 근거를 복사했습니다.'
    $('toast').hidden = false
    clearTimeout(feedback)
    feedback = setTimeout(() => $('toast').hidden = true, 2300)
  } catch {
    const area = $('manual').querySelector('textarea')
    area.value = text
    $('manual').showModal()
    area.select()
  }
}
let previewUrl
$('preview').onclose = () => {
  if (previewUrl) URL.revokeObjectURL(previewUrl)
  previewUrl = null
  $('preview').querySelector('img').removeAttribute('src')
  $('preview').querySelector('a').removeAttribute('href')
}
$('card').onclick = async () => {
  const dialog = $('preview'), img = dialog.querySelector('img'), download = dialog.querySelector('a')
  const report = state.report
  const area = dialog.querySelector('textarea')
  area.value = report.text
  area.onfocus = () => area.select()
  let blob
  $('card').disabled = true
  try {
    blob = await ProofCard.render(report)
  } catch {
    // Text remains available when the device cannot allocate the canvas.
  }
  if (state.report !== report) return
  $('card').disabled = false
  img.hidden = download.hidden = $('saveTip').hidden = !blob
  $('imageError').hidden = Boolean(blob)
  dialog.querySelector('details').open = !blob
  if (blob) {
    previewUrl = URL.createObjectURL(blob)
    img.src = download.href = previewUrl
    img.alt = report.text
    download.download = (state.data.demo ? '예시-' : '') + '교정문-' + state.data.week + '-' + report.verb + '.png'
  }
  dialog.showModal()
  dialog.scrollTop = 0
}
init()
