'use strict'
const Proof = (() => {
  function catalog(data) {
    const names = new Map(), domains = new Map()
    for (const row of data.rows) {
      if (row.issue) continue
      for (const e of row.entities) {
        if (e.id && e.name && !names.has(e.id)) names.set(e.id, e.name)
      }
      for (const domain of new Set(row.domains || [])) {
        if (domain) domains.set(domain, (domains.get(domain) || 0) + 1)
      }
    }
    const labels = [...names.values()]
    const items = [...names].map(([id, name], i) => ({
      id, name, label: labels.indexOf(name) === labels.lastIndexOf(name) ? name : name + ' · ' + id.slice(0, 8),
      count: data.rows.filter(r => !r.issue && r.entities.some(e => e.id === id)).length, i,
    })).sort((a,b) => b.count - a.count || a.i - b.i)
    return { items, domains: [...domains].sort((a,b) => b[1] - a[1]).map(d => d[0]) }
  }

  function check(row, id, domain) {
    if (row.issue) return { ...row, first: null, any: null, cite: null }
    const { entities, domains } = row
    const heads = entities.filter(e => e.rank === 1)
    const occurrence = entities.filter(e => id && e.id === id)
    const ranks = occurrence.map(e => e.rank).filter(Boolean)
    const first = id && heads.length === 1 && heads[0].id ? heads[0].id === id : null
    const any = id && entities.length && entities.every(e => e.id) ? Boolean(occurrence.length) : null
    const sources = domains?.map(d => d?.toLowerCase() || null)
    const cite = !domain || !sources ? null : sources.includes(domain.toLowerCase()) ? true :
      sources.includes(null) ? null : false
    const order = ranks.length ? Math.min(...ranks) + '번째 언급' : any === true ? '언급 확인' :
      any === false ? '미언급' : '이름 확인 불가'
    return { ...row, first, any, cite, order, headName: heads.length === 1 ? heads[0].name : '' }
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
    const counter = filtered.find(r => r.value === false)
    return { result, stats, rows: displayed, counter, joint }
  }

  function compose(data, target, domain, mode, evaluation) {
    const { result: t, stats, joint } = evaluation
    const topic = mode === 'cite' ? domain : target
    const verb = {first:'첫 언급', any:'언급', cite:'인용'}[mode]
    const context = joint ? '‘' + target + '’ 언급이 확인된 답변' : 'AI'
    const subject = context + ' ' + t.total + (joint ? '개' : '곳')
    const object = '‘' + topic + '’'
    const action = mode === 'first' ? '가장 먼저 언급했다' : mode === 'any' ? '언급했다' : '인용했다'
    const syllable = (topic || '').charCodeAt((topic || '').length - 1) - 44032
    const marker = syllable >= 0 && syllable <= 11171 ? (syllable % 28 ? '을' : '를') : null
    const measure = joint ? '개' : '곳'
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
    const source = data.demo ? '가상 예시 · 실제 측정 결과 아님' : '출처: GenRank.com'
    const link = data.demo ? '' : 'https://www.genrank.com/ko-kr/q/' + data.slug
    const detail = '전체 AI ' + data.rows.length + '곳 · ' + (joint ? '언급 확인 ' + t.total + '개 · 언급 미상 ' + stats.any.unknown + '개 · ' : '') +
      '판독 ' + t.valid + measure + ' · ' + (joint ? '인용 ' : '') + '확인 불가 ' + t.unknown + measure
    const caution = mode === 'cite' ? '인용은 답변 단위이며 특정 이름을 뒷받침한다는 뜻은 아닙니다.' : ''
    const date = (data.demo ? '예시 주 ' : '측정 주 ') + data.week
    const lines = [source, date, '질문  ' + data.question, sentence, detail, caution, link].filter(Boolean)
    return { subject, object, verb, sentence, detail, source, link, caution, date, text: lines.join('\n') }
  }
  return { catalog, check, tally, evaluate, compose }
})()
if (typeof module !== 'undefined') module.exports = Proof
