const test = require('node:test')
const assert = require('node:assert/strict')
const headline = require('../public/headline.js')
const proof = require('../public/logic.js')
const demo = require('../public/demo.js')
const {compare} = require('../public/compare.js')
const {layout} = require('../public/card.js')
const [latest, previous] = demo.dates

test('수량의 위치와 말줄임표가 달라도 올바른 표현만 표시한다', () => {
  const catalog = proof.catalog(demo.edition('fest',latest))
  for (const [input,raw,choice] of [
    ['AI 6곳이 모두 노을빛 축제를 언급했다.','모두','all'],
    ['6개 AI 중 4개가 ‘노을빛 축제’를 언급했다.','4개','4'],
    ['4곳의 AI가 노을빛 축제를 언급했다.','4곳','4'],
    ['AI 6곳 중 4곳이 노을빛 축제 언급…','4곳','4'],
    ['여섯 개의 생성형 AI 가운데 세 곳이 노을빛 축제를 언급했다','세 곳','3'],
    ['노을빛 축제, AI 6곳은 모두 언급','모두','all'],
    ['AI 6곳 중 6곳 노을빛 축제 언급','6곳','6'],
  ]) {
    const p = headline.parse(input,catalog,6)
    assert.deepEqual([p.mode,p.id,p.choice,p.raw],['any','fest0',choice,raw],input)
    assert.equal(p.offset,input.lastIndexOf(raw))
  }
  const invalid='AI 3곳 이상 노을빛 축제 언급'
  assert.match(headline.parse(invalid,catalog,6).error,/범위/)
  assert.equal(headline.recognize(invalid,catalog),'노을빛 축제 · 3곳')
  for (const text of ['5개 AI 중 4개가 노을빛 축제를 언급했다','AI 6곳이 4곳 노을빛 축제 언급',
    'AI 6곳이 모두 노을빛 축제를 언급하지 않았다','4곳의 AI가 물결 음악제와 노을빛 축제를 언급했다']) {
    assert.ok(headline.parse(text,catalog,6).error,text)
  }
})

test('판독한 3/5는 일치하되 전체 6곳 중 과반은 보류하며 잘못된 분모를 거절한다', () => {
  const d=demo.edition('tv',previous), catalog=proof.catalog(d)
  const read=s=>headline.parse(s,catalog,6)
  const title='판독 가능한 AI 5곳 중 3곳, ‘필름숲’ 언급'
  const p=read(title)
  assert.equal(p.readableOnly,true)
  assert.equal(p.text.slice(p.offset,p.offset+p.raw.length),'3곳')
  const evaluation=proof.evaluate(d,p.id,p.domain,p.mode,p.within)
  for (const format of ['title','body']) {
    const r=proof.compose(d,'필름숲',p.domain,p.mode,evaluation,p.choice,format,p.readableOnly)
    assert.equal(r.claim.status,'accept')
    assert.match(r.text,/전체 AI 6곳 중 가능한 수는 3~4곳입니다. 과반 판단 보류/)
    if (format==='title') assert.equal(r.sentence,title)
    assert.ok(layout(r,()=>1).lines.some(l=>l.text.includes(r.scopeNote)))
  }
  assert.equal(proof.judge(evaluation.result,'majority').status,'uncertain')
  for (const text of [title.replace('5곳','6곳'),title.replace('판독 가능한 ',''),title.replace('5곳 중 ',''),title.replace('3곳','6곳')]) {
    assert.ok(read(text).error,text)
  }
})

test('가상 두 주의 모든 단일·조건부 교정 제목은 원래의 기준과 수량으로 재검토할 수 있다', () => {
  let single=0,joint=0,partialJoint=0
  for (const week of demo.dates) for (const {slug} of demo.questions) {
    const d=demo.edition(slug,week), catalog=proof.catalog(d)
    function verify(item,domain,mode,within) {
      const rev=proof.evaluate(d,item?.id,domain,mode,within)
      if (!rev.result.valid) return
      const report=proof.compose(d,item?.label,domain,mode,rev,'all','title')
      const p=headline.parse(report.sentence,catalog,d.rows.length)
      assert.deepEqual([p.mode,p.id,p.domain,p.within,p.readableOnly],
        [mode,item?.id,domain,within,!!rev.result.unknown],report.sentence)
      assert.equal(p.text.slice(p.offset,p.offset+p.raw.length),p.raw)
      // Unknown answers preclude "all", even when each readable answer matched.
      assert.equal(p.choice,rev.result.yes===rev.result.total?'all':String(rev.result.yes))
      assert.equal(proof.judge(proof.scopeFor(rev,p.readableOnly).result,p.choice).status,'accept')
      if (!within) single++
      else {
        joint++
        if (p.readableOnly) partialJoint++
      }
    }
    for (const item of catalog.items) {
      for (const mode of ['first','any']) verify(item,undefined,mode,false)
      for (const domain of catalog.domains) verify(item,domain,'cite',true)
    }
    for (const domain of catalog.domains) verify(undefined,domain,'cite',false)
  }
  assert.equal(single,76)
  assert.ok(joint>0 && partialJoint>0)
})

test('판독 범위로 주간 비교할 때 미상 답변 수와 전체 판정을 혼동하지 않는다', () => {
  const selection={id:'tv0',mode:'any',choice:'majority',readableOnly:true}
  const pair=[demo.edition('tv',previous),demo.edition('tv',latest)]
  const r=compare(...pair,selection)
  assert.deepEqual(r.weeks.map(w=>w.claim.status),['accept','accept'])
  assert.match(r.text,/판독 범위/)
  assert.match(r.text,/대상 6곳 · 미상 1곳/)
  assert.equal(compare(...pair,{...selection,readableOnly:false}).weeks[0].claim.status,'uncertain')
})

test('호환되는 측정 방식에만 바뀐 AI, 증감과 방향을 표시한다', () => {
  const edition=(week,v)=>({...demo.edition('fest',week),methodology_version:v,demo:false})
  const review=(a,b)=>compare(edition(previous,a),edition(latest,b),{id:'fest0',mode:'first',choice:'3'})
  for (const a of ['4.2','5.0','6.8','7.0','7.1']) {
    const r=review(a,'7.1')
    assert.equal(r.restriction,'')
    assert.match(r.insight,/감소/)
    assert.ok(r.text.includes('v'+a))
  }
  for (const [a,b] of [['7.0','8.0'],['6.0','5.0'],['7.0',null],[undefined,undefined],['7..0','7.1']]) {
    const r=review(a,b)
    assert.ok(r.restriction)
    assert.equal(r.weeks.length,2)
    assert.equal(r.rows.length,0)
    assert.equal(r.insight,'')
    const card=layout(r,()=>1).lines.map(l=>l.text).join('\n')
    for (const output of [card,r.text]) {
      assert.ok(output.includes(r.restriction))
      assert.doesNotMatch(output,/증가|감소|→|바뀌었/)
      assert.ok(output.includes(previous) && output.includes(latest))
    }
  }
})
