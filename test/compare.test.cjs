const test = require('node:test')
const assert = require('node:assert/strict')
const demo = require('../public/demo.js')
const proof = require('../public/logic.js')
const headline = require('../public/headline.js')
const {compare,previous} = require('../public/compare.js')
const [newDate,oldDate] = demo.dates
const pair = (slug = 'fest') => [demo.edition(slug,oldDate),demo.edition(slug,newDate)]
const first = {mode:'first', choice:'majority', id:'fest0', domain:'stage.example', within:false}

test('측정 주는 완료된 직전 날짜로 한정하고 빈 주를 만들어 내지 않는다', () => {
  const dates = ['2026-11-22',newDate,'2026-11-29']
  assert.equal(previous(dates,newDate),'2026-11-29')
  assert.equal(previous(dates,dates[0]),undefined)
  assert.equal(previous([],newDate),undefined)
})

test('같은 제목이 두 주에 걸쳐 과반 일치에서 수정 필요로 바뀐다', () => {
  const [old,now] = pair()
  old.rows.reverse()
  const r = compare(old,now,first)
  assert.deepEqual(r.weeks.map(w=>w.claim.status),['accept','reject'])
  assert.deepEqual(r.weeks.map(w=>w.count),['5 / 6','1 / 6'])
  assert.deepEqual(r.rows.filter(row=>row.changed).map(row=>row.name),['AI B','AI D','AI E','AI F'])
  for (const s of [oldDate,newDate,r.insight,r.summary,'가상 예시','과반','AI B  첫 번째 → 두 번째']) assert.ok(r.text.includes(s))
  assert.equal(r.link,'')
  assert.match(r.insight,/첫 언급은 5곳에서 1곳으로 감소/)
})

test('언급 수가 같아도 순서만 바뀐 상황을 설명한다', () => {
  const [old,now] = pair()
  old.rows = structuredClone(now.rows)
  old.rows[1].entities.forEach(e => {e.rank=3-e.rank})
  const r = compare(old,now,{...first,mode:'any',choice:'3'})
  assert.match(r.insight,/언급은 두 주 모두 3곳, 첫 언급은 2곳에서 1곳으로 감소/)
  assert.equal(r.rows.some(row=>row.changed),false)
  assert.ok(compare(old,now,first).rows[0].changed)
})

test('비교용 PNG는 질문, 두 날짜와 각 판정, 모델 순서, 출처와 미상 범위를 보존한다', () => {
  const {layout} = require('../public/card.js')
  const [old,now] = pair('tv')
  const r = compare(old,now,{...first,id:'tv0',mode:'any'})
  const measure = (s,font) => [...s].length * parseInt(font.split(' ')[1],10)
  const plan = layout(r,measure)
  assert.ok(plan.divider < plan.panelEnd && plan.panelEnd < plan.height)
  for (const {text,y,font} of plan.lines) {
    assert.ok(y>0 && y<plan.height)
    assert.ok(measure(text,font) <= plan.width-128)
  }
  const joined = plan.lines.map(l=>l.text).join('').replace(/\s/g,'')
  for (const key of [r.source,r.question,r.scope,r.hint,r.summary,r.insight,...r.modelLines,
    ...r.weeks.flatMap(w=>[w.date,w.count,w.claim.verdict,w.detail])]) {
    assert.ok(joined.includes(key.replace(/\s/g,'')),key)
  }
})

test('동명 다른 ID, 질문 변경, 예시와 실측 혼합, 같은 날짜의 비교를 차단한다', () => {
  const [old,now] = pair()
  for (const changes of [{slug:'other'},{demo:false},{week:newDate},{question:'다른 질문'}]) {
    assert.ok(compare({...old,...changes},now,first).error)
  }
  for (const r of old.rows) for (const e of r.entities) if (e.id === first.id) e.id='new-id'
  assert.match(compare(old,now,first).error,/식별자/)
  assert.match(compare(old,now,{...first,mode:'cite',within:true}).error,/식별자/)
  assert.ok(compare(old,now,{...first,mode:'cite'}).text)
})

test('모델이 교체되거나 인원이 줄면 공통 모델만 짝짓고 원래 주장 수를 보존한다', () => {
  const [old,now] = pair()
  old.rows[1].model = 'replacement'
  old.rows.pop()
  const r = compare(old,now,{...first,choice:'6'})
  assert.equal(r.weeks[0].claim.verdict,'대상 수 초과')
  assert.equal(r.rows.filter(row=>row.paired).length,4)
  assert.equal(r.rows.filter(row=>row.changed).length,2)
  assert.match(r.insight,/구성이 달라/)
  assert.doesNotMatch(r.insight,/증가|감소/)
})

test('실패한 답변과 불완전한 순서를 증감에서 빼고 과반을 보류한다', () => {
  const [old,now] = pair('tv')
  const r = compare(old,now,{...first,mode:'any',id:'tv0'})
  assert.deepEqual(r.weeks.map(w=>w.claim.status),['uncertain','accept'])
  assert.equal(r.rows.filter(row=>row.paired).length,5)
  assert.equal(r.rows.find(row=>row.name==='AI F').to.label,'응답 실패')
  assert.match(r.insight,/판단하지 않았습니다/)
  const [a,b] = pair()
  a.rows[0].entities[1].rank = 1
  const any = compare(a,b,{...first,mode:'any'})
  assert.equal(any.rows.find(row=>row.name==='AI A').from.label,'언급 확인')
  assert.doesNotMatch(any.insight,/감소|증가/)
})

test('언급한 답변 안의 도메인 인용은 주별로 분모가 달라지고 제외와 미상도 구분한다', () => {
  const [a,b] = pair()
  const r = compare(a,b,{...first,mode:'cite',within:true})
  assert.deepEqual(r.weeks.map(w=>w.count),['2 / 5','2 / 3'])
  assert.equal(r.rows.filter(row=>row.paired).length,3)
  assert.equal(r.rows.find(row=>row.name==='AI E').from.label,'확인 불가')
  assert.equal(r.rows.find(row=>row.name==='AI E').to.label,'미언급 · 제외')
  assert.match(r.text,/stage.example/)
  assert.match(r.text,/뒷받침/)
  assert.equal(r.insight,'')
})

test('이름이 바뀌어도 같은 ID만 비교하며 출처와 종료 상태를 전달한다', () => {
  const [old,now] = pair()
  for (const data of [old,now]) data.demo=false
  old.retired=true
  old.rows[0].entities[0].name='이전 이름'
  const r=compare(old,now,first)
  for (const s of ['이전 이름','노을빛 축제','질문 종료','출처: GenRank.com','https://www.genrank.com/ko-kr/q/fest']) assert.ok(r.text.includes(s))
  assert.doesNotMatch(r.text,/가상 예시/)
})

test('정상 자료의 교정 제목은 재입력 시 같은 이름, 수량, 기준으로 판독된다', () => {
  const data = pair()[1]
  const catalog = proof.catalog(data)
  for (const item of catalog.items) for (const mode of ['any','first']) {
    const review = proof.evaluate(data,item.id,first.domain,mode,false)
    const r = proof.compose(data,item.label,first.domain,mode,review,'all','title')
    const parsed = headline.parse(r.sentence,catalog,6)
    assert.deepEqual([parsed.id,parsed.mode,parsed.choice],[item.id,mode,String(review.result.yes)])
    assert.ok(r.text.includes(r.sentence))
  }
})

test('수량을 유지해도 되는 경우에만 다른 언급 기준을 제안하고 미상은 전체로 확대하지 않는다', () => {
  const data = pair()[1]
  const review = proof.evaluate(data,'fest0',first.domain,'first',false)
  const report = choice => proof.compose(data,'노을빛 축제',first.domain,'first',review,choice,'title')
  assert.match(report('3').alternative,/3곳/)
  assert.equal(report('1').alternative,'')
  assert.equal(report('4').alternative,'')
  const tv = pair('tv')[0]
  const result = proof.compose(tv,'필름숲','film.example','any',proof.evaluate(tv,'tv0','film.example','any',false),'majority','title')
  assert.match(result.sentence,/판독 가능한 AI 5곳 중 3곳/)
  assert.equal(result.claim.status,'uncertain')
  assert.equal(result.alternative,'')
})
