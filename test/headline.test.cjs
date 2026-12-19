const test = require('node:test')
const assert = require('node:assert/strict')
const { parse } = require('../public/headline.js')
const Proof = require('../public/logic.js')
const demo = require('../public/demo.js')
const data = demo.edition('fest',demo.dates[0])
const catalog = Proof.catalog(data)

test('이름 앞뒤의 수량과 조사를 구별하고 표시할 원문을 보존한다', () => {
  for (const [title, raw, mode, choice] of [
    ['AI 6곳 모두 ‘노을빛 축제’ 첫 언급','모두','first','all'],
    ['‘노을빛 축제’, AI 6곳 중 3곳이 가장 먼저 언급','3곳','first','3'],
    ['AI 6곳 중 3곳이 노을빛 축제를 언급했다.','3곳','any','3'],
    ['3개 AI가 “노을빛 축제”를 처음이 아닌 곳에 언급했다.',null],
    ['모든 AI가 노을빛 축제를 언급했다','모든','any','all'],
    ['생성형 AI 서비스 과반수가 노을빛 축제를 언급했다','과반수','any','majority'],
    ['3개 AI가 노을빛 축제를 첫 번째로 언급했다','3개','first','3'],
    ['AI 여섯 곳 중 세 곳이 노을빛 축제를 언급했다.','세 곳','any','3'],
    ['AI 6곳 중 한 곳, ‘노을빛 축제’ 가장 먼저 언급','한 곳','first','1'],
    ['두 개의 생성형 AI가 노을빛 축제를 언급했다','두 개','any','2'],
    ['AI 6곳 중 0곳 노을빛 축제 언급','0곳','any','0'],
  ]) {
    const result = parse(title,catalog,6)
    if (!raw) { assert.ok(result.error); continue }
    assert.deepEqual([result.raw,result.mode,result.choice,result.id], [raw,mode,choice,'fest0'],title)
    assert.equal(result.text.slice(result.offset,result.offset+raw.length),raw)
  }
})

test('입력한 같은 수량이 첫 언급과 언급에서 다른 판정으로 이어진다', () => {
  for (const [verb, expected] of [['첫 언급','reject'], ['언급','accept']]) {
    const result = parse('AI 6곳 중 3곳 ‘노을빛 축제’ ' + verb,catalog,6)
    const evaluation = Proof.evaluate(data,result.id,'stage.example',result.mode,false)
    const report = Proof.compose(data,'노을빛 축제','stage.example',result.mode,evaluation,result.choice)
    assert.equal(report.claim.status,expected)
    assert.match(report.text,/첫 언급 1\/6 +· +언급 3\/6/)
  }
})

test('인용은 전체 AI 기준으로 등록된 도메인과만 연결한다', () => {
  const result = parse('AI 6곳 중 과반 ‘STAGE.example’ 인용',catalog,6)
  assert.deepEqual([result.domain,result.mode,result.choice],['stage.example','cite','majority'])
  assert.equal(result.id,undefined)
  for (const title of ['AI 모두 news.example 첫 인용','AI 3곳 stage.example 언급','AI 3곳 노을빛 축제 인용',
    'AI 2곳 https://news.example/path 인용']) assert.ok(parse(title,catalog,6).error,title)
})

test('다른 분모, 범위, 중복 주장, 추천 순위 및 알 수 없는 이름을 판정하지 않는다', () => {
  for (const title of ['', '가'.repeat(181), 'AI 5곳 중 3곳 노을빛 축제 언급', 'AI 7곳 노을빛 축제 언급',
    'AI 6곳 3곳 노을빛 축제 언급', 'AI 3곳 이상 노을빛 축제 언급', 'AI 모두 노을빛 축제 추천 1위',
    'AI 일곱 곳 노을빛 축제 언급', 'AI 한두 곳 노을빛 축제 언급', 'AI 다섯 곳 중 세 곳 노을빛 축제 언급',
    'AI 모두 노을빛 축제를 언급하지 않았다', 'AI 전부 노을빛 축제와 물결 음악제를 언급했다',
    'AI 모두 새 축제 언급', 'AI 모두 ‘노을빛 축제 언급', 'AI 100% 노을빛 축제 언급',
    'AI 3곳 노을빛 축제 언급, AI 2곳 노을빛 축제 첫 언급']) {
    assert.ok(parse(title,catalog,6).error,title)
  }
})

test('동명이나 괄호를 뺀 약칭이 겹치면 고르지 않고 이름 속 단어는 판정에 쓰지 않는다', () => {
  const items = ['첫 언급 없는 날','서울 (책)','서울 (공연)','축제','축제'].map((name,i)=>({
    id:String(i), name, label:i>=3 ? name+' · '+i : name,
  }))
  const check = title => parse(title,{items,domains:[]},6)
  assert.equal(check('AI 모두 ‘첫 언급 없는 날’ 언급').mode,'any')
  assert.ok(check('AI 모두 서울 언급').error)
  assert.ok(check('AI 모두 축제 언급').error)
  assert.equal(check('AI 모두 ‘축제 · 4’ 언급').id,'4')
  assert.equal(check('AI 2곳 서울 (책) 언급').id,'1')
})
