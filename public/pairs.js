'use strict'
// Work with identified mentions, never ranking or sentiment. A missing list
// must not become a negative vote. Bit i represents one measured answer.
const Pairs=(()=>{
  function project(d) {
    if(!d || d.demo!==false || d.retired || !Array.isArray(d.rows) || !d.rows.length ||
       d.rows.length>10 || new Set(d.rows.map(r=>r.model)).size!==d.rows.length)
      throw Error('답변 구성이 달라 두 후보의 비교를 보류합니다.')
    const byId=new Map()
    d.rows.forEach((row,i)=>{
      if(row.issue || !row.name || !row.model || !row.entities?.length ||
          row.entities.some(e=>!e.id || !e.name))
        throw Error('일부 답변의 이름 목록이 불완전해 판단을 보류합니다.')
      for(const {id,name} of row.entities) {
        if(!byId.has(id)) byId.set(id,{id,name,mask:0})
        byId.get(id).mask|=1<<i
      }
    })
    const items=[...byId.values()].sort((a,b)=>count(b.mask)-count(a.mask))
    if(items.length<2 || items.length>250) throw Error('이번 주에는 두 후보를 대조할 수 없습니다.')
    for(const a of items) if(items.some(b=>a!==b && a.name===b.name))
      throw Error('같은 이름에 식별자가 둘 이상이라 선택을 보류합니다.')
    return {week:d.week,slug:d.slug,question:d.question,version:d.methodology_version,
      models:d.rows.map(r=>r.name),items}
  }
  function count(mask) {
    let n=0
    for(;mask;mask&=mask-1) n++
    return n
  }
  function measure(d,a,b) {
    if(!a || !b || a.id===b.id) throw Error('서로 다른 두 후보를 골라 주세요.')
    return {left:count(a.mask),right:count(b.mask),either:count(a.mask|b.mask),
      both:count(a.mask&b.mask),total:d.models.length}
  }
  // Keep one shortest witness per union, including the empty subset.
  function minimum(d,skip) {
    const best=new Map([[0,[]]])
    for(const item of d.items) {
      if(item.id===skip) continue
      for(const [mask,path] of [...best]) {
        const union=mask|item.mask
        if(!best.has(union) || path.length+1<best.get(union).length) best.set(union,path.concat(item))
      }
    }
    return best.get((1<<d.models.length)-1) || null
  }
  function census(d) {
    const {items,models}=d,full=(1<<models.length)-1
    const covers=[]
    let pairs=0,together=0
    for(let i=0;i<items.length;i++) for(let j=i+1;j<items.length;j++) {
      pairs++
      const a=items[i],b=items[j]
      if((a.mask|b.mask)===full) covers.push([a,b])
      if((a.mask&b.mask)===full) together++
    }
    return {pairs,covers,together}
  }
  function sentence(d,a,b) {
    const m=measure(d,a,b)
    return `AI ${m.total}곳 중 ${m.either}곳이 ‘${a.name}’ 또는 ‘${b.name}’ 중 적어도 하나를 언급했다. 두 이름을 함께 언급한 곳은 ${m.both}곳이다.`
  }
  function match(d,ids) {
    const both=ids.map(id=>d.items.find(i=>i.id===id))
    if(!both.every(Boolean)) throw Error('같은 식별자로 두 후보를 찾을 수 없어 재검토를 보류합니다.')
    return both
  }
  return {project,count,measure,minimum,census,sentence,match}
})()
if(typeof module!=='undefined') module.exports=Pairs
