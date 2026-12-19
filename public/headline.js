'use strict'
// Parse one explicit quantity and one recorded name or domain. No network or free-form fact checking.
const Headline = (() => {
  const clean = s => s.normalize('NFC').replace(/\s+/g, ' ').trim()
  const quotes = ['‘’','“”','""',"''",'「」','『』']
  const korean = ['한','두','세','네','다섯','여섯','일곱','여덟','아홉','열']
  const num = '(?:\\d{1,3}|' + korean.join('|') + ')'
  const amount = new RegExp('모두|전부|전원|과반수?|' + num + '\\s*(?:곳|개)')
  const ai = '(?:생성형\\s*)?(?:AI|인공지능)(?:\\s*(?:모델|서비스))?'
  const tail = '(?:이|가|에서|는|은)?$'
  const counting = new RegExp('^' + ai + '(?:가|는|에서)?\\s*(?:총\\s*)?(?:(' + num +
    ')\\s*(?:곳|개)\\s*(중에서|중|가운데|에서)?\\s*)?(' + amount.source + ')' + tail,'iu')
  const inverted = new RegExp('^(모든|전체|과반수?|' + num + '\\s*개)(?:의)?\\s*' + ai + tail,'iu')
  function number(raw) {
    const token = raw.replace(/\s*(?:곳|개)$/,'')
    return korean.includes(token) ? korean.indexOf(token)+1 : Number(token)
  }
  const ending = /(?:(가장\s*먼저|맨\s*먼저|첫\s*번째로?|첫|최초로|먼저)\s*)?(언급|인용)(?:했다|한다|합니다|했습니다|해|함|하다)?$/u
  function parse(input, catalog, total) {
    const text = clean(input)
    if (!text || text.length > 180) return {error:'제목을 1~180자로 입력하세요.'}
    const end = text.replace(/[\s.!。]+$/u,'').match(ending)
    if (!end || (end[1] && end[2] === '인용')) {
      return {error:'이름을 언급하거나 사이트를 인용한 AI 수만 확인합니다. 추천 순위·부정·범위 표현은 검토할 수 없어요.'}
    }
    const mode = end[2] === '인용' ? 'cite' : end[1] ? 'first' : 'any'
    const body = text.slice(0,end.index).replace(/[,\s]+$/, '')
    const options = mode === 'cite' ? catalog.domains.map(domain => ({domain,label:domain})) : catalog.items
    const matches = []
    for (const item of options) {
      const aliases = new Set([item.label])
      if (mode !== 'cite') {
        aliases.add(item.name)
        aliases.add(item.name.replace(/\s+\([^()]+\)$/, ''))
      }
      for (const alias of [...aliases]) {
        for (const [open,close] of quotes) aliases.add(open + alias + close)
      }
      for (const alias of aliases) {
        const label = clean(alias)
        if (!label) continue
        const at = body.toLowerCase().indexOf(label.toLowerCase())
        if (at < 0) continue
        const left = body.slice(0,at).replace(/[,\s]+$/,'')
        const right = body.slice(at + label.length).replace(/^(?:을|를|이|가|은|는)?[,\s]*/, '')
        if (left && right) continue
        const phrase = left || right
        const m = phrase.match(counting)
        const inverse = !m && phrase.match(inverted)
        if (!m && !inverse) continue
        const raw = m ? m[3] : inverse[1]
        const value = number(raw)
        const exact = Number.isInteger(value)
        if (m?.[1] && number(m[1]) !== total) return {error:'이 질문의 전체 AI는 ' + total + '곳입니다. 제목의 전체 수를 확인하세요.'}
        if (m?.[1] && !m[2] && exact) return {error:'두 숫자 사이에 ‘중’을 넣어 전체와 일치한 수를 구분하세요.'}
        if (exact && value > total) return {error:'이 질문에서는 최대 ' + total + '곳까지 검토할 수 있습니다.'}
        const choice = exact ? String(value) : raw.startsWith('과반') ? 'majority' : 'all'
        const offset = left ? phrase.lastIndexOf(raw) : text.lastIndexOf(raw)
        if (offset < 0 || text.slice(offset,offset+raw.length) !== raw) continue
        matches.push({mode,choice,id:item.id,domain:item.domain,text,raw,offset})
        break
      }
    }
    if (matches.length > 1) return {error:'같은 이름이 여러 개입니다. 목록에서 식별자가 붙은 이름을 선택해 검토하세요.'}
    if (!matches.length) {
      if (!amount.test(text) && !/모든|전체/.test(text)) return {error:'‘모두’, ‘과반’ 또는 ‘3곳’처럼 수량을 표시하세요.'}
      return {error:mode === 'cite' ? '이 주에 기록된 도메인 하나를 예시 형식으로 입력하세요.' :
        '이 주의 이름 한 개를 정확히 입력하고 예시처럼 수량과 언급 기준을 적어 주세요.'}
    }
    return matches[0]
  }
  return {parse}
})()
if (typeof module !== 'undefined') module.exports = Headline
