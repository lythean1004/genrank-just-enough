import test from 'node:test'
import assert from 'node:assert/strict'
import { createReader, makeServer } from '../adapter.mjs'
import { options } from '../source.mjs'
import { once } from 'node:events'

const slug = options.questions[0].slug, scope = options.scope
const week = '2026-12-13', region = scope === 'national' ? null : 'jeju'
const meta = { week_start: week, language:'ko', scope, region_id:region }
const run = { week_start:week, language:'ko', scope, status:'completed' }
const runs = { meta, runs:[run, {...run, status:'running', week_start:'2026-12-20'}, {...run,language:'en'}, run] }
const entry = { model_id:'a', status:'ok', week_start:week, response_text:'do not forward',
  entities:[{id:'1', name:'예시', rank:2}, {id:'2',name:'다음',rank:6}],
  citations:[{domain:'a.example',url:'not-shared'}, {domain:null}] }
const edition = { meta, question:{ slug, text:'어떤 곳?', region_id:region }, week_start:week,
  models:[{name:'A', model_id:'a'},{name:'B', model_id:'b'}], responses:[entry] }
function mock(update = {}) {
  const calls = []
  const request = async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer fixture')
    calls.push(url)
    return Response.json(url.includes('/runs?') ? runs : {...edition, ...update})
  }
  return { reader:createReader({ ...options, key:'fixture', request }), calls }
}
test('한국어 완료 주만 선택하고 동시 요청을 합친다. 원문과 링크는 서버를 벗어나지 않는다', async () => {
  const { reader, calls } = mock()
  await assert.rejects(reader.edition('unlisted',week), {status:400})
  assert.equal(calls.length,0)
  const [first, second] = await Promise.all([reader.edition(slug,week),reader.edition(slug,week)])
  assert.deepEqual(first,second)
  assert.deepEqual((await reader.weeks()).dates,[week])
  assert.equal(first.rows[1].issue,'응답 누락')
  assert.equal(first.rows[0].entities[0].rank,2)
  assert.equal(first.rows[0].entities.length, scope === 'regional' ? 1 : 2)
  if (scope === 'national') assert.deepEqual(first.rows[0].domains,['a.example',null])
  else assert.equal('domains' in first.rows[0],false)
  assert.doesNotMatch(JSON.stringify(first), /not-shared|do not forward|fixture/)
  await assert.rejects(reader.edition(slug,'2026-12-20'), {status:400})
  assert.equal(calls.length,2)
  assert.ok(calls[0].includes('scope=' + scope))
  assert.ok(calls[1].endsWith('/' + slug + '/results?language=ko&week=' + week))
})
test('누락·중복·오류·다른 주의 답변을 세지 않는다', async () => {
  for (const [responses, issue] of [[[entry,entry],'응답 중복'],[[{...entry,week_start:'2026-12-06'}],'측정 주 불일치'],
    [[{...entry,status:'empty'}],'빈 응답'],[[{...entry,status:'failed'}],'응답 실패']]) {
    const data = await mock({responses}).reader.edition(slug,week)
    assert.equal(data.rows[0].issue,issue)
    assert.equal(data.rows[0].entities,undefined)
  }
})
test('질문 주차나 소속 지역, 모델 목록이 모순되면 계산을 차단한다', async () => {
  for (const diff of [{week_start:'2026-12-06'}, {models:[edition.models[0],edition.models[0]]},
    {responses:[{...entry,model_id:'other'}]}, {meta:{...meta,region_id:'elsewhere'}}]) {
    await assert.rejects(mock(diff).reader.edition(slug,week),{status:502})
  }
})
test('과거 캐시·호출 한도·인증 오류를 구분하고 원문 오류를 숨긴다', async () => {
  for (const status of [200,429,503,401,404]) {
    let count = 0
    const reader = createReader({...options, key:'fixture',request:async () => {
      count++
      return Response.json({error:'private upstream'}, { status, headers:status === 200 ?
        {'X-GenRank-Stale':'2026-12-01T00:00:00Z'} : {'Retry-After':'50'} })
    }})
    const check = e => !e.message.includes('private upstream') && e.status === (status === 429 ? 429 : status === 404 ? 404 : 503)
    await assert.rejects(reader.weeks(), check)
    await assert.rejects(reader.weeks(), check)
    assert.equal(count,1)
  }
})
test('서버는 공개 파일만 제공한다. 키가 없을 때 외부 호출을 하지 않는다', async t => {
  const server = makeServer({...options,key:'',request:()=>assert.fail()}).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port
  assert.deepEqual(await (await fetch(url+'/api/weeks')).json(),{enabled:false})
  assert.equal((await fetch(url+'/')).status,200)
  for (const p of ['/.env.local','/adapter.mjs','/.git/config','/README.md']) assert.equal((await fetch(url+p)).status,404)
  assert.equal((await fetch(url+'/api/edition')).status,503)
})
