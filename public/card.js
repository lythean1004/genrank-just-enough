'use strict'
const ProofCard = (() => {
  const width = 1200, padding = 64, available = width - 2 * padding
  const ink = '#172435', accent = '#c53323', muted = '#485969'

  // Keep a word together when it fits. Very long links and names can wrap
  // inside a word but never in the middle of a grapheme.
  function wrap(text, measure) {
    const lines = []
    let line = ''
    function append(part) {
      if (line && measure(line + part) > available) {
        lines.push(line.trimEnd())
        line = ''
      }
      line += part
    }
    for (const word of text.match(/\S+\s*/g) || []) {
      if (measure(word) <= available) append(word)
      else {
        const segments = new Intl.Segmenter('ko', {granularity:'grapheme'}).segment(word)
        for (const {segment} of segments) append(segment)
      }
    }
    if (line.trim()) lines.push(line.trimEnd())
    return lines
  }

  function layout(report, measure) {
    const lines = []
    let y = padding
    function block(text, size, weight, color, gap) {
      if (!text) return
      const font = weight + ' ' + size + 'px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
      for (const line of wrap(text, s => measure(s, font))) {
        lines.push({text:line, y, font, color})
        y += Math.ceil(size * 1.4)
      }
      y += gap
    }
    const verdictColor = {accept:'#176c55', reject:accent, uncertain:'#82530d'}
    block('딱 그만큼만', 46, 800, ink, 30)
    const period = report.weeks ? (report.link ? '측정 주 비교' : '가상 예시 · 측정 주 비교') : report.date
    block(period, 38, 650, report.link ? '#0b7060' : '#995406', 4)
    block('“' + report.question + '”', 44, 500, muted, 32)
    let divider, panelEnd
    if (report.items) {
      divider=y
      y+=24
      block(report.summary,46,800,ink,8)
      block(report.origin,34,600,muted,6)
      panelEnd=y+14
      y=panelEnd+30
      for (const item of report.items) {
        block(item.label,39,750,verdictColor[item.status] || '#82530d',6)
        block(item.sentence,46,750,ink,6)
        block(item.detail,35,500,muted,34)
      }
    } else if (report.weeks) {
      block(report.scope, 54, 800, ink, 14)
      block(report.alias, 36, 500, muted, 12)
      divider = y
      y += 32
      for (const w of report.weeks) {
        block(w.date + '    ' + w.count + '    ' + w.claim.verdict, 50, 750, verdictColor[w.claim.status] || muted, 2)
        block(w.detail, 36, 500, muted, 22)
      }
      panelEnd = y
      y += 28
      block(report.insight, 46, 750, ink, 8)
      block(report.summary, 40, 600, ink, 24)
      report.modelLines.forEach((line,i) => block(line, 38, report.rows[i].changed ? 750 : 500,
        report.rows[i].changed ? '#096854' : muted, 6))
      y += 16
      block(report.hint, 36, 500, muted, 12)
    } else {
      block(report.sentence, 68, 800, ink, 20)
      block(report.comparison, 44, 700, '#0b7060', 12)
      block(report.detail, 40, 500, muted, 30)
      divider = y
      y += 34
      block(report.decision, 46, 700, verdictColor[report.claim.status] || muted, 10)
      block(report.rationale, 44, 600, ink, 24)
    }
    block(report.caution, 38, 500, muted, 10)
    const footer = y + 8
    y = footer + 28
    block(report.source, 40, 700, accent, 4)
    block(report.link, 34, 500, muted, 0)
    return {width, height:y + padding, divider, panelEnd:panelEnd || footer, lines}
  }

  function render(report) {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    const plan = layout(report, (s, font) => {
      ctx.font = font
      return ctx.measureText(s).width
    })
    if (plan.height > 8192) return null
    canvas.width = plan.width
    canvas.height = plan.height
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, plan.width, plan.height)
    ctx.fillStyle = accent
    ctx.fillRect(0, 0, plan.width, 14)
    ctx.fillStyle = {accept:'#e9f8f2',reject:'#fff1ec',uncertain:'#fff5e2'}[report.claim?.status] || '#f2f5f7'
    ctx.fillRect(0,plan.divider,plan.width,plan.panelEnd-plan.divider)
    ctx.save()
    ctx.translate(padding,padding)
    ctx.scale(1.18,1.18)
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.roundRect(0,0,48,48,11)
    ctx.fill()
    ctx.fillStyle = 'white'
    ctx.fill(new Path2D('M9 15h12v11l-8 9H8l7-9H9zm18 0h12v11l-8 9h-5l7-9h-6z'))
    ctx.restore()
    ctx.textBaseline = 'top'
    ctx.save()
    ctx.textAlign = 'right'
    ctx.font = '700 36px "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
    ctx.fillStyle = report.link ? muted : '#86560b'
    const kind = report.items ? '교정표' : report.weeks ? '주간 비교' : '제목 교정'
    ctx.fillText((report.link ? '실측' : '가상 예시') + '  /  ' + kind, width-padding, padding+8)
    ctx.restore()
    for (const line of plan.lines) {
      ctx.font = line.font
      ctx.fillStyle = line.color
      ctx.fillText(line.text, padding + (line === plan.lines[0] ? 76 : 0), line.y)
    }
    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  }
  return {layout, render}
})()
if (typeof module !== 'undefined') module.exports = ProofCard
