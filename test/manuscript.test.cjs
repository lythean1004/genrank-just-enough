const {test}=require('node:test')
const assert=require('node:assert/strict')
const M=require('../public/manuscript.js')
const D=require('../public/demo.js')
const W=require('../public/compare.js')
const d=D.edition('fest',D.dates[0])
const title='AI 6곳 중 3곳, ‘노을빛 축제’ 첫 언급'
const line='## '+title
test('선택한 수량만 바꾸고 BOM, 혼합 개행, 들여쓰기, 본문, 끝 표식을 보존한다',()=>{
  const s='\uFEFF# 뉴스레터\r\n\r\n   '+line+' ###  \n'+title+'\r'+line+'\n'
  const result=M.review(d,s)
  assert.deepEqual(result.rows.map(r=>r.line),[3,5])
  assert.equal(result.apply([]),s)
  assert.equal(result.apply([3]),s.replace('중 3곳','중 1곳'))
  assert.equal(result.apply([5]),s.slice(0,-line.length-1)+line.replace('3곳','1곳')+'\n')
  assert.equal(M.review(d,result.apply([3,5])).rows.every(r=>r.status==='accept'),true)
})
test('숫자와 한글 수사 뒤 원래 단위와 공백을 보존한다',()=>{
  for (const [from,to] of [['3 곳','1 곳'],['세 곳','한 곳'],['세곳','한곳'],['3개','1개']]) {
    const s=line.replace('3곳',from)
    assert.equal(M.review(d,s).apply([1]),line.replace('3곳',to))
  }
})
test('들여쓴 YAML, 코드, 주석, 인용과 본문에 있는 제목은 원문 그대로 둔다',()=>{
  const s=['---','sample: |','  ---','  '+line,'---','~~~js',line,'~~~','<!--',line,'-->',
    '> '+line,'    '+line,title,line].join('\r\n')
  const r=M.review(d,s)
  assert.deepEqual(r.rows.map(x=>x.line),[15])
  assert.equal(r.apply([4,7,10,12,13,14,15]),s.slice(0,-line.length)+line.replace('3곳','1곳'))
})
test('코드 블록 중첩이나 HTML은 안전하게 중단한다',()=>{
  for (const prefix of ['- \x60\x60\x60md','1. ~~~md','  + - ~~~','<pre>']) {
    const r=M.review(d,prefix+'\n  '+line+'\n  \x60\x60\x60\n'+line)
    assert.ok(r.error)
    assert.equal(r.apply,undefined)
  }
})
test('이메일과 보류한 편집 메모를 복사하지 않는다',()=>{
  const s='# Email private@example.invalid\n# AI 취재 메모 비공개\n'+line
  const result=M.review(d,s)
  assert.deepEqual(result.rows.map(r=>r.line),[2,3])
  const memo=M.memo(result.rows,new Set([3]))
  assert.doesNotMatch(memo,/private|비공개|취재 메모/)
  assert.match(memo,/2행 · 판단 보류/)
  assert.match(memo,/3행 · 3곳 → 1곳/)
  assert.equal(result.apply([1,2]),s)
})
test('크기와 개수 제한, 긴 공백, 분모 오류, 범위와 불확실한 값을 보류한다',()=>{
  for (const text of [line.repeat(5000),(line+'\n').repeat(33),'\0'+line,'본문만 있음'])
    assert.ok(M.review(d,text).error)
  const titleLines=['# AI'+' '.repeat(30000)+'예시',line.replace('6곳','7곳'),line.replace('3곳','3곳 이상')].join('\n')
  const r=M.review(d,titleLines)
  assert.ok(r.rows.every(row=>row.status==='hold'))
  assert.equal(r.apply([1,2,3]),titleLines)
  const missing=structuredClone(d)
  missing.rows[1].issue='응답 실패'
  assert.equal(M.review(missing,line).apply([1]),line)
})
test('수량이 맞아도 같은 모델 사이에서 근거가 교체된 경우 표시한다',()=>{
  const before=structuredClone(d)
  before.week=D.dates[1]
  const [a,b]=before.rows
  ;[a.entities,b.entities]=[b.entities,a.entities]
  const s=line.replace('3곳','1곳')
  const r=M.review(d,s,before)
  assert.equal(r.rows[0].status,'changed')
  assert.match(r.rows[0].reason,/AI B.*AI A/)
  assert.equal(r.apply([1]),s)
  before.rows[0].model='new'
  assert.equal(M.review(d,s,before).rows[0].status,'accept')
  assert.equal(W.turnover([{paired:false,changed:false}]),'')
})
test('자동 발견은 동일 구성과 이름, 판독이 가능한 두 주에 한정된다',()=>{
  const before=structuredClone(d)
  before.week=D.dates[1]
  const [a,b]=before.rows
  ;[a.entities,b.entities]=[b.entities,a.entities]
  const {matches:notes,checked,held}=W.replacements(before,d)
  assert.equal(checked,5)
  assert.equal(held,0)
  const item=notes.find(n=>n.label==='노을빛 축제')
  assert.equal(item,undefined)
  const match=notes.find(n=>n.label==='숲속 라이브')
  assert.deepEqual(match.out,['AI A'])
  assert.deepEqual(match.added,['AI B'])
  assert.equal(W.replacements(d,before),null)
  assert.equal(W.replacements({...before,question:'다름'},d),null)
  assert.equal(W.replacements({...before,rows:before.rows.slice(1)},d),null)
  const incomplete=structuredClone(before)
  incomplete.rows[3].issue='응답 실패'
  assert.deepEqual(W.replacements(incomplete,d),{checked:0,held:5,matches:[]})
  for (const row of before.rows) for (const e of row.entities) e.name+=' NEW'
  assert.deepEqual(W.replacements(before,d),{checked:0,held:0,matches:[]})
})
test('실측 기록 예제는 수량 교정·근거 교체·불확실성의 판정을 구분한다',()=>{
  const notes=require('../scripts/edition-notes.json')
  assert.equal(notes.length,4)
  for (const r of notes) {
    assert.equal(r.evidence.length,r.total)
    const {source,rows}=r.sample
    assert.ok(rows.some(row=>row.focus))
    assert.equal(M.apply(source,rows,[]),source)
    const fixed=M.apply(source,rows,rows.map(row=>row.line))
    if (!r.missing) assert.ok(fixed.includes(r.sentence))
    else assert.ok(fixed.includes(r.draft))
    for (const [i,week] of ['from','to'].entries()) {
      const first=r.evidence.filter(e=>e[week]==='첫 번째').length
      assert.equal(first,r.first[i])
      assert.equal(r.evidence.filter(e=>e[week]!=='미언급').length,r.any[i])
    }
  }
  assert.equal(notes[2].sample.rows[0].status,'changed')
  assert.equal(notes[3].sample.rows[0].focus,undefined)
})
