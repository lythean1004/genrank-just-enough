'use strict'
const Proof = (() => {
  function catalog(data) {
    const names = new Map(), domains = new Map()
    for (const row of data.rows) {
      if (row.issue) continue
      for (const e of row.entities) {
        if (e.id && e.name && !names.has(e.id)) names.set(e.id, e.name)
      }
      for (const domain of new Set((row.domains || []).map(d => d?.toLowerCase()))) {
        if (domain) domains.set(domain, (domains.get(domain) || 0) + 1)
      }
    }
    const labels = [...names.values()]
    const items = [...names].map(([id, name], i) => ({
      id, name, label: labels.indexOf(name) === labels.lastIndexOf(name) ? name : name + ' · ' + id,
      count: data.rows.filter(r => !r.issue && r.entities.some(e => e.id === id)).length, i,
    })).sort((a,b) => b.count - a.count || a.i - b.i)
    return {
      items, domains: [...domains].sort((a,b) => b[1] - a[1]).map(d => d[0]),
      population: (id,domain,mode,within) => evaluate(data,id,domain,mode,within).result,
    }
  }

  function check(row, id, domain) {
    if (row.issue) return { ...row, first: null, any: null, cite: null }
    const { entities, domains } = row
    const heads = entities.filter(e => e.rank === 1)
    const occurrence = entities.filter(e => id && e.id === id)
    const ranks = occurrence.map(e => e.rank).filter(Boolean)
    const first = id && heads.length === 1 && heads[0].id ? heads[0].id === id : null
    // One matching ID proves presence. Absence needs a complete list.
    const any = occurrence.length ? true : id && entities.length && entities.every(e => e.id) ? false : null
    const sources = domains?.map(d => d?.toLowerCase() || null)
    const cite = !domain || !sources ? null : sources.includes(domain.toLowerCase()) ? true :
      sources.includes(null) ? null : false
    const rank = ranks.length ? Math.min(...ranks) : null
    const place = rank ? (['', '첫 번째', '두 번째', '세 번째', '네 번째'][rank] || rank + '번째') : ''
    const order = place && !(rank === 1 && first === null) ? place + ' 언급' : any === true ? '언급 확인' :
      any === false ? '미언급' : '이름 확인 불가'
    return { ...row, first, any, cite, order, place, headName: heads.length === 1 ? heads[0].name : '' }
  }

  function tally(values) {
    const total = values.length
    const yes = values.filter(v => v === true).length
    const no = values.filter(v => v === false).length
    const valid = yes + no, unknown = total - valid
    const state = !valid ? 'none' : no ? 'counter' : unknown ? 'partial' : 'all'
    return { total, yes, no, valid, unknown, state }
  }
  function evaluate(data, id, domain, mode, within) {
    const metrics = ['first', 'any', 'cite']
    const rows = data.rows.map(r => check(r, id, domain))
    const stats = Object.fromEntries(metrics.map(m => [m, tally(rows.map(r => r[m]))]))
    const joint = mode === 'cite' && within
    const included = r => !joint || r.any === true
    const displayed = rows.map(r => {
      const skip = !included(r)
      const value = skip ? undefined : r[mode]
      let why = r.issue
      if (!why && skip) why = r.any === false ? '미언급 · 제외' : '언급 미상 · 제외'
      if (!why && mode === 'first') why = value === null ? '첫 순번 확인 불가' :
        value ? '첫 번째 언급' : r.order + (r.headName ? ' · 첫 이름은 ' + r.headName : '')
      if (!why && mode === 'any') why = value === null ? '이름 목록 불완전' : r.order
      if (!why) why = value === null ? '인용 확인 불가' : value ? '인용 기록 있음' : '인용 기록 없음'
      return { ...r, value, why, skip }
    })
    const filtered = displayed.filter(r => !r.skip)
    const result = tally(filtered.map(r => r.value))
    // A later mention shows exactly why "mentioned" and "mentioned first" differ.
    const counter = (mode === 'first' && filtered.find(r => r.value === false && r.place && r.any)) ||
      filtered.find(r => r.value === false)
    return { result, stats, rows: displayed, counter, joint }
  }

  // The headline refers to the full scope, even when some records are unreadable.
  // A claim holds only if it survives every possible resolution of those records.
  function judge(t, choice = 'all', unit = '곳') {
    const {total, yes, unknown, valid} = t
    const upper = yes + unknown
    const majority = Math.floor(total / 2) + 1
    const exact = /^(0|[1-9]\d*)$/.test(choice) && Number(choice) <= total
    const key = exact ? String(choice) : choice === 'majority' ? 'majority' : 'all'
    const threshold = exact ? Number(choice) : key === 'majority' ? majority : total
    const label = exact ? threshold + unit : key === 'majority' ? '과반' : '모두'
    const status = !valid ? 'none' :
      upper < threshold || (exact && yes > threshold) ? 'reject' :
      yes >= threshold && (!exact || !unknown) ? 'accept' : 'uncertain'
    const verdict = { none: '판단 보류', accept: '수량 일치', reject: '수정 필요', uncertain: '판단 보류' }[status]
    const range = unknown ? yes + '~' + upper + unit : yes + unit
    const rule = key === 'majority' ? '과반 기준 ' + majority + unit + ' 이상' : ''
    return { key, label, status, verdict, threshold, upper, range, rule }
  }

  // Keep a selection across weeks only by identity. Same spelling is not sufficient.
  function selectionFor(catalog, previous) {
    const {items, domains} = catalog
    const selected = items.find(item => item.id === previous?.id)
    const item = selected || items[0]
    const domain = domains.includes(previous?.domain) ? previous.domain : domains[0]
    const notices = []
    if (previous?.id && !selected) notices.push('이 주에 이전 이름이 없어 ' +
      (item ? '‘' + item.label + '’로 바꿨습니다.' : '사이트 인용만 표시합니다.'))
    if (previous?.domain && domain !== previous.domain && previous.mode === 'cite') {
      notices.push('이 주에 이전 사이트가 없어 ' + (domain ? '대신 ' + domain + ' 인용을 표시합니다.' : '첫 언급을 표시합니다.'))
    }
    const mode = !item || (previous?.mode === 'cite' && domain) ? 'cite' : previous?.mode === 'any' ? 'any' : 'first'
    return { id: item?.id || '', domain: domain || '', mode,
      within: !!(selected && domain && previous.within), choice: previous?.choice ?? 'all', notices }
  }

  function evidence(evaluation, claim, mode, target, domain) {
    const {result: t, rows, counter, joint} = evaluation
    const unit = joint ? '개' : '곳'
    if (claim.status === 'none') return { title: '판단 보류', message: '판독 가능한 자료가 없습니다. 다른 기준이나 주를 선택하세요.' }
    if (claim.key === 'all' && counter) {
      let message
      if (mode === 'first') {
        const head = counter.headName ? '‘' + counter.headName + '’' : '다른 이름'
        message = counter.name + '의 답변에서 첫 번째는 ' + head +
          (counter.place ? ', ' + counter.place + '는 ‘' + target + '’' : '') + '입니다.'
      } else if (mode === 'any') message = counter.name + '의 목록에는 ‘' + target + '’ 언급이 없습니다.'
      else message = counter.name + '의 답변에는 ' + domain + ' 인용 기록이 없습니다.'
      return { title: '반례 한 건', message, row: counter }
    }
    const unknown = rows.find(r => !r.skip && r.value === null)
    const basis = claim.rule ? claim.rule + '. ' : ''
    const count = t.total + unit + ' 중 ' + t.yes + unit + ' 일치'
    if (unknown) {
      const message = basis + count + ', ' + t.unknown + unit + ' 확인 불가. 가능한 수는 ' + claim.range +
        '입니다. (' + unknown.name + ' · ' + unknown.why + ')'
      return { title: '판정 근거', message, row: unknown }
    }
    const message = claim.key === 'all' ?
      (joint ? '언급이 확인된 답변 ' + t.total + '개에서 인용 기록을 모두 확인했습니다.' :
        'AI ' + t.total + '곳의 답변이 모두 조건에 맞습니다.') :
      basis + count + ', ' + t.no + unit + ' 불일치.'
    return { title: '판정 근거', message }
  }

  function scopeFor(evaluation, readableOnly) {
    if (!readableOnly) return evaluation
    const rows = evaluation.rows.filter(row => typeof row.value === 'boolean')
    return {...evaluation, rows, result:tally(rows.map(row=>row.value))}
  }
  function compose(data, target, domain, mode, evaluation, choice = 'all', format = 'body', readableOnly = false, edit = null) {
    const { result: t, stats, joint } = evaluation
    const topic = mode === 'cite' ? domain : target
    const verb = {first:'첫 언급', any:'언급', cite:'인용'}[mode]
    const context = joint ? '‘' + target + '’ 언급이 확인된 답변' : 'AI'
    const subject = context + ' ' + t.total + (joint ? '개' : '곳')
    const object = '‘' + topic + '’'
    const action = mode === 'first' ? '가장 먼저 언급했다' : mode === 'any' ? '언급했다' : '인용했다'
    // Parenthetical disambiguators remain visible but do not govern the particle.
    const spoken = (topic || '').replace(/\s+\([^()]+\)$/, '')
    const syllable = spoken.charCodeAt(spoken.length - 1) - 44032
    const marker = syllable >= 0 && syllable <= 11171 ? (syllable % 28 ? '을' : '를') : null
    const measure = joint ? '개' : '곳'
    const scoped = scopeFor(evaluation,readableOnly)
    const claim = judge(scoped.result, choice, measure)
    const proof = evidence(scoped, claim, mode, target, domain)
    const full = judge(t,'majority',measure)
    const scopeNote = readableOnly ? '판독한 ' + t.valid + measure + ' 기준입니다. ' +
      (joint ? '언급 확인 답변 ' : '전체 AI ') + t.total + measure + ' 중 가능한 수는 ' +
      full.range + '입니다. ' + (full.status === 'accept' ? '과반이 확실합니다.' :
        full.status === 'reject' ? '과반에 못 미칩니다.' : '과반 판단 보류.') : ''
    if (scopeNote) proof.message += ' ' + scopeNote
    const count = t.state === 'all' ? t.valid + measure + ' 모두' : t.valid + measure + ' 중 ' + t.yes + measure
    const who = (t.unknown ? '판독 가능한 AI ' : 'AI ') + count
    let sentence
    if (!t.valid) sentence = '확인할 수 있는 답변이 없어 교정문을 만들지 않았습니다.'
    else if (joint) {
      const scope = '‘' + target + '’ 언급이 확인된 답변 ' + t.total + '개'
      const base = t.unknown ? scope + ' 중 인용을 판독한 ' + t.valid + '개를 살폈다. 이 중 ' + t.yes + '개' :
        scope + (t.state === 'all' ? ' 모두' : ' 중 ' + t.yes + '개')
      sentence = t.yes === 0 ? scope + ' 중 판독한 ' + t.valid + '개에서 ' + object + ' 인용 기록은 없었다.' :
        base + '에서 ' + object + ' 인용이 확인됐다.'
    } else if (mode === 'cite') sentence = !t.yes ? '판독한 AI ' + t.valid + '곳의 답변에 ' + object + ' 인용 기록은 없었다.' :
      who + '의 답변에서 ' + object + ' 인용이 확인됐다.'
    else if (t.yes === 0) sentence = '판독한 AI ' + t.valid + '곳의 답변에 ' + object + ' ' + verb + '은 없었다.'
    else if (marker) sentence = who + (t.state === 'all' ? ' ' : '이 ') + object + marker + ' ' + action + '.'
    else sentence = who + '의 답변에 ' + object + (mode === 'first' ? ' 이름이 가장 먼저 나왔다.' : ' 이름이 나왔다.')
    if (format === 'wording' && edit && t.valid) sentence = edit.sentence
    else if (format === 'title' && t.valid) {
      const headlineScope = joint ? (t.unknown ? '‘' + target + '’ 언급 답변 중 인용을 판독한 ' : context + ' ') : ''
      const lead = joint ? headlineScope + count : who
      sentence = lead + ', ' + object + ' ' + verb
    }
    const alternative = !readableOnly && mode === 'first' && claim.status === 'reject' && claim.threshold > 0 &&
      judge(stats.any,claim.key).status === 'accept' ? '‘' + claim.label + '’은 순서와 관계없이 언급한 수와 맞습니다.' : ''
    const source = data.demo ? '가상 예시 · 실제 측정 결과 아님' :
      '출처: GenRank.com' + (data.methodology_version ? ' · 측정 방식 v' + data.methodology_version : '')
    const link = data.demo ? '' : 'https://www.genrank.com/ko-kr/q/' + data.slug
    const detail = '전체 AI ' + data.rows.length + '곳 · ' + (joint ? '언급 확인 ' + t.total + '개 · 언급 미상 ' + stats.any.unknown + '개 · ' : '') +
      '판독 ' + t.valid + measure + ' · ' + (joint ? '인용 ' : '') + '확인 불가 ' + t.unknown + measure
    const caution = mode === 'cite' ? '인용은 답변 단위이며 특정 이름을 뒷받침한다는 뜻은 아닙니다.' : ''
    const date = (data.demo ? '예시 주 ' : '측정 주 ') + data.week +
      (data.retired ? ' · 현재 종료된 질문' : '')
    const decision = (readableOnly ? '판독 범위 · ' : '') + (joint ? '언급 내 인용' : verb) + ' · ‘' + claim.label + '’ ' + claim.verdict
    const rationale = proof.title + '  ' + proof.message
    const countText = s => s.valid ? s.yes + '/' + s.valid : '판독 불가'
    const comparison = mode === 'cite' ? '' :
      '첫 언급 ' + countText(stats.first) + '   ·   언급 ' + countText(stats.any)
    const lines = [source, date, '질문  ' + data.question, sentence, comparison, detail, decision, rationale, caution, link].filter(Boolean)
    return { subject, object, verb, sentence, detail, source, link, caution, date, question: data.question,
      claim, decision, proof, rationale, comparison, alternative, scopeNote, text: lines.join('\n') }
  }
  return { catalog, check, tally, evaluate, judge, scopeFor, selectionFor, compose }
})()
if (typeof module !== 'undefined') module.exports = Proof
