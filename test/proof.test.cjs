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
  assert.equal(inspect([a,{...b,id:''}]).any,true)
  assert.equal(inspect([b,{...a,id:''}]).any,null)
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

const { judge, selectionFor } = require('../public/logic.js')
const demo = require('../public/demo.js')

test('1,093가지 입력에서 미상을 참 또는 거짓으로 채운 모든 경우와 제목 판정을 비교한다', () => {
  const cases = []
  function visit(values, counts) {
    const t = tally(values)
    const choices = ['all','majority', ...Array.from({length: values.length + 1}, (_, i) => String(i))]
    for (const key of choices) {
      const answers = counts.map(n => key === 'all' ? n === values.length :
        key === 'majority' ? n * 2 > values.length : n === Number(key))
      const expected = !t.valid ? 'none' : answers.every(Boolean) ? 'accept' :
        answers.some(Boolean) ? 'uncertain' : 'reject'
      const claim = judge(t, key)
      assert.equal(claim.status, expected, JSON.stringify({values,key}))
      assert.equal(claim.upper, Math.max(...counts))
    }
    cases.push(values)
    if (values.length < 6) {
      const plus = counts.map(n => n + 1)
      visit([...values, true], plus)
      visit([...values, false], counts)
      visit([...values, null], [...counts, ...plus])
    }
  }
  visit([], [0])
  assert.equal(cases.length, 1093)
})

function sample(slug, week, mode, within, choice, id = slug + '0') {
  const data = demo.edition(slug, demo.dates[week])
  const {items, domains} = catalog(data)
  const r = evaluate(data, id, domains[0], mode, within)
  return compose(data, items.find(e => e.id === id).label, domains[0], mode, r, choice)
}

test('가상 축제에서 첫 언급과 언급을 구분하고 교정문과 반례를 함께 내보낸다', () => {
  const first = sample('fest', 0, 'first', false, 'all')
  assert.equal(first.sentence, 'AI 6곳 중 1곳이 ‘노을빛 축제’를 가장 먼저 언급했다.')
  assert.equal(first.proof.row.name, 'AI B')
  for (const s of ['가상 예시','예시 주 2026-12-13','반례 한 건','숲속 라이브','두 번째는 ‘노을빛 축제’',first.decision,first.rationale]) {
    assert.ok(first.text.includes(s), s)
  }
  assert.equal(sample('fest', 0, 'first', false, '3').claim.status, 'reject')
  const any = sample('fest', 0, 'any', false, '3')
  assert.equal(any.claim.status, 'accept')
  assert.match(any.sentence, /6곳 중 3곳/)
  assert.doesNotMatch(any.text, /반례/)
  assert.equal(sample('fest', 0, 'any', false, 'majority').claim.status, 'reject')
  assert.equal(sample('story', 0, 'first', false, 'all').claim.status, 'accept')
})

test('미상이 있으면 과반 기준은 전체를 쓰고 교정문에는 판독 가능한 수만 쓴다', () => {
  const earlier = sample('tv', 1, 'any', false, 'majority')
  assert.equal(earlier.claim.status, 'uncertain')
  assert.equal(earlier.claim.threshold, 4)
  assert.equal(earlier.claim.range, '3~4곳')
  assert.match(earlier.sentence, /판독 가능한 AI 5곳 중 3곳/)
  assert.match(earlier.text, /확인 불가 1곳/)
  assert.match(earlier.text, /3~4곳/)
  assert.equal(sample('tv', 0, 'any', false, 'majority').claim.status, 'accept')
  assert.equal(sample('tv', 0, 'any', false, '4').claim.status, 'uncertain')
  assert.equal(sample('tv', 0, 'any', false, '3').claim.status, 'reject')
})

test('언급 확인 답변만 고르면 과반 기준과 단위도 그 범위에 맞추고 범위를 넘는 수는 초기화한다', () => {
  const r = sample('fest', 0, 'cite', true, 'majority')
  assert.equal(r.claim.threshold, 2)
  assert.equal(r.claim.status, 'accept')
  assert.match(r.sentence,/답변 3개 중 2개/)
  assert.match(r.text,/특정 이름을 뒷받침/)
  assert.equal(sample('fest', 0, 'cite', true, '4').claim.key, 'all')
  assert.equal(sample('fest', 0, 'cite', true, '0').claim.status, 'reject')
  assert.equal(sample('fest', 0, 'cite', true, '2').claim.label, '2개')
  assert.equal(sample('fest', 0, 'cite', false, '2').claim.status, 'uncertain')
})

test('주 이동 시 선택을 유지하고 같은 이름의 다른 ID나 빠진 사이트를 알린다', () => {
  const prev = {id:'fest2', domain:'news.example', mode:'cite', within:true, choice:'2'}
  const next = selectionFor(catalog(demo.edition('fest',demo.dates[1])), prev)
  assert.deepEqual(next, {...prev, notices:[]})
  const changed = selectionFor({items:[{id:'renamed',label:'숲속 라이브'}],domains:[]}, prev)
  assert.equal(changed.notices.length, 2)
  assert.equal(changed.mode,'first')
  assert.equal(changed.within,false)
  assert.equal(changed.id,'renamed')
  assert.equal(selectionFor({items:[],domains:['news.example']},prev).mode,'cite')
  assert.equal(selectionFor({items:[a,b],domains:[]}, {id:'b',mode:'any',choice:'0'}).choice,'0')
})

test('도메인은 대소문자와 반복을 정리하고 영문 이름과 긴 질문, 출처 링크를 보존한다', () => {
  const name = 'Sky & River TV'
  const d = {slug:'example-' + 'very-long-'.repeat(20), week:'2026-12-13', question:'어디에서 '.repeat(45) + '볼까?',
    rows:[{name:'AI A',entities:[{...a,name}],domains:['X.example','x.example']}]}
  assert.deepEqual(catalog(d).domains, ['x.example'])
  const r = compose(d,name,'x.example','first',evaluate(d,'a','x.example','first',false))
  assert.match(r.sentence,/‘Sky & River TV’ 이름이 가장 먼저 나왔다/)
  assert.ok(r.text.includes(d.question))
  assert.ok(r.text.endsWith('/q/'+d.slug))
})

test('긴 이름·질문·링크가 줄을 넘어가도 카드에 교정 근거와 출처를 끝까지 넣는다', () => {
  const {layout} = require('../public/card.js')
  const base = sample('fest',0,'first',false,'all')
  const long = {
    ...base, question:'구름 위의 페스티벌은 '.repeat(16) + '어디인가요?',
    sentence:'이름이 긴 사례 ' + 'A\u0301'.repeat(80) + ' Live',
    link:'https://www.genrank.com/ko-kr/q/' + 'festival-'.repeat(20),
    source:'출처: GenRank.com',
  }
  const measure = (s,font) => [...s].length * parseInt(font.split(' ')[1],10)
  const plan = layout(long,measure)
  assert.ok(plan.height > layout(base,measure).height)
  for (const {text, y, font} of plan.lines) {
    assert.ok(measure(text,font) <= plan.width - 128)
    assert.ok(y > 0 && y < plan.height)
    assert.doesNotMatch(text,/^\u0301/)
  }
  const joined = plan.lines.map(l=>l.text).join('').replaceAll(/\s/g,'')
  for (const k of ['question','sentence','detail','decision','rationale','source','link']) {
    assert.ok(joined.includes(long[k].replaceAll(/\s/g,'')), k)
  }
})

test('판독할 수 없는 첫 순번은 일치 수 0으로 확정하지 않는다', () => {
  const d = {demo:true,week:'2026-12-13',question:'어디?',rows:[{name:'AI X',entities:[{...a,rank:2}]}]}
  const r = evaluate(d,'a','','first',false)
  assert.equal(r.result.valid,0)
  assert.equal(compose(d,'축제','','first',r,'0').claim.status,'none')
  assert.match(compose(d,'축제','','first',r).sentence,/만들지 않았습니다/)
})

test('이름 뒤 괄호 안의 분류는 유지하고 본래 이름에 맞춰 조사를 고른다', () => {
  const d = {demo:true,week:'2026-12-13',question:'어디?',rows:[{name:'AI X',entities:[a]}]}
  const r = evaluate(d,'a','','first',false)
  assert.match(compose(d,'달의 정원 (이야기)','','first',r).sentence,/‘달의 정원 \(이야기\)’을 가장 먼저/)
  assert.match(compose(d,'여름 이야기 (웹소설)','','first',r).sentence,/‘여름 이야기 \(웹소설\)’를 가장 먼저/)
})
