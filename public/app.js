'use strict'
const $ = id => document.getElementById(id)
const labels = {first: '첫 언급', any: '언급', cite: '사이트 인용'}
const state = { mode: 'first', live: null, data: null, catalog: null, report: null, seq: 0 }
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
function refresh() {
  const { data, mode, catalog } = state
  if (!data) return
  const id = $('target').value, domain = $('domain').value
  const target = catalog.items.find(e => e.id === id)?.label || '이름 없음'
  const review = Proof.evaluate(data, id, domain, mode, $('within').checked)
  const { result: t, stats, joint, rows, counter } = review
  const report = Proof.compose(data, target, domain, mode, review)
  state.report = report
  for (const button of metricButtons) {
    const m = button.dataset.m
    const n = m === 'cite' && joint ? t : stats[m]
    button.disabled = m === 'cite' ? !domain : !id
    button.setAttribute('aria-pressed', String(m === mode))
    const digits = button.querySelector('span')
    digits.replaceChildren(textElement('strong', n.valid ? n.yes : '–'), ' / ' + (n.valid || '–'))
    const bar = button.querySelector('small')
    bar.replaceChildren(...Array.from({length:n.total}, (_, i) =>
      textElement('i', '', i < n.yes ? 'hit' : i >= n.valid ? 'unknown' : '')))
  }
  $('domains').hidden = mode !== 'cite'
  $('subject').textContent = t.valid ? report.subject : '검토할 자료가 부족합니다'
  $('object').textContent = t.valid ? report.object + ' ' + report.verb : ''
  $('marked').hidden = !t.valid
  $('draft').dataset.state = t.state
  $('verdict').textContent = ({all:'그대로 사용 가능', counter:'‘모두’ 수정 필요', partial:'일부만 확인', none:'판단 보류'})[t.state]
  $('verdict').dataset.state = t.state
  $('sentence').textContent = report.sentence
  $('detail').textContent = report.detail
  $('copyText').disabled = $('card').disabled = !t.valid
  $('original').textContent = '“' + data.question + '”'
  $('stamp').textContent = report.date
  $('evidence').replaceChildren(...rows.map(row => {
    const result = row.skip ? 'skip' : row.value === null ? 'unknown' : row.value ? 'yes' : 'no'
    const line = textElement('div', '', 'row ' + result)
    const icon = textElement('span', {skip:'–', unknown:'?', yes:'✓', no:'×'}[result], 'symbol')
    icon.setAttribute('aria-label', {skip:'집계 제외', unknown:'미상', yes:'일치', no:'불일치'}[result])
    line.append(icon, textElement('b', row.name), textElement('span', row.why, 'why'))
    return line
  }))
  let message = '전체 응답이 조건을 충족해 ‘모두’를 쓸 수 있습니다.'
  if (counter) {
    message = mode === 'first' ?
      counter.name + '의 답변에서 ' + (counter.headName ? '가장 먼저 나온 이름은 ‘' + counter.headName + '’입니다.' : '다른 이름이 먼저 나왔습니다.') :
      mode === 'any' ? counter.name + '의 목록에는 ‘' + target + '’ 언급이 없습니다.' :
        counter.name + '의 답변에는 ' + domain + ' 인용 기록이 없습니다.'
  } else if (t.state === 'partial') message = '판독한 답변만 일치합니다. 확인 불가 ' + t.unknown + '개가 남았습니다.'
  else if (t.state === 'none') message = '판독 가능한 자료가 없습니다. 다른 기준이나 주를 선택하세요.'
  else if (joint) message = '언급이 확인된 답변 안에서만 전부 일치했습니다.'
  $('note').replaceChildren(textElement('b', counter ? '반례 한 건' : '판정 근거'), textElement('p', message))
  $('dataNote').textContent = data.demo ? '가상 예시로 연습 중입니다. 실제 서비스의 측정값과 무관합니다.' : '측정 주 ' + data.week + ' · 한국어 전국 질문 · 한 주 단위 자체 집계'
  $('source').href = report.link || 'https://www.genrank.com/ko-kr/contest'
  $('source').textContent = data.demo ? '데이터 제공처 안내 · GenRank.com ↗' : '출처: GenRank.com ↗'
}
function lock(message, error = false) {
  state.data = state.report = null
  $('board').hidden = true
  $('notice').hidden = false
  $('notice').querySelector('span').textContent = message
  $('retry').hidden = !error
  $('target').disabled = true
  $('dataNote').textContent = ''
  $('source').href = 'https://www.genrank.com/ko-kr/contest'
}
async function get(path) {
  let res
  try { res = await fetch(path, {signal: AbortSignal.timeout(24000)}) }
  catch { throw new Error('서버에 연결할 수 없습니다. 연결 상태를 확인해 주세요.') }
  const data = await res.json()
  if (!res.ok) {
    const delay = Number(res.headers.get('Retry-After'))
    throw new Error((data.error || '조회 실패') + (delay ? ' ' + delay + '초 후 다시 시도하세요.' : ''))
  }
  return data
}
function changeSource(demo) {
  state.demo = demo
  const config = demo ? mockEditions : state.live
  fill($('question'), config.questions.map(q => [q.slug, q.label]))
  fill($('week'), config.dates.map(w => [w, w.replaceAll('-','. ')]))
  $('mode').textContent = demo ? '가상 예시' : '실측 데이터'
  $('example').textContent = demo ? state.live ? '실측 열기' : '예시 초기화' : '가상 예시 열기'
  $('case').hidden = demo || !config.dates.includes('2026-12-13')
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
    $('target').disabled = $('within').disabled = !catalog.items.length
    $('within').checked = false
    Object.assign(state, {data, catalog, mode: catalog.items.length ? 'first' : 'cite'})
    refresh()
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
    return changeSource(!state.live)
  } catch (error) { if (seq === state.seq) { $('mode').textContent = '조회 중단'; lock(error.message, true) } }
}
$('example').onclick = () => changeSource(!state.demo || !state.live)
$('case').onclick = () => {
  $('week').value = '2026-12-13'
  $('question').value = 'entertainment-best-general-4'
  loadEdition()
}
$('retry').onclick = () => state.live ? loadEdition() : init()
$('question').onchange = $('week').onchange = loadEdition
$('target').onchange = $('domain').onchange = $('within').onchange = refresh
metricButtons.forEach(b => b.onclick = () => { state.mode = b.dataset.m; refresh() })
$('about').onclick = () => $('guide').showModal()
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
// Measure each line before setting the height so long Korean names and links stay in the PNG.
function card(report, data) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  const ink = '#182630', accent = '#bf3926'
  const lines = []
  let y = 110
  function wrap(s, size, bold, color, gap) {
    if (!s) return
    const font = (bold ? 'bold ' : '') + size + 'px "Malgun Gothic", sans-serif'
    ctx.font = font
    let current = ''
    function add(chunk) {
      if (current && ctx.measureText(current + chunk).width > 1060) {
        lines.push({text:current.trimEnd(), y, font, color})
        current = ''
        y += size * 1.46
      }
      current += chunk
    }
    for (const word of s.match(/\S+\s*/g) || []) {
      if (ctx.measureText(word).width > 1060) for (const c of word) add(c)
      else add(word)
    }
    lines.push({text:current, y, font, color})
    y += size * 1.46 + gap
  }
  wrap('딱 그만큼만   /   ' + report.date, 35, true, accent, 44)
  wrap('“' + data.question + '”', 38, false, ink, 58)
  wrap(report.sentence, 62, true, ink, 48)
  wrap(report.detail, 30, false, ink, 10)
  wrap(report.caution, 28, false, ink, 8)
  wrap(report.source, 31, true, accent, 6)
  wrap(report.link, 26, false, ink, 4)
  canvas.width = 1200
  canvas.height = Math.ceil(y + 52)
  ctx.fillStyle = '#fffcf6'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = accent
  ctx.fillRect(0, 0, 1200, 14)
  for (const line of lines) {
    ctx.font = line.font
    ctx.fillStyle = line.color
    ctx.fillText(line.text, 70, line.y)
  }
  return canvas.toDataURL('image/png')
}
$('card').onclick = () => {
  const dialog = $('preview'), url = card(state.report, state.data)
  dialog.querySelector('img').src = dialog.querySelector('a').href = url
  dialog.querySelector('a').download = (state.data.demo ? '예시-' : '') + '교정문-' + state.data.week + '.png'
  dialog.showModal()
}
init()
