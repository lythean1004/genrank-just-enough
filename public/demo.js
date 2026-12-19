'use strict'
// Fictional services, subjects and reserved domains. No production records.
const mockEditions = (() => {
  const inputs = [
    ['fest', '음악 페스티벌', '국내 음악 페스티벌을 추천해 줘', ['노을빛 축제','물결 음악제','숲속 라이브','여름 소풍','한낮의 재즈'], 'stage.example'],
    ['tv', '영상 스트리밍 앱', '휴일에 쓸 영상 스트리밍 앱은?', ['필름숲','달빛플레이','오후상영관','파도극장','상자TV'], 'film.example'],
    ['story','판타지 웹소설','처음 읽기 좋은 판타지 웹소설은?', ['달을 줍는 밤','공중 서재','작은 마법 상점','무지개 씨앗','별의 종이'], 'books.example'],
  ]
  const dates = ['2026-12-13','2026-12-06']
  const questions = inputs.map(([slug, label]) => ({ slug, label }))
  function edition(slug, week) {
    const [, , question, names, domain] = inputs.find(d => d[0] === slug)
    const orders = slug === 'story' ? [[0,1],[0,2],[0,3],[0,4],[0,3],[0,2]] :
      slug === 'tv' ? [[0,1],[0,3],[2,0],week === dates[0] ? [3,0] : [3,2],[1,4],[0,3]] :
      week === dates[0] ? [[0,1],[2,0],[1,4],[3,4,0],[4,3],[2,1]] : [[0,2],[0,1],[4,0],[0,3],[0,4],[0,1]]
    const rows = orders.map((order, i) => ({
      model: String(i), name: 'AI ' + 'ABCDEF'[i],
      entities: order.map((j, k) => ({ id: slug + j, name: names[j], rank: k + 1 })),
      domains: [[domain, domain], ['news.example'], [], [domain], [null], ['daily.example']][i],
      issue: slug === 'tv' && i === 5 ? '응답 실패' : '',
    }))
    return { slug, question, week, rows, demo: true }
  }
  return { dates, questions, edition }
})()
if (typeof module !== 'undefined') module.exports = mockEditions
