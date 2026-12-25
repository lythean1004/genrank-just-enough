import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { readdir } from 'node:fs/promises'

// Exercise the actual server entry point without inheriting credentials or .env.local.
const cwd = new URL('../',import.meta.url)
const env = {HOST:'127.0.0.1',PORT:'0'}

test('실측 전용 실행은 키 없이 포트를 열지 않는다', () => {
  const result = spawnSync(process.execPath,['server.mjs'],{cwd,
    env:{...env,REQUIRE_LIVE:'1'},timeout:5000,encoding:'utf8'})
  assert.equal(result.status,1)
  assert.match(result.stderr,/HEADLINE_GENRANK_KEY/)
  assert.doesNotMatch(result.stdout,/http:/)
})

test('배포 서버 시작, 정적 파일 전체, 예시 모드와 비공개 경로를 확인한다', async t => {
  const child = spawn(process.execPath,['server.mjs'],{cwd,env,stdio:['ignore','pipe','inherit']})
  const exit = once(child,'exit')
  t.after(async () => {
    if (child.exitCode===null) child.kill()
    await exit
  })
  const lines = createInterface({input:child.stdout})
  const [start] = await once(lines,'line',{signal:AbortSignal.timeout(5000)})
  const url = start.match(/http:\/\/127\.0\.0\.1:\d+$/)?.[0]
  assert.ok(url)
  async function get(path,status=200) {
    const res=await fetch(url+path,{redirect:'error',signal:AbortSignal.timeout(4000)})
    assert.equal(res.status,status,path)
    assert.equal(res.headers.get('x-content-type-options'),'nosniff')
    return res.text()
  }
  const html=await get('/')
  assert.match(html,/딱 그만큼만/)
  const files=await readdir(new URL('public/',cwd))
  const linked=new Set(),titles=new Set(),descriptions=new Set(),images=new Set()
  const sitemap=await get('/sitemap.xml')
  assert.match(await get('/robots.txt'),/Allow: \/\nSitemap:/)
  for (const f of files.filter(f=>f.endsWith('.html'))) {
    const page=await get('/'+f)
    for(const m of page.matchAll(/(?:href|src)="([\w.-]+\.\w+)(?:#.*?)?"/g))linked.add(m[1])
    const title=page.match(/<title>([^<]+)<\/title>/)[1]
    const desc=page.match(/name="description" content="([^"]+)"/)[1]
    const canonical='https://genrank-just-enough.vercel.app/'+(f==='index.html'?'':f)
    assert.ok(sitemap.includes('<loc>'+canonical+'</loc>'))
    for(const tag of ['rel="canonical" href="'+canonical+'"','property="og:url" content="'+canonical+'"',
      'property="og:title" content="'+title+'"','property="og:description" content="'+desc+'"'])assert.ok(page.includes(tag),tag)
    assert.ok(!titles.has(title) && !descriptions.has(desc))
    titles.add(title);descriptions.add(desc)
    if(page.includes('id="facts"')){
      const first=page.split('data-answer="0"')[0]
      assert.match(first,/<a href="https:\/\/www\.genrank\.com\/ko-kr\/q\/[a-z0-9-]+"[^>]*>출처: GenRank\.com ↗<\/a>/)
      assert.match(page,/data-answer="0"/)
      assert.match(page,/id="proofRows">(<tr>.*?<\/tr>){6}/)
      assert.match(page,/id="sentence"[^>]*>AI 6곳/)
    } else {
      assert.match(page,/<h2 id="finding">[^<]+<br>[^<]+<\/h2>/)
      assert.match(page,/id="storySource"[^>]*>출처: GenRank\.com 원본 질문/)
      assert.match(page,/class="corrected".+class="citation"/)
    }
    assert.match(page,/id="storySource" href="https:\/\/www.genrank.com\/ko-kr\/q\/[a-z0-9-]+"/)
    const slug=page.match(/id="storySource" href="[^"]+\/q\/([^"]+)"/)[1]
    assert.ok(page.split('href="https://www.genrank.com/ko-kr/q/'+slug+'"').length>=10)
    assert.doesNotMatch(page,/준비 중|HEADLINE_GENRANK_KEY|Bearer /)
    const image=new URL(page.match(/property="og:image" content="([^"]+)"/)[1])
    assert.equal(image.pathname,'/share-'+f.replace('.html','.png'))
    const png=await fetch(url+image.pathname)
    assert.equal(png.headers.get('content-type'),'image/png')
    const bytes=Buffer.from(await png.arrayBuffer())
    const fingerprint=bytes.toString('base64')
    assert.ok(!images.has(fingerprint))
    images.add(fingerprint)
    assert.equal(bytes.subarray(1,4).toString(),'PNG')
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],[1200,630])
  }
  assert.deepEqual(linked,new Set(files.filter(f=>/\.(html|css|js|svg)$/.test(f))))
  for (const file of files) assert.ok((await get('/'+file)).length>0,file)
  assert.deepEqual(JSON.parse(await get('/api/weeks')),{enabled:false})
  await get('/api/edition',503)
  for (const file of ['.env.local','.git/config','.cache/genrank-v1.json','server.mjs','source.mjs','README.md']) {
    await get('/'+file,404)
  }
})
