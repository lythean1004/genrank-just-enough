'use strict'
// Two independent weekly verdicts. Pair models by ID only for the change summary.
const WeekReview = (() => {
  const proof = typeof module === 'undefined' ? Proof : require('./logic.js')
  function previous(dates, week) {
    return dates.filter(d => d < week).sort().at(-1)
  }
  function compatibility(before, after) {
    if (before.demo && after.demo) return ''
    const versions = [before,after].map(d=>d.methodology_version)
    if (versions.some(v=>typeof v !== 'string' || !/^[1-9]\d{0,3}(?:\.\d{1,4}){0,2}$/.test(v))) {
      return '측정 방식 버전을 확인할 수 없어 각 주의 결과만 표시합니다.'
    }
    const [a,b] = versions.map(v=>Number(v.split('.')[0]))
    // GenRank API v2 explicitly treats editions 4.x–6.x as continuing into 7.x.
    if (a===b || ([4,5,6].includes(a) && b===7)) return ''
    return '측정 방식이 달라 두 주의 증감을 해석할 수 없습니다. 각 주의 결과만 표시합니다.'
  }
  function cell(row, mode) {
    if (!row) return {label:'측정 대상 아님'}
    if (row.issue) return {label:row.issue}
    if (row.skip) return {label:row.any === false ? '미언급 · 제외' : '언급 미상 · 제외'}
    if (typeof row.value !== 'boolean') return {label:'확인 불가'}
    let label = row.order === '언급 확인' ? row.order : row.place || row.order
    if (mode === 'cite') label = row.value ? '인용' : '인용 없음'
    else if (row.any === null) label = '첫 언급 아님'
    return {value:row.value, label}
  }
  function trend(weeks, sameModels, mode) {
    if (!sameModels) return '측정한 AI 구성이 달라 두 주의 합계를 직접 비교하지 않습니다.'
    if (mode === 'cite') return ''
    if (weeks.some(w=>w.stats.first.unknown || w.stats.any.unknown)) {
      return '확인할 수 없는 답변이 있어 전체 언급 수의 증감은 판단하지 않았습니다.'
    }
    const [a,b] = weeks.map(w=>w.stats)
    const describe = (from,to) => from === to ? '두 주 모두 ' + to + '곳' :
      from + '곳에서 ' + to + '곳으로 ' + (to > from ? '증가' : '감소')
    return '언급은 ' + describe(a.any.yes,b.any.yes) + ', 첫 언급은 ' + describe(a.first.yes,b.first.yes) + '.'
  }
  // Count only when the entire cohort is identifiable in both editions.
  // Matching totals can still hide different contributors to the headline.
  function turnover(rows) {
    if (!rows.length || rows.some(r=>!r.paired)) return ''
    const lost=rows.filter(r=>r.changed && r.from.value).map(r=>r.name)
    const added=rows.filter(r=>r.changed && r.to.value).map(r=>r.name)
    if (!lost.length || lost.length!==added.length) return ''
    return '수량은 같지만 근거가 바뀌었습니다. 빠진 AI는 '+lost.join(', ')+', 새로 해당하는 AI는 '+added.join(', ')+'.'
  }
  function compare(older, current, selection) {
    const {mode,id,domain,within,choice,readableOnly} = selection
    const joint = mode === 'cite' && within
    const needsName = mode !== 'cite' || joint
    const unit = joint ? '개' : '곳'
    const metric = joint ? '언급한 답변 내 인용' : {first:'첫 언급',any:'언급',cite:'사이트 인용'}[mode]
    if (older.slug !== current.slug || older.demo !== current.demo || older.week >= current.week ||
        older.question !== current.question) {
      return {error:'두 주의 질문이나 측정 조건이 달라 비교를 보류했습니다.'}
    }
    const names = [older,current].map(data => proof.catalog(data).items.find(item => item.id === id))
    if (needsName && names.some(name => !name)) {
      return {error:'이전 주에서 같은 이름의 식별자를 찾지 못했습니다. 미언급으로 단정할 수 없어 비교를 보류했습니다.'}
    }
    if (mode === 'cite' && !domain) return {error:'비교할 인용 사이트가 없습니다.'}
    const label = choice === 'all' ? '모두' : choice === 'majority' ? '과반' : choice + unit
    const target = !needsName ? domain : names[1].label + (joint ? ' · ' + domain : '')
    const alias = needsName && names[0].label !== names[1].label ? '이전 주의 이름은 ‘' + names[0].label + '’입니다.' : ''
    const scope = target + ' · ' + metric + (readableOnly ? ' · 판독 범위' : '') + ' · ‘' + label + '’'
    const restriction = compatibility(older,current)
    const weeks = [older,current].map(data => {
      const review = proof.evaluate(data,id,domain,mode,within)
      const {result:t} = review
      // Keep the requested number even when fewer models were measured in an earlier week.
      const base = proof.scopeFor(review,readableOnly).result
      const claim = /^\d+$/.test(choice) && Number(choice) > base.total
        ? {status:'none',verdict:'대상 수 초과'} : proof.judge(base,choice,unit)
      const count = t.valid ? t.yes + ' / ' + t.valid : '판독 불가'
      const detail = '대상 ' + t.total + unit + ' · 미상 ' + t.unknown + unit +
        (!data.demo && data.methodology_version ? ' · v' + data.methodology_version : '') +
        (joint && review.stats.any.unknown ? ' · 언급 미상 ' + review.stats.any.unknown + '개 제외' : '')
      const date = data.week + (data.retired ? ' · 질문 종료' : '')
      return {date, count, detail, claim, rows:review.rows, stats:review.stats}
    })
    const maps = weeks.map(w => new Map(w.rows.map(r => [r.model,r])))
    const rows = restriction ? [] : [...new Set([...maps[1].keys(), ...maps[0].keys()])].map(model => {
      const [a,b] = maps.map(map => map.get(model))
      const from = cell(a,mode), to = cell(b,mode)
      const paired = from.value !== undefined && to.value !== undefined
      const changed = paired && from.value !== to.value
      const name = a && b && a.name !== b.name ? a.name + ' → ' + b.name : (b || a).name
      return {name,from,to,paired,changed}
    }).sort((a,b) => Number(b.changed)-Number(a.changed))
    const pairs = rows.filter(r => r.paired)
    const changed = pairs.filter(r => r.changed).length
    const insight = restriction ? '' : [trend(weeks,maps.every(map=>map.size === rows.length),mode),
      turnover(rows)].filter(Boolean).join(' ')
    const summary = restriction || (!pairs.length ? '두 주 모두 판독할 수 있는 공통 AI가 없습니다.' :
      '두 주 모두 판독한 AI ' + pairs.length + '곳 중 ' +
      (changed ? changed + '곳의 ' + metric + ' 여부가 바뀌었습니다.' : metric + ' 여부가 바뀐 곳은 없습니다.'))
    const hint = readableOnly ? '각 주에서 판독한 답변만 대상으로 판정합니다. 미상인 답변은 제외합니다.' :
      '분모는 판독한 수입니다. 수량은 각 주의 전체 대상을 기준으로 판정합니다.'
    const source = current.demo ? '가상 예시 · 실제 측정 결과 아님' : '출처: GenRank.com'
    const link = current.demo ? '' : 'https://www.genrank.com/ko-kr/q/' + current.slug
    const caution = mode === 'cite' ? '같은 답변에 인용된 사이트가 특정 이름을 뒷받침하는지는 알 수 없습니다.' : ''
    const modelLines = rows.map(r => r.name + '  ' + r.from.label + ' → ' + r.to.label)
    const text = [source, current.question, scope, alias,
      ...weeks.map(w=>[w.date,w.count,w.detail,w.claim.verdict].join(' · ')), insight, summary, hint,
      ...modelLines, caution, link].filter(Boolean).join('\n')
    return {question:current.question, scope, weeks, rows, modelLines, restriction, insight, summary, alias, hint, link, source, caution, text}
  }
  // Ask a different question from a popularity ranking. Which claims would
  // pass a numbers-only check while relying on different respondents?
  function replacements(older,current) {
    if (older.slug!==current.slug || older.demo!==current.demo || older.week>=current.week ||
        older.question!==current.question || compatibility(older,current)) return null
    const models=new Set(older.rows.map(r=>r.model))
    if (models.size!==current.rows.length || current.rows.some(r=>!models.has(r.model))) return null
    const prior=new Map(proof.catalog(older).items.map(item=>[item.id,item]))
    const matches=[]
    let checked=0,held=0
    for (const item of proof.catalog(current).items) {
      const old=prior.get(item.id)
      if (!old || old.label!==item.label) continue
      if ([older,current].some(d=>proof.evaluate(d,item.id,'','any',false).result.unknown)) {
        held++
        continue
      }
      checked++
      if (old.count!==item.count) continue
      const result=compare(older,current,{id:item.id,mode:'any',choice:String(item.count),within:false})
      if (!result.rows || !turnover(result.rows)) continue
      const out=result.rows.filter(r=>r.changed && r.from.value).map(r=>r.name)
      const added=result.rows.filter(r=>r.changed && r.to.value).map(r=>r.name)
      matches.push({label:item.label,count:item.count,out,added,result})
    }
    return {matches,checked,held}
  }
  return {previous,compare,compatibility,turnover,replacements}
})()
if (typeof module !== 'undefined') module.exports = WeekReview
