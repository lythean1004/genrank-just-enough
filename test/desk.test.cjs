const test=require('node:test')
const assert=require('node:assert/strict')
const D=require('../public/desk.js')
const demo=require('../public/demo.js')
const P=require('../public/logic.js')
const H=require('../public/headline.js')
const {layout}=require('../public/card.js')
const now=demo.edition('fest',demo.dates[0])
const old=demo.edition('fest',demo.dates[1])
const tv=demo.edition('tv',demo.dates[1])
const selection={id:'fest0',domain:'stage.example'}

test('한글과 숫자, 생략 부호, 수동형, 이름이 먼저인 제목에서 수량만 교정한다',()=>{
  for (const [s,before,after] of [
    ['AI 여섯 곳 중 세 곳이 노을빛 축제를 맨 처음 언급했다.','세 곳','한 곳'],
    ['4곳의 AI가 ‘노을빛 축제’를 처음으로 언급했어요.','4곳','1곳'],
    ['6개 AI 중 4개가 ‘노을빛 축제’를 언급했다…','4개','3개'],
    ['노을빛 축제, AI 6곳 중 6곳에서 언급됐습니다.','6곳에서','3곳에서'],
    ['AI 6곳 중 5곳에서 노을빛 축제가 언급되었다.','5곳','3곳'],
    ['노을빛 축제, AI 2곳이 언급함','2곳','3곳'],
    ['노을빛 축제, AI 2곳에서 언급되었습니다.','2곳','3곳'],
    ['판독 가능한 AI 5곳 중 3곳, ‘stage.example’ 인용','3곳','2곳'],
    ['‘노을빛 축제’ 언급이 확인된 답변 3개 중 1개, ‘stage.example’ 인용','1개','2개'],
  ]) {
    const sheet=D.review(now,s)
    const [row]=sheet.rows
    const expected=s.replace(before,after)
    assert.equal(row.edit?.sentence,expected,s)
    assert.equal(row.status,'reject')
    assert.ok(row.report.text.includes(expected))
    assert.ok(layout(row.report,()=>10).lines.some(l=>l.text===expected))
    assert.deepEqual(D.recheck(now,sheet).counts,{accept:1,reject:0,hold:0})
  }
})

test('전체 집계에 미상이 있으면 숫자 하나만 바꿔 확정하지 않는다',()=>{
  const s=D.review(tv,['AI 6곳 중 3곳 필름숲 언급','AI 6곳 중 2곳 필름숲 언급',
    '판독 가능한 AI 5곳 중 2곳 필름숲 언급','AI 6곳 중 과반 필름숲 언급'].join('\n'))
  assert.deepEqual(s.counts,{accept:0,reject:2,hold:2})
  assert.equal(s.rows[1].edit,null)
  assert.match(s.rows[1].report.sentence,/판독 가능한 AI 5곳 중 3곳/)
  assert.equal(s.rows[2].edit.sentence,'판독 가능한 AI 5곳 중 3곳 필름숲 언급')
  const verified=D.recheck(tv,s)
  assert.deepEqual(verified.counts,{accept:2,reject:0,hold:2})
  for (const i of [0,3]) assert.equal(verified.rows[i].text,s.rows[i].text)
  assert.match(verified.text,/과반 판단 보류/)
})

test('서로 다른 제목을 격리하고 입력 오류·부정문은 반출하거나 자동 수정하지 않는다',()=>{
  const input=['AI 6곳 중 3곳 노을빛 축제 언급','AI 6곳 모두 물결 음악제 첫 언급',
    '미확인원고 1위라는 내용','AI 모두 노을빛 축제를 언급하지 않았다','AI 5곳 모두 한낮의 재즈 언급',
    'AI 모두 stage.example 인용','AI 3곳 이상 숲속 라이브 언급','AI 0곳 노을빛 축제 첫 언급']
  const sheet=D.review(now,input.join('\r\n\n'))
  assert.deepEqual(sheet.counts,{accept:1,reject:3,hold:4})
  assert.match(sheet.text,/가상 예시/)
  assert.doesNotMatch(sheet.text,/미확인원고|하지 않았다|3곳 이상|출처: GenRank/)
  assert.deepEqual(D.recheck(now,sheet).counts,{accept:4,reject:0,hold:4})
  assert.equal(sheet.rows[1].parsed.id,'fest1')
  assert.equal(sheet.rows[5].parsed.domain,'stage.example')
  assert.equal(sheet.rows[7].parsed.mode,'first')
  assert.equal(sheet.rows[7].number,8)
  assert.equal(D.review(now,'개인메모').text,'')
  assert.equal(D.review(now,'가'.repeat(181)).counts.hold,1)
  for (const bad of [input.concat('9행').join('\n'),' \n ','가'.repeat(4097)]) assert.ok(D.review(now,bad).error)
})

test('교정표 PNG에는 출처와 범위, 주의 문구를 남기고 보류 원문은 모두 제외한다',()=>{
  const sheet=D.review(now,['AI 3곳 노을빛 축제 가장 먼저 언급','비공개 원고 1위',
    '판독 가능한 AI 5곳 중 2곳, ‘stage.example’ 인용'].join('\n'))
  const card=D.card(sheet)
  assert.equal(card.items.length,3)
  assert.ok(card.items[0].sentence.includes('1곳'))
  assert.equal(card.items[1].sentence,undefined)
  const plan=layout(card,(s,font)=>[...s].length*parseInt(font.split(' ')[1]))
  const text=plan.lines.map(l=>l.text).join(' ')
  for (const part of ['가상 예시',now.week,'수정 1', '입력 확인','판독한 5곳','인용은 답변 단위']) assert.ok(text.includes(part),part)
  assert.doesNotMatch(JSON.stringify(card),/비공개 원고/)
  assert.ok(plan.height<8192)
  assert.equal(D.card(D.review(now,'미지원 문장')),null)
})

test('지난주 결과로 만든 제목은 실측 원고와 구분하고, 범위가 달라졌을 때 보류한다',()=>{
  const prior=D.priorTitles(old,now,selection)
  assert.match(prior.origin,/수치로 만든 예시/)
  assert.equal(prior.titles.length,3)
  assert.equal(D.review(old,prior.titles.join('\n')).counts.accept,3)
  const next=D.review(now,prior.titles.join('\n'),prior.origin)
  assert.ok(next.text.includes(prior.origin))
  assert.equal(next.rows[0].report.claim.label,'5곳')
  assert.equal(next.rows[0].report.sentence,'AI 6곳 중 1곳, ‘노을빛 축제’ 첫 언급')
  assert.equal(D.review({...now,rows:now.rows.slice(1)},prior.titles[0]).counts.hold,1)
})

test('이름이 같아도 식별자, 주, 질문 또는 측정 방식이 어긋나면 이전 제목을 생성하지 않는다',()=>{
  const live={...now,demo:false,methodology_version:'7.1'}
  const older={...old,demo:false,methodology_version:'7.0'}
  const replacement=structuredClone(older)
  for (const row of replacement.rows) for (const e of row.entities) if (e.id==='fest0') e.id='other'
  for (const before of [replacement,old,live,{...older,slug:'other'},{...older,question:'other'},
    {...older,methodology_version:null},{...older,methodology_version:'8.0'}]) {
    assert.ok(D.priorTitles(before,live,selection).error)
  }
  assert.equal(D.priorTitles(older,live,{id:'fest0',domain:'absent'}).titles.length,2)
  assert.match(D.priorTitles(older,live,selection).origin,/v7.0/)
})

test('복사한 지난 교정표의 수량과 판정은 이번 주에 다시 계산하고 보류 원문은 가져오지 않는다',()=>{
  for (const demo of [true,false]) {
    const a={...old,demo,methodology_version:'7.0'},b={...now,demo,methodology_version:'7.1'}
    const input=['AI 5곳 노을빛 축제 첫 언급','AI 1곳 노을빛 축제 언급','내부 메모'].join('\n')
    const previous=D.review(a,input)
    assert.deepEqual(previous.counts,{accept:1,reject:1,hold:1})
    const imported=D.review(b,previous.text.replaceAll('\n','\r\n').replace('일치 1','일치 9'))
    assert.deepEqual(imported.counts,{accept:0,reject:2,hold:1})
    assert.equal(imported.rows[1].parsed.choice,'6')
    assert.match(imported.rows[2].error,/보류한 줄/)
    assert.doesNotMatch(imported.text,/내부 메모|일치 9/)
    assert.equal(D.review(b,imported.text).counts.accept,2)
    assert.ok(D.review({...b,question:'다른 주제'},previous.text).error)
    assert.ok(D.review({...b,demo:!demo},previous.text).error)
    assert.ok(D.review(b,previous.text.replace('2. ','4. ')).error)
    if (!demo) {
      assert.ok(D.review({...b,methodology_version:'8.0'},previous.text).error)
      assert.ok(D.review(b,previous.text.replace('https://','https://wrong.')).error)
    }
  }
})

test('여섯 가상 측정에서 매 수량의 교정 전후를 단일 검토 결과와 대조한다',()=>{
  let checked=0
  for (const {slug} of demo.questions) for (const week of demo.dates) {
    const data=demo.edition(slug,week), catalog=P.catalog(data)
    for (const item of catalog.items) for (const mode of ['first','any']) {
      const evaluation=P.evaluate(data,item.id,'',mode,false)
      const batch=Array.from({length:7},(_,i)=>'AI 6곳 중 '+i+'곳 ‘'+item.label+'’ '+(mode==='first'?'첫 언급':'언급'))
      const result=D.review(data,batch.join('\n')), verify=D.recheck(data,result)
      for (const [i,row] of result.rows.entries()) {
        const single=P.judge(evaluation.result,String(i))
        assert.deepEqual(row.report.claim,single)
        const updated=verify.rows[i]
        if (row.status==='hold') assert.equal(updated.text,row.text)
        else assert.equal(updated.status,'accept')
        assert.equal(H.parse(updated.text,catalog,6).id,item.id)
        checked++
      }
    }
  }
  assert.equal(checked,3*2*5*2*7) // Questions, weeks, names, metrics, counts 0 through 6.
})
