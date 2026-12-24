'use strict'
// Treat a draft as plain text. Preserve line endings, the BOM and everything
// outside the quantity the editor selects. Never render user Markdown as HTML.
const Manuscript = (() => {
  const desk = typeof module === 'undefined' ? Desk : require('./desk.js')
  const weeks = typeof module === 'undefined' ? WeekReview : require('./compare.js')
  const maxBytes = 256 * 1024
  function review(data,source,older) {
    if (!source || source.includes('\0') || new TextEncoder().encode(source).length > maxBytes)
      return {error:'256KB 이하의 UTF-8 마크다운 원고를 열어 주세요.'}
    const parts=source.split(/(\r\n|\r|\n)/)
    let meta=false, fence='', comment=false
    const headings=[]
    for (let i=0;i<parts.length;i+=2) {
      const line=i===0 ? parts[i].replace(/^\uFEFF/,'') : parts[i]
      if (!i && /^(---|\+\+\+)\s*$/.test(line)) {meta=line.trim(); continue}
      if (meta) {
        if (line.trimEnd()===meta || (meta==='---' && line.trimEnd()==='...')) meta=false
        continue
      }
      if (fence) {
        const close=line.match(/^ {0,3}(\x60+|~+)[ \t]*$/)?.[1]
        if (close?.[0]===fence[0] && close.length>=fence.length) fence=''
        continue
      }
      if (!comment && /^[ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)+(?:\x60{3,}|~{3,})/.test(line))
        return {error:'목록 안의 코드와 제목을 구분하기 어렵습니다. 검토할 제목만 여러 제목 검토에 넣어 주세요.'}
      const code=!comment && line.match(/^ {0,3}(\x60{3,}|~{3,})/)
      if (code) {fence=code[1]; continue}
      if (comment || line.includes('<!--')) {
        comment=line.lastIndexOf('-->')<0 || line.lastIndexOf('<!--')>line.lastIndexOf('-->')
        continue
      }
      // Refuse mixed markup instead of silently treating raw HTML content as titles.
      if (/^ {0,3}<\/?[a-z][\w:-]*(?:\s|>|\/)/i.test(line))
        return {error:'HTML 블록이 있는 원고는 자동 교정하지 않습니다. 제목만 복사해 여러 제목 검토를 이용하세요.'}
      const prefix=line.match(/^ {0,3}#{1,6}[ \t]/)
      if (!prefix || !/(?:^|[^a-z])ai(?![a-z])|인공지능|언급|인용/iu.test(line)) continue
      const long=line.length>256
      const title=long?'긴 제목':line.slice(prefix[0].length).trim().replace(/[ \t]+#+$/,'').trim()
      if (headings.length===32) return {error:'한 번에 관련 제목을 32개까지 검토합니다. 원고를 나눠 주세요.'}
      headings.push({line:i/2+1,index:i,title,long})
    }
    if (!headings.length) return {error:'검토할 제목이 없습니다. # 뒤에 공백을 두고 AI 언급이나 인용 제목을 적어 주세요.'}
    const rows=headings.map(h=>{
      if (h.long || h.title.length>180) return {...h,status:'hold',reason:'제목은 180자 이내로 검토합니다.'}
      const result=desk.review(data,h.title)
      const row=result.rows?.length===1 && result.rows[0]
      const entry={...h,status:row?.status || 'hold',reason:row?.error || result.error ||
        (row?.stats?.unknown ? row.report.proof.message : row?.report?.comparison || row?.report?.rationale) || '직접 확인하세요.'}
      if (older && row?.status==='accept' && !row.parsed.within) {
        const comparison=weeks.compare(older,data,row.parsed)
        if (comparison.rows && !comparison.alias && !comparison.restriction &&
            comparison.weeks.every(w=>w.claim.status==='accept')) {
          const change=weeks.turnover(comparison.rows)
          if (change) return {...entry,status:'changed',reason:change}
        }
      }
      if (row?.status!=='reject') return entry
      if (!row.edit || !row.parsed || row.parsed.text!==h.title)
        return {...entry,reason:entry.reason+' · 표현이나 공백을 유지하려면 직접 고쳐 주세요.'}
      const {offset,raw}=row.parsed
      const focus=row.edit.focus.replace(/\s*[곳개]$/,raw.match(/\s*[곳개]$/)[0])
      const start=parts[h.index].indexOf(h.title)+offset
      const corrected=desk.review(data,h.title.slice(0,offset)+focus+h.title.slice(offset+raw.length))
      if (parts[h.index].slice(start,start+raw.length)!==raw || corrected.rows?.[0]?.status!=='accept') return entry
      return {...entry,start,raw,offset,focus}
    })
    return {rows,apply:lines=>apply(source,rows,lines)}
  }
  function apply(source,rows,lines) {
    const parts=source.split(/(\r\n|\r|\n)/)
    const selected=new Set(lines), out=parts.slice()
    for (const row of rows) {
      if (!row.focus || !selected.has(row.line)) continue
      const {index,start,raw,focus}=row
      out[index]=parts[index].slice(0,start)+focus+parts[index].slice(start+raw.length)
    }
    return out.join('')
  }
  function memo(rows,selected) {
    return rows.map(r=>{
      const action=r.focus ? (selected.has(r.line)?r.raw+' → '+r.focus:'수정 제외') :
        ({changed:'근거 교체',accept:'수량 일치',hold:'판단 보류',reject:'직접 수정'})[r.status]
      return [r.line+'행 · '+action,r.status==='hold'?'':r.title,r.reason].filter(Boolean).join('\n')
    }).join('\n\n')
  }
  return {review,maxBytes,apply,memo}
})()
if (typeof module!=='undefined') module.exports=Manuscript
