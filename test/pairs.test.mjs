import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import P from '../public/pairs.js'
import {lessons} from '../scripts/lessons.mjs'
const notes=JSON.parse(await readFile(new URL('../scripts/pair-notes.json',import.meta.url)))
const [books,gig,ott]=notes
test('한 답변에 여러 번 나온 이름은 한 번만 세고, 빠진 답변은 0으로 만들지 않는다',()=>{
  const x={id:'1',name:'책1'},y={id:'2',name:'책2'}
  const d={demo:false,rows:[{name:'a',model:'a',entities:[x,x,y]},{name:'b',model:'b',entities:[y]}]}
  const data=P.project(d)
  assert.deepEqual(P.measure(data,...data.items),{left:2,right:1,either:2,both:1,total:2})
  assert.throws(()=>P.match(data,['1','x']))
  assert.throws(()=>P.project({...d,demo:true}))
  for(const entities of [[],[x,{name:'y'}],[{id:'2',name:x.name},x]]){
    assert.throws(()=>P.project({...d,rows:[{...d.rows[0],entities}]}))
  }
  d.rows[1].issue='응답 실패'
  assert.throws(()=>P.project(d))
})
test('실측 5+1은 합집합 6과 5를 모두 만들며, AI 여섯 곳이 두 이름에 모두 겹친 쌍은 없다',()=>{
  const [lead,f,v]=lessons(notes)
  assert.deepEqual([lead.m.either,lead.s.either,lead.m.both,lead.s.both],[6,5,0,1])
  assert.deepEqual([f.m.either,f.s.either,v.m.both,v.s.either],[4,6,5,6])
  for(const [data,n,all] of [[books,465,2],[gig,300,1],[ott,325,40]]) {
    const c=P.census(data)
    assert.deepEqual([c.pairs,c.covers.length,c.together],[n,all,0])
    for(const [a,b] of c.covers) assert.ok(data.models.every((_,i)=>((a.mask|b.mask)&1<<i)))
  }
})
test('전지적 독자 시점을 빼면 최소 네 작품이다. 세 작품 전 조합과 대조한다',()=>{
  const [x,...rest]=books.items
  const club=lessons(notes)[3]
  assert.equal(club.excluded.id,x.id)
  assert.deepEqual(club.data.items,rest)
  assert.equal(club.c.pairs,435)
  assert.equal(club.c.covers.length,0)
  assert.equal(P.minimum(books).length,2)
  const witness=P.minimum(books,x.id)
  assert.equal(witness.length,4)
  assert.equal(witness.reduce((m,i)=>m|i.mask,0),63)
  for(const a of rest)for(const b of rest)for(const c of rest)assert.notEqual(a.mask|b.mask|c.mask,63)
  assert.equal(P.minimum({...books,items:[x]}),null)
})
test('README 첫 부분에 실행 명령, 사용한 외부 요청의 전체 경로를 남긴다',async()=>{
  const front=(await readFile(new URL('../README.md',import.meta.url),'utf8')).slice(0,1200)
  for(const s of ['npm start','npm test','127.0.0.1:4311','GET https://www.genrank.com/api/v2/runs?language=ko&scope=national&weeks=12',
    'GET https://www.genrank.com/api/v2/questions/{slug}/results?language=ko&week=YYYY-MM-DD']) assert.ok(front.includes(s))
})
