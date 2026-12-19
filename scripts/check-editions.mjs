// Cross-check the server projection, without making any requests or loading .env.
import assert from 'node:assert/strict'
import { openCache, restoreEdition } from '../cache.mjs'
import proof from '../public/logic.js'
import headline from '../public/headline.js'
import demo from '../public/demo.js'

function check(data) {
  const counts={single:0,joint:0,unreadable:0,reentered:0,partial:0}
  for (const d of data) {
    const catalog=proof.catalog(d)
    function inspect(mode,item,domain) {
      const id=item?.id
      const joint=!!(id && domain)
      const rows=joint ? d.rows.filter(r=>!r.issue && r.entities.some(e=>e.id===id)) : d.rows
      const values=rows.map(r=>{
        if (r.issue) return null
        if (mode==='cite') {
          const sites=new Set(r.domains?.map(s=>s?.toLowerCase() || null))
          return sites.has(domain) ? true : !r.domains || sites.has(null) ? null : false
        }
        if (mode==='first') {
          const heads=r.entities.filter(e=>e.rank===1)
          return heads.length===1 && heads[0].id ? heads[0].id===id : null
        }
        const ids=r.entities.map(e=>e.id)
        return ids.includes(id) ? true : ids.length && ids.every(Boolean) ? false : null
      })
      const yes=values.filter(v=>v===true).length
      const valid=values.filter(v=>v!==null).length
      const rev=proof.evaluate(d,id,domain,mode,joint)
      const t=rev.result
      assert.deepEqual([t.yes,t.no,t.unknown,t.valid,t.total],[yes,valid-yes,rows.length-valid,valid,rows.length])
      counts[joint?'joint':'single']++
      if (!valid) {counts.unreadable++;return}
      const title=proof.compose(d,item?.label,domain,mode,rev,'all','title').sentence
      const p=headline.parse(title,catalog,d.rows.length)
      const partial=valid!==rows.length
      assert.deepEqual([p.id,p.domain,p.mode,p.within,p.readableOnly,p.choice],
        [id,domain,mode,joint,partial,yes===rows.length?'all':String(yes)],title)
      assert.equal(p.text.slice(p.offset,p.offset+p.raw.length),p.raw)
      if (partial) counts.partial++
      counts.reentered++
    }
    for (const item of catalog.items) {
      inspect('first',item)
      inspect('any',item)
      for (const domain of catalog.domains) inspect('cite',item,domain)
    }
    for (const domain of catalog.domains) inspect('cite',undefined,domain)
  }
  return counts
}
console.log('가상 예시',check(demo.questions.flatMap(q=>demo.dates.map(date=>demo.edition(q.slug,date)))))
const {saved}=await openCache()
const pair=demo.dates.map(date=>restoreEdition(saved?.editions?.find(e=>
  e.value?.slug==='entertainment-best-general-4' && e.value.week===date)?.value))
if (pair.every(Boolean)) console.log('저장된 축제 두 주',check(pair))
else console.log('두 주의 로컬 측정값이 없어 실측 재검사는 생략했습니다.')
