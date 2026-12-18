const {test} = require('node:test')
const assert = require('node:assert/strict')
const { tally, check, evaluate, compose, catalog } = require('../public/logic.js')
test('참·거짓·미상 조합 1,093개에서 전원 일치와 판독분 일치를 구분한다', () => {
  const states = { all:0, none:0, partial:0, counter:0 }
  function visit(values) {
    const v = tally(values)
    assert.equal(v.yes + v.no + v.unknown, values.length)
    assert.equal(v.state === 'all', values.length > 0 && values.every(x => x === true))
    states[v.state]++
    if (values.length < 6) for(const x of [true,false,null]) visit([...values,x])
  }
  visit([])
  assert.deepEqual(states,{all:6, counter:966, partial:114, none:7})
})
const a = {id:'a',name:'축제',rank:1}, b = {id:'b',name:'행사',rank:1}
function inspect(entities, domains) {return check({entities,domains},'a','x.example')}
test('원순번이 비거나 첫 칸이 중복이면 첫 언급을 판단하지 않는다', () => {
  assert.equal(inspect([{...a,rank:2}]).first, null)
  assert.equal(inspect([a,b]).first,null)
  assert.equal(inspect([b,{...a,rank:2}]).first,false)
  assert.equal(inspect([a,{...b,id:''}]).any,null)
  assert.equal(inspect([]).any,null)
  assert.equal(inspect([a,a]).any,true)
})
test('도메인은 정확한 일치만 세며 비어 있음과 미상을 구분한다', () => {
  assert.equal(inspect([a],['X.example',null]).cite,true)
  assert.equal(inspect([a],['www.x.example']).cite,false)
  assert.equal(inspect([a],[null]).cite,null)
  assert.equal(inspect([a],[]).cite,false)
  assert.equal(inspect([a]).cite,null)
})
test('언급한 답변만 대상으로 할 때는 분모, 원질문, 출처를 유지한다', () => {
  const d = {slug:'example',week:'2026-12-13',question:'어디?',rows:[
    {entities:[a],domains:['x.example','x.example']},{entities:[b],domains:[]},
    {entities:[b,{...a,rank:2}],domains:[null]}, {issue:'측정 주 불일치'}]}
  const r = evaluate(d,'a','x.example','cite',true)
  assert.equal(r.result.state,'partial')
  assert.equal(r.result.total,2)
  assert.equal(r.result.yes,1)
  assert.equal(r.stats.any.unknown,1)
  assert.equal(catalog(d).items.length,2)
  const report = compose(d,'축제','x.example','cite',r)
  assert.doesNotMatch(report.sentence,/모두/)
  for (const text of [d.week,d.question,'출처: GenRank.com','/q/example','확인 불가 1개']) assert.ok(report.text.includes(text))
})
