import assert from 'node:assert/strict'
import P from '../public/pairs.js'

// Pin the editorial examples, derive the evidence and answers from the release.
export function lessons([books,festivals,video]) {
  const entry=(d,name)=>{
    const x=d.items.find(i=>i.name===name)
    assert.ok(x,name)
    return x
  }
  const base=(data,kind,label,left,right,swap)=>{
    const a=entry(data,left),b=entry(data,right),other=entry(data,swap)
    const m=P.measure(data,a,b),s=P.measure(data,a,other),c=P.census(data)
    const page=kind==='lead'?'index':'q-'+data.slug
    return {data,kind,label,page,a,b,other,m,s,c}
  }
  const lead=base(books,'lead','판타지 웹소설','전지적 독자 시점 (웹소설)','마존현세강림기','달빛조각사')
  const gig=base(festivals,'festival','국내 음악 페스티벌','인천 펜타포트 락 페스티벌','서울재즈페스티벌','히어로 락 페스티벌 2026 인천')
  const ott=base(video,'stream','영상 스트리밍 앱','쿠팡플레이','디즈니+','YouTube')
  const excluded=entry(books,'전지적 독자 시점 (웹소설)')
  const shortest=P.minimum(books,excluded.id)
  assert.equal(shortest?.length,4)
  const filtered={...books,items:books.items.filter(i=>i.id!==excluded.id)}
  const club=base(filtered,'novel','판타지 웹소설',...shortest.slice(0,3).map(i=>i.name))
  {
    const {m,s,c}=lead
    assert.ok(m.right===s.right && m.either===m.total && m.both===0 && s.both===1)
    Object.assign(lead,{
      title:`${m.left}곳과 ${m.right}곳을 더하면 항상 ${m.total}곳일까?`,
      prompt:`${m.left}곳과 ${m.right}곳을 더하면<br>꼭 ${m.total}곳일까요?`,
      choices:[`네, 항상 ${m.total}곳이에요`,'숫자만으론 몰라요'],correct:1,
      headline:`‘전지적 독자 시점’과 ‘마존현세강림기’ 중 하나를 언급한 AI는 ${m.either}곳. 두 작품을 함께 언급한 곳은 ${m.both}곳.`,
      verdict:`같은 ${m.left} + ${m.right}, 다른 결과. ${m.either}곳과 ${s.either}곳.`,
      detail:`‘마존현세강림기’는 ‘전지적 독자 시점’이 빠진 ${books.models.find((_,i)=>lead.b.mask & (1<<i))}에만 나왔습니다. ‘달빛조각사’는 이미 센 ${books.models.find((_,i)=>lead.other.mask & (1<<i))}에만 나와요. 그래서 더해지는 답변 수가 다릅니다.`,
      lesson:'숫자를 더하기 전에, 같은 답변을 두 번 세지 않았는지 확인하세요.',
      insight:`작품 식별자 ${books.items.length}개로 만든 ${c.pairs}쌍 중 모든 답을 담는 조합은 단 ${c.covers.length}쌍. 두 조합 모두 한 곳만 언급한 작품이 필요했습니다.`,
    })
  }
  {
    const {m,s,c}=gig
    assert.ok(m.either<m.total && s.either===m.total && c.covers.length===1)
    Object.assign(gig,{
      title:'두 축제로 여섯 답변을 담는 유일한 조합',
      prompt:'이 두 축제를 실으면<br>모든 답변을 담을까요?',
      headline:`펜타포트나 서울재즈를 언급한 AI ${m.either}곳 중 ${m.both}곳은 둘 다 언급했습니다.`,
      choices:['네, 모두 담아요','아니요, 빠져요'],correct:1,
      verdict:`${m.left} + ${m.right}인데, 단 ${m.either}곳입니다.`,
      detail:`서울재즈페스티벌을 언급한 AI ${m.right}곳 모두 펜타포트도 언급했습니다. 서울재즈 대신 ${s.right}곳이 언급한 ‘${gig.other.name}’을 넣으면 빠졌던 두 답변이 들어옵니다.`,
      insight:`서로 다른 축제 식별자 ${festivals.items.length}개를 짝지은 ${c.pairs}쌍 중 ${s.total}곳 모두에 닿는 조합은 딱 ${c.covers.length}쌍입니다.`,
      lesson:'많이 언급된 두 이름을 골라도 같은 목소리만 남을 수 있습니다.',
    })
  }
  {
    const {m,s}=ott
    assert.ok(m.left===m.right && m.both===m.left && s.either>m.either)
    Object.assign(ott,{
      title:'쿠팡플레이와 디즈니+를 언급한 AI는 같을까?',
      prompt:'두 앱을 언급한 AI가<br>정확히 같았을까요?',
      choices:['같았어요','한 곳이 달랐어요'],correct:0,
      headline:`쿠팡플레이와 디즈니+를 함께 언급한 AI는 ${m.total}곳 중 ${m.both}곳입니다.`,
      verdict:`두 앱은 ${m.both}곳이 전부 겹칩니다.`,
      detail:`둘 다 빠진 답변은 ${video.models.find((_,i)=>!((ott.a.mask|ott.b.mask)&(1<<i)))}입니다. 언급 수가 더 작은 YouTube로 바꾸면 이 답변까지 포함해 ${s.either}곳이 됩니다.`,
      insight:`디즈니+는 ${m.right}곳이 언급했어도 쿠팡플레이에 추가되는 답변은 ${m.either-m.left}개입니다. YouTube는 ${s.right}곳에서만 나왔지만 ${s.either-s.left}개를 더합니다.`,
      lesson:'여러 제품의 이름이 나와도 서로 독립된 근거가 더 생겼다고 단정할 수 없습니다.',
    })
  }
  {
    const {m}=club
    const max=Math.max(...filtered.items.map(i=>P.count(i.mask)))
    const single=books.models.findIndex((_,n)=>filtered.items.every(i=>!(i.mask&(1<<n))||P.count(i.mask)===1))
    assert.ok(single>=0 && 1+2*max<m.total && P.minimum(books)?.length===2)
    Object.assign(club,{
      shortest,excluded,max,
      title:'독서 모임에서 전지적 독자 시점을 빼면?',
      prompt:'‘전지적 독자 시점’을 빼도<br>두 작품으로 6곳을 담을까요?',
      choices:['네, 두 작품이면 돼요','더 필요해요'],correct:1,
      headline:`‘전지적 독자 시점’을 제외하면, 여섯 답변에서 한 작품씩 담는 데 서로 다른 작품이 최소 ${shortest.length}개 필요합니다.`,
      verdict:`두 작품에서 최소 ${shortest.length}작품으로.`,
      detail:`독서 모임에서 이미 읽은 작품을 빼면 남은 ${filtered.items.length}개는 각각 최대 ${max}곳에만 나옵니다. 특히 ${books.models[single]}의 작품은 다른 답변에 한 번도 나오지 않았습니다.`,
      insight:`세 작품으로는 최대 1 + ${max} + ${max} = ${1+2*max}곳입니다. 아래 네 작품을 고르면 중복을 빼고도 ${m.total}곳이 됩니다.`,
      lesson:'작품 하나를 빼는 편집 결정이 어떤 답변을 지우는지 살펴보세요.',
    })
  }
  return [lead,gig,ott,club]
}
