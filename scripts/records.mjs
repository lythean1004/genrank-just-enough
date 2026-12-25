import {readFile,writeFile} from 'node:fs/promises'
import {strict as assert} from 'node:assert'
import {restoreEdition} from '../cache.mjs'
import {options} from '../source.mjs'
import Proof from '../public/logic.js'
import WeekReview from '../public/compare.js'
import Desk from '../public/desk.js'
import Manuscript from '../public/manuscript.js'
import {fileURLToPath} from 'node:url'

// Pin editorial subjects and dates, never the measured values. The input is
// private. Retain only the evidence that appears in the published corrections.
const cases=[
  ['pentaport',0,'인천 펜타포트 락 페스티벌','2026-12-13','first'],
  ['seoul-jazz',0,'서울재즈페스티벌','2026-12-20','first'],
  ['coupang-play',1,'쿠팡플레이','2026-12-20','any'],
  ['omniscient-reader',2,'전지적 독자 시점 (웹소설)','2026-12-20','first']
]
export function collect(cache) {
  assert.equal(cache.scope,'national')
  return cases.map(([page,q,name,week,mode])=>{
    const {slug,label}=options.questions[q]
    const dates=[new Date(Date.parse(week)-7*86400000).toISOString().slice(0,10),week]
    const [a,b]=dates.map(day=>{
      const d=restoreEdition(cache.editions.find(e=>e.value.slug===slug && e.value.week===day)?.value)
      assert.ok(d && !d.demo && !d.retired,slug+' · '+day+' 실측 필요')
      return d
    })
    const {id}=Proof.catalog(b).items.find(x=>x.label===name)
    const prior=Desk.priorTitles(a,b,{id})
    assert.ok(prior.titles,prior.error)
    const draft=prior.titles[mode==='first'?0:1]
    const titles=[draft,...prior.titles.filter(t=>t!==draft)]
    if (q>0) {
      const related=Proof.catalog(b).items.find(i=>i.label===(q===1?'디즈니+':'SSS급 죽어야 사는 헌터 (웹소설)'))
      titles.push(Desk.priorTitles(a,b,related).titles[1])
    }
    const source='# 주간 뉴스레터 · 교정 연습\n\n'+titles.map(t=>'## '+t).join('\n\n')+
      '\n\n측정 주 '+week+' · '+b.question+'\nhttps://www.genrank.com/ko-kr/q/'+slug+'\n'
    const {rows}=Manuscript.review(b,source,a)
    assert.ok(rows.some(row=>row.focus || row.status==='changed' || row.status==='reject'))
    const checked=Desk.review(b,draft).rows[0]
    assert.equal(checked.parsed?.id,id)
    const paired=WeekReview.compare(a,b,checked.parsed)
    assert.ok(!paired.error && !paired.restriction && !paired.alias)
    assert.equal(paired.rows.length,a.rows.length)
    assert.equal(a.rows.length,b.rows.length)
    const [from,to]=paired.weeks.map(w=>w.stats)
    assert.ok(!from.any.unknown && !to.any.unknown && !from.first.unknown)
    const {sentence,link}=checked.report
    assert.equal(Desk.review(b,sentence).rows[0].status,'accept')
    const evidence=paired.rows.map(r=>({name:r.name,from:r.from.label,to:r.to.label,changed:r.changed,unknown:!r.paired}))
    return {page,label,name,id,slug,dates,versions:[a,b].map(d=>d.methodology_version),question:b.question,
      mode,total:a.rows.length,any:[from.any.yes,to.any.yes],first:[from.first.yes,to.first.yes],
      missing:to.first.unknown,draft,sentence,link,evidence,sample:{source,rows}}
  })
}
if (process.argv[1]===fileURLToPath(import.meta.url)) {
  const cache=JSON.parse(await readFile(new URL('../.cache/genrank-v1.json',import.meta.url)))
  const records=collect(cache)
  await writeFile(new URL('edition-notes.json',import.meta.url),JSON.stringify(records,null,2)+'\n')
  console.log(records.map(r=>[r.page,r.draft,r.sentence]))
}
