import { once } from 'node:events'
import { resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { makeServer } from '../adapter.mjs'
import { openCache } from '../cache.mjs'
import { options,loadGenRankKey } from '../source.mjs'
import proof from '../public/logic.js'

// Opt in to a single fresh request. Do not print the response or save a second copy.
const week=process.argv[2], slug='entertainment-best-general-4'
function ensure(ok,message) { if (!ok) throw new Error(message) }
function checkProjection(raw,data) {
  ensure(data.week===week && raw.week_start===week && !data.demo && data.slug===slug &&
    raw.question.slug===slug && raw.question.text.trim()===data.question &&
    data.methodology_version===(raw.methodology_version??raw.meta.methodology_version),'주 또는 질문 정보 불일치')
  const ids=new Set(), domains=new Set()
  let names=0, citations=0
  ensure(data.rows.length===raw.models.length && raw.responses.length===raw.models.length,'모델별 답변 수 불일치')
  for (const m of raw.models) {
    const row=data.rows.find(r=>r.model===m.model_id)
    const matches=raw.responses.filter(r=>r.model_id===m.model_id)
    ensure(row && row.name===m.name.trim() && !row.issue && matches.length===1,'모델 식별자 또는 응답 상태 확인 필요')
    const r=matches[0]
    ensure(r.status==='ok' && r.week_start===week && r.entities.length===row.entities.length &&
      r.citations.length===row.domains.length,'정상 응답의 항목 수 또는 주 불일치')
    r.entities.forEach((e,i)=>{
      const item=row.entities[i]
      ensure(e.id && e.name.trim()===item.name && e.id===item.id && e.rank===item.rank,'이름·식별자·순번 불일치')
      ids.add(e.id)
      names++
    })
    r.citations.forEach((c,i)=>{
      const domain=c.domain.trim().toLowerCase()
      ensure(domain && domain===row.domains[i],'인용 도메인 불일치')
      domains.add(domain)
      citations++
    })
  }
  const catalog=proof.catalog(data)
  ensure(isDeepStrictEqual(ids,new Set(catalog.items.map(i=>i.id))) &&
    isDeepStrictEqual(domains,new Set(catalog.domains)),'선택 항목 불일치')
  let singles=0, joint=0
  function compare(id,domain,mode) {
    const within=!!(id && domain)
    const responses=raw.responses.filter(r=>!within || r.entities.some(e=>e.id===id))
    const count=responses.filter(r=>{
      if (mode==='cite') return r.citations.some(c=>c.domain.trim().toLowerCase()===domain)
      return r.entities.some(e=>e.id===id && (mode==='any' || e.rank===1))
    }).length
    const t=proof.evaluate(data,id,domain,mode,within).result
    ensure(t.total===responses.length && t.valid===t.total && t.yes===count && t.no===t.total-count,'실측 집계 불일치 또는 확인 불가')
    if (within) joint++
    else singles++
  }
  for (const id of ids) {
    compare(id,null,'first')
    compare(id,null,'any')
    for (const domain of domains) compare(id,domain,'cite')
  }
  for (const domain of domains) compare(null,domain,'cite')
  return {week,models:data.rows.length,names,citations,singles,joint}
}

async function run() {
  ensure(/^\d{4}-\d\d-\d\d$/.test(week),'측정 주를 YYYY-MM-DD로 지정하세요.')
  const {key}=await loadGenRankKey(process.env)
  ensure(key,'서버 키가 필요합니다.')
  const storage=await openCache(resolve('.cache/genrank-v1.json'))
  const {saved}=storage
  const snapshot=saved?.editions?.find(item=>item.value.slug===slug && item.value.week===week)
  ensure(snapshot && saved.weeks?.dates?.includes(week) && saved.weeks.until>Date.now(),'유효한 완료 주 목록과 비교할 축제 캐시가 필요합니다.')
  let calls=0,raw
  const server=makeServer({...options,key,
    saved:{...saved,editions:[]},
    // Preserve the original comparison sample, but record quota pauses and request time.
    persist:({recent,pausedUntil,pauseStatus})=>storage.persist({...saved,recent,pausedUntil,pauseStatus}),
    async request(url,init) {
      ensure(calls===0 && url==='https://www.genrank.com/api/v2/questions/'+slug+'/results?language=ko&week='+week,'허용 범위 밖의 조회')
      calls++
      const response=await fetch(url,init)
      if (response.ok) raw=await response.clone().json()
      return response
    },
    onQuota({minute,day,month}) {
      const left=q=>(q.remaining??'?')+'/'+(q.limit??'?')
      console.log('잔여량 · 분 '+left(minute)+' · 일 '+left(day)+' · 월 '+left(month))
    },
  })
  server.listen(0,'127.0.0.1')
  try {
    await once(server,'listening')
    const url='http://127.0.0.1:'+server.address().port+'/api/edition?slug='+slug+'&week='+week
    const res=await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error'})
    const data=await res.json()
    ensure(res.ok,'실측 확인 중단 · HTTP '+res.status+' · '+(data.error || '서버 오류'))
    const report=checkProjection(raw,data)
    ensure(isDeepStrictEqual(data,snapshot.value),'새 응답은 정상이나 이전에 저장한 측정값과 다릅니다.')
    console.log(JSON.stringify({...report,calls,cacheMatch:true}))
  } finally { server.close() }
}
run().catch(e=>{console.error('검사 실패 · '+e.message);process.exitCode=1})
