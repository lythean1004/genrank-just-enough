'use strict'
// A worksheet uses exactly one edition. All rows go through the single-title rules.
const Desk = (() => {
  const proof = typeof module === 'undefined' ? Proof : require('./logic.js')
  const headline = typeof module === 'undefined' ? Headline : require('./headline.js')
  const weeks = typeof module === 'undefined' ? WeekReview : require('./compare.js')
  const limit = 8
  const lines = input => input.split(/\r\n?|\n/).map(s=>s.trim()).filter(Boolean)
  const metrics = {first:'첫 언급',any:'언급',cite:'인용'}
  const held='[이전 교정표에서 보류한 줄]'

  // A pasted sheet supplies only draft headlines. Do not import its decisions or
  // navigate to its link. Numbers and evidence are recomputed for this edition.
  function readSheet(data,input) {
    if (!/^(출처: GenRank\.com|가상 예시 · 실제 측정 결과 아님)/.test(input.trimStart())) return null
    const invalid={error:'교정표 원문 전체를 붙여 넣거나 검토할 제목만 한 줄씩 적어 주세요.'}
    if (input.length>32768) return invalid
    const parts=input.trim().replace(/\r\n?/g,'\n').split(/\n[ \t]*\n+/)
    const source=parts.shift(), date=parts.shift()||'', question=parts.shift()
    const demo=source==='가상 예시 · 실제 측정 결과 아님'
    const stamp=date.match(/^(측정|예시) 주 (\d{4}-\d\d-\d\d)(?: · 현재 종료된 질문)?$/)
    if (!stamp || demo!==(stamp[1]==='예시')) return invalid
    if (data.demo!==demo || question!=='질문  '+data.question ||
        (!demo && parts.pop()!=='https://www.genrank.com/ko-kr/q/'+data.slug)) {
      return {error:'교정표와 같은 주제와 실측·예시 모드를 먼저 선택하세요.'}
    }
    const version=source.match(/^출처: GenRank\.com · 측정 방식 v([\d.]+)$/)?.[1]
    if (!demo && weeks.compatibility({methodology_version:version},data)) {
      return {error:'교정표의 측정 방식이 다르거나 확인되지 않습니다. 제목만 따로 입력해 주세요.'}
    }
    const summary=/^총 ([1-8])건 · 일치 \d · 수정 \d · 보류 \d$/
    const summaryIndex=parts.findIndex(s=>summary.test(s))
    if (summaryIndex<0 || summaryIndex>1) return invalid
    const rows=parts.slice(summaryIndex+1)
    if (rows.length!==Number(parts[summaryIndex].match(summary)[1])) return invalid
    const titles=[]
    for (const [i,block] of rows.entries()) {
      const [line,...notes]=block.split('\n')
      const prefix=(i+1)+'. '
      if (!line.startsWith(prefix) || line.length<=prefix.length || notes.some(n=>/^\d+\. /.test(n))) return invalid
      const value=line.slice(prefix.length)
      titles.push(/^(입력 확인 · |원제 판단 보류$)/.test(value)?held:value)
    }
    return {titles,origin:stamp[2]+' 교정표에서 가져온 제목 · 현재 주 기준으로 다시 판정'}
  }

  // Only replace an exact count when the replacement itself parses identically
  // and is provably true. Never change the denominator or silently drop unknowns.
  function wording(data,catalog,p,evaluation) {
    if (!p || !/^\d+$/.test(p.choice)) return null
    const t=proof.scopeFor(evaluation,p.readableOnly).result
    if (!t.valid || t.unknown || t.yes===Number(p.choice)) return null
    const focus = headline.replaceNumber(p.raw,t.yes)
    const sentence=p.text.slice(0,p.offset)+focus+p.text.slice(p.offset+p.raw.length)
    const check=headline.parse(sentence,catalog,data.rows.length)
    if (check.error || check.choice!==String(t.yes) ||
        ['offset','id','domain','mode','within','readableOnly'].some(k=>p[k]!==check[k])) return null
    return {sentence,focus,offset:p.offset}
  }

  function priorTitles(before,after,selection) {
    if (before.slug!==after.slug || before.question!==after.question || before.demo!==after.demo ||
        before.week>=after.week) return {error:'같은 질문의 이전 측정만 사용할 수 있습니다.'}
    if (weeks.compatibility(before,after)) return {error:'측정 방식의 호환성을 확인할 수 없어 이전 제목을 만들지 않았습니다.'}
    const previous=proof.catalog(before), current=proof.catalog(after)
    const {id,domain}=selection
    const old=previous.items.find(i=>i.id===id)
    if (!old || !current.items.some(i=>i.id===id && i.label===old.label)) {
      return {error:'두 주의 이름과 식별자가 모두 일치해야 이전 제목을 만들 수 있습니다.'}
    }
    const modes=['first','any']
    if (domain && [previous,current].every(c=>c.domains.includes(domain))) modes.push('cite')
    const titles=[]
    for (const mode of modes) {
      const review=proof.evaluate(before,id,domain,mode,false)
      if (review.result.valid) titles.push(proof.compose(before,old.label,domain,mode,review,'all','title').sentence)
    }
    if (!titles.length) return {error:'이전 주에 판독 가능한 답변이 없습니다.'}
    return {titles,origin:before.week + ' 수치로 만든 예시 제목' +
      (before.demo ? '' : ' · v'+before.methodology_version)}
  }

  function inspect(data,catalog,text,index) {
    if (text===held) return {number:index+1,text,status:'hold',error:'이전 교정표에서 보류한 줄입니다. 검토할 제목을 직접 입력하세요.'}
    const parsed=headline.parse(text,catalog,data.rows.length)
    const number=index+1
    if (parsed.error) return {number,text,status:'hold',error:parsed.error}
    const {id,domain,mode,within,choice,readableOnly}=parsed
    const target=catalog.items.find(i=>i.id===id)?.label
    const evaluation=proof.evaluate(data,id,domain,mode,within)
    const edit=wording(data,catalog,parsed,evaluation)
    const report=proof.compose(data,target,domain,mode,evaluation,choice,edit?'wording':'title',readableOnly,edit)
    const {claim}=report
    const status=claim.status==='accept'?'accept':claim.status==='reject'?'reject':'hold'
    const metric=within?'언급 내 인용':metrics[mode]
    return {number,text,parsed,status,report,metric,edit,stats:evaluation.result}
  }

  function review(data,input,origin='') {
    const imported=readSheet(data,input)
    if (imported?.error) return imported
    if (imported) {
      input=imported.titles.join('\n')
      origin=imported.origin
    }
    if (input.length>4096) return {error:'검토할 제목만 붙여 넣어 주세요. 한 줄에 180자까지 검토합니다.'}
    const titles=lines(input)
    if (!titles.length || titles.length>limit) return {error:'제목을 1~8개 입력하세요. 빈 줄은 세지 않습니다.'}
    const catalog=proof.catalog(data)
    const rows=titles.map((s,i)=>inspect(data,catalog,s,i))
    const counts={accept:0,reject:0,hold:0}
    const output=[]
    for (const row of rows) {
      counts[row.status]++
      const r=row.report, label=row.number+'. '
      if (!r) {
        output.push(label+'입력 확인 · '+row.error)
        continue
      }
      const show=row.status==='hold'?'원제 판단 보류':r.sentence
      output.push([label+show,r.decision,r.comparison,r.detail,r.rationale,r.caution].filter(Boolean).join('\n'))
    }
    const sample=rows.find(row=>row.report)?.report
    const summary='총 '+rows.length+'건 · 일치 '+counts.accept+' · 수정 '+counts.reject+' · 보류 '+counts.hold
    const text=sample ? [sample.source,sample.date,'질문  '+data.question,origin,summary,
      ...output,sample.link].filter(Boolean).join('\n\n') : ''
    return {rows,counts,text,origin,summary}
  }
  function card(sheet) {
    const {rows,text,summary,origin}=sheet
    if (!text) return null
    const {source,date,question,link}=rows.find(r=>r.report).report
    const items=rows.map(({number,report:r,status,error})=>{
      const prefix=String(number).padStart(2,'0')+'   '
      if (error) return {status,label:prefix+'입력 확인',detail:error}
      const label=prefix+r.decision
      const sentence=status==='hold'?'':(status==='reject'?'교정안   ':'')+r.sentence
      const detail=status==='hold'?r.proof.message:r.scopeNote || r.detail
      return {status,label,sentence,detail}
    })
    const caution=rows.find(r=>r.report?.caution)?.report.caution
    return {items,date,question,link,source,summary,origin,text,caution}
  }

  // A second pass must not turn a held headline into a different, weaker claim.
  function recheck(data,sheet) {
    const input=sheet.rows.map(r=>r.status==='reject'?r.report.sentence:r.text).join('\n')
    const next=review(data,input,'교정안 재검토 · 수정이 필요한 줄만 교체')
    if (next.error || next.rows.some((r,i)=>sheet.rows[i].status==='reject' && r.status!=='accept')) {
      return {error:'자동 교정할 수 없는 제목이 있습니다. 목록을 직접 편집해 주세요.'}
    }
    return next
  }
  return {limit,lines,wording,priorTitles,review,recheck,card,readSheet}
})()
if (typeof module!=='undefined') module.exports=Desk
