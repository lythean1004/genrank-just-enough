import test from 'node:test'
import assert from 'node:assert/strict'
import { createReader, makeServer, readQuota } from '../adapter.mjs'
import { options, loadGenRankKey } from '../source.mjs'
import { once } from 'node:events'
import { restoreEdition } from '../cache.mjs'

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
test('측정 방식의 누락·충돌을 보존하고 이전 캐시에서 버전을 추측하지 않는다', async () => {
  for (const [update,expected] of [
    [{methodology_version:'7.1'},'7.1'],
    [{meta:{...meta,methodology_version:'7.0'}},'7.0'],
    [{methodology_version:'7.0',meta:{...meta,methodology_version:'8.0'}},null],
    [{methodology_version:'7.x'},null], [{},null],
  ]) {
    const d=await mock(update).reader.edition(slug,week)
    assert.equal(d.methodology_version,expected)
    assert.deepEqual(restoreEdition({...d,privatePayload:'discard'}),d)
    assert.equal(restoreEdition({...d,methodology_version:'7.0 unexpected'}).methodology_version,null)
    delete d.methodology_version
    assert.equal(restoreEdition(d),undefined)
  }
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
test('한도 헤더가 없거나 잘못되면 잔여 0으로 간주하지 않는다', () => {
  const quota = readQuota(new Headers({'X-RateLimit-Remaining':'-1', 'X-Quota-Limit':'100',
    'X-Quota-Remaining':'unknown', 'X-Quota-Month-Remaining':'980'}))
  assert.deepEqual(quota, {minute:{limit:null,remaining:null}, day:{limit:100,remaining:null},
    month:{limit:null,remaining:980},reset:null})
})

test('분·일·월 잔여가 0이면 캐시만 제공하고 각 한도가 회복된 뒤 다음 요청을 보낸다', async () => {
  for (const [remaining, until] of [
    ['X-RateLimit-Remaining', '2026-12-19T12:00:30+09:00'],
    ['X-Quota-Remaining', '2026-12-20T00:00:00+09:00'],
    ['X-Quota-Month-Remaining', '2027-01-01T00:00:00+09:00'],
  ]) {
    let time = Date.parse('2026-12-19T12:00:00+09:00')
    const reset = time / 1000 + 30
    const calls = []
    const reader = createReader({...options, key:'fixture', now:()=>time, request:async url=>{
      calls.push(url)
      const headers = calls.length === 1 ? {[remaining]:'0','X-RateLimit-Reset':String(reset)} : {}
      return Response.json(url.includes('/runs?') ? runs : edition, {headers})
    }})
    await reader.weeks()
    assert.deepEqual((await reader.weeks()).dates,[week])
    await assert.rejects(reader.edition(slug,week), {status:429,retry:(Date.parse(until)-time)/1000})
    time = Date.parse(until)-100
    await assert.rejects(reader.edition(slug,week), {status:429,retry:1})
    assert.equal(calls.length,1)
    time += 100
    assert.equal((await reader.edition(slug,week)).week,week)
    assert.equal(calls.filter(url=>url.includes('/questions/')).length,1)
  }
})

test('인계받은 완료 주는 만료 전까지만 재사용하고 실제 요청에서만 잔여량을 기록한다', async () => {
  let time = 100
  const calls = [], quotas = []
  const reader = createReader({...options, key:'fixture', now:()=>time, onQuota:q=>quotas.push(q),
    saved:{scope,version:1,weeks:{until:500,dates:[week]}}, request:async url=>{
      calls.push(url)
      return Response.json(url.includes('/runs?') ? runs : edition,{headers:{'X-Quota-Remaining':'95'}})
    }})
  await reader.edition(slug,week)
  await reader.edition(slug,week)
  assert.equal(calls.length,1)
  assert.match(calls[0],/questions/)
  assert.equal(quotas.length,1)
  assert.equal(quotas[0].day.remaining,95)
  time = 500
  await reader.weeks()
  assert.equal(calls.length,2)
  assert.match(calls[1],/runs/)
})
test('전용 키가 있으면 별도 환경 파일을 읽지 않는다', async () => {
  const env = { HEADLINE_GENRANK_KEY:' fixture ', HEADLINE_GENRANK_ENV_FILE:'unused' }
  assert.deepEqual(await loadGenRankKey(env, () => assert.fail()), {key:'fixture'})
  assert.deepEqual(await loadGenRankKey({}, () => assert.fail()), {key:''})
})

test('지정한 파일의 GenRank 키만 선택하고 나머지 설정은 적용하지 않는다', async () => {
  const path = '/test drive/project/.env'
  const env = { HEADLINE_GENRANK_ENV_FILE:path }
  const read = async file => {
    assert.equal(file, path)
    return 'HOST=ignored\r\nOPENAI_API_KEY=ignored\r\nGENRANK_API_KEY=shared\r\nHEADLINE_GENRANK_KEY="dedicated" # example'
  }
  assert.deepEqual(await loadGenRankKey(env, read), {key:'dedicated'})
  assert.deepEqual(await loadGenRankKey(env, async () => 'GENRANK_API_KEY=shared'), {key:'shared'})
  assert.deepEqual(env, {HEADLINE_GENRANK_ENV_FILE:path})
})

test('드라이브가 없거나 다른 서비스의 키만 있으면 키와 경로를 출력하지 않고 예시로 동작한다', async () => {
  const env = { HEADLINE_GENRANK_ENV_FILE:'private-location' }
  for (const read of [
    async () => { throw new Error('private-location') },
    async () => 'MONOROUTER_API_KEY=other-key\nOPENAI_API_KEY=other-key\nCALLS_GENRANK_KEY=other-key',
  ]) {
    const {key,notice} = await loadGenRankKey(env, read)
    assert.equal(key,'')
    assert.match(notice,/가상 예시/)
    assert.doesNotMatch(notice,/private-location|other-key/)
  }
})

test('재시작해도 완료 주와 결과를 원래 만료 시각까지만 재사용하고 예시 모드는 분리한다', async () => {
  let time = 100, saved
  const calls = []
  const start = (key='fixture') => createReader({...options, key, now:()=>time, saved,
    persist:async data=>{ saved=JSON.parse(JSON.stringify(data)) },
    request:async url=>{calls.push(url); return Response.json(url.includes('/runs?') ? runs : edition)} })
  const original = await start().edition(slug,week)
  assert.doesNotMatch(JSON.stringify(saved), /fixture|Bearer|do not forward|not-shared|response_text|citations/)
  assert.deepEqual(await start('').weeks(),{enabled:false})
  saved.editions[0].value.rows[0].entities[0].extra = 'private'
  assert.deepEqual(await start().edition(slug,week),original)
  assert.equal(calls.length,2)
  time += 6*3600000
  assert.deepEqual(await start().edition(slug,week),original)
  assert.equal(calls.length,3)
  time = 100 + 7*86400000
  await start().edition(slug,week)
  assert.equal(calls.length,5)
  saved.editions[0].value.rows[0].entities = null
  assert.deepEqual(await start().edition(slug,week),original)
  assert.equal(calls.length,6)
})

test('재시작 후에도 일 한도 소진과 원본 서비스의 대기 지시를 지킨다', async () => {
  for (const status of [200,429,503]) {
    const now = () => Date.parse('2026-12-19T16:00:00+09:00')
    let saved, hits=0
    const start = () => createReader({...options, key:'fixture', now, saved, persist:async data=>{saved=data},
      request:async () => {
        hits++
        const headers = status === 200 ? {'X-Quota-Remaining':'0'} : {'Retry-After':'30'}
        return Response.json(runs,{status,headers})
      }})
    if (status===200) await start().weeks()
    else await assert.rejects(start().weeks(), {status})
    await assert.rejects(start().edition(slug,week),{status:status===503?503:429,retry:status===200?28800:30})
    assert.equal(hits,1)
  }
})

test('서버는 공개 파일만 제공한다. 키가 없을 때 외부 호출을 하지 않는다', async t => {
  const server = makeServer({...options,key:'',request:()=>assert.fail()}).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port
  assert.deepEqual(await (await fetch(url+'/api/weeks')).json(),{enabled:false})
  assert.equal((await fetch(url+'/')).status,200)
  for (const p of ['/.env','/.env.local','/source.mjs','/adapter.mjs','/cache.mjs','/.cache/genrank-v1.json','/.git/config','/README.md']) assert.equal((await fetch(url+p)).status,404)
  assert.equal((await fetch(url+'/api/edition')).status,503)
})

test('모의 API에서 종료된 질문을 구분하고 누락된 AI를 포함한 판정을 출력한다', async t => {
  const {default: Proof} = await import('../public/logic.js')
  const calls = []
  const request = async url => {
    calls.push(url)
    if (url.includes('/runs?')) return Response.json(runs)
    return Response.json({...edition, question:{...edition.question, status:'retired'},
      cells_4w:{cells:[{model_id:'a',trials:99}]}})
  }
  const server = makeServer({...options, key:'fixture', request}).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const base = 'http://127.0.0.1:' + server.address().port
  const page = await (await fetch(base)).text()
  for (const [,asset] of page.matchAll(/(?:src|href)="([a-z]+\.(?:js|css|svg))"/g)) {
    const file = await fetch(base + '/' + asset)
    assert.equal(file.status,200,asset)
    await file.arrayBuffer()
  }
  const config = await (await fetch(base + '/api/weeks')).json()
  assert.deepEqual(config.dates,[week])
  const result = await (await fetch(base + '/api/edition?slug=' + slug + '&week=' + week)).json()
  assert.equal(calls.length,2)
  assert.equal(result.retired,true)
  assert.doesNotMatch(JSON.stringify(result),/fixture|do not forward|not-shared|cells_4w/)
  const evaluation = Proof.evaluate(result, '1', 'a.example', 'any', false)
  assert.equal(evaluation.result.unknown,1)
  const report = Proof.compose(result,'예시','a.example','any',evaluation,'majority')
  assert.equal(report.claim.status,'uncertain')
  assert.match(report.text,/현재 종료된 질문/)
  assert.match(report.text,/B · 응답 누락/)
  assert.match(report.text,/출처: GenRank.com/)
  assert.doesNotMatch(report.text,/가상 예시/)
})
