import test from 'node:test'
import assert from 'node:assert/strict'
import { makeApiHandler } from '../adapter.mjs'
import { options } from '../source.mjs'

async function run(handler, url, method = 'GET') {
  const headers = {}
  const res = {setHeader(k,v) {headers[k]=v}, end(raw) {this.body=JSON.parse(raw)}}
  await handler({method,url},res)
  return {headers,status:res.statusCode,body:res.body}
}

test('배포 API는 키 없는 환경과 오류를 공유 캐시에 남기지 않는다',async()=>{
  const get = makeApiHandler('weeks',options)
  const off = await run(get,'/api/weeks')
  assert.deepEqual(off.body,{enabled:false})
  assert.equal(off.headers['Vercel-CDN-Cache-Control'],undefined)
  assert.equal((await run(get,'/api/weeks','POST')).status,405)
  const read=makeApiHandler('edition',{...options,key:'test',request:()=>assert.fail()})
  const invalid=await run(read,'/api/edition?slug=unknown&week=2026-12-13')
  assert.equal(invalid.status,400)
  assert.equal(invalid.headers['Vercel-CDN-Cache-Control'],undefined)
})

test('배포 API는 허용한 주의 집계 자료만 전달한다',async()=>{
  const slug=options.questions[0].slug, week_start='2026-12-13'
  const meta={language:'ko',scope:'national',region_id:null,week_start}
  const config={...options,key:'test-only-secret', request:async url=>Response.json(
    url.includes('/runs?')?{meta,runs:[{...meta,status:'completed'}]}:
    {meta,week_start,question:{slug,text:'질문',region_id:null},models:[{model_id:'a',name:'모델'}],
      responses:[{week_start,status:'ok',model_id:'a',text:'private-raw',entities:[],citations:[]}]})}
  const weeks=await run(makeApiHandler('weeks',config),'/api/weeks')
  assert.deepEqual(weeks.body.dates,[week_start])
  const result=await run(makeApiHandler('edition',config),'/api/edition?slug='+slug+'&week='+week_start)
  assert.equal(result.status,200)
  assert.equal(result.body.demo,false)
  assert.equal(result.body.rows.length,1)
  assert.match(result.headers['Vercel-CDN-Cache-Control'],/s-maxage/)
  assert.doesNotMatch(JSON.stringify(result),/test-only-secret|private-raw/)
})
