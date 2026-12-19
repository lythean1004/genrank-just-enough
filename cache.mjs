import { readFile, mkdir, writeFile, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

// The process owns this directory. It is outside public/ and excluded from Git.
export async function openCache(file = fileURLToPath(new URL('./.cache/genrank-v1.json', import.meta.url))) {
  let saved
  try {
    saved = JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('저장된 측정값을 읽지 못해 새로 조회합니다.')
  }
  async function persist(snapshot) {
    await mkdir(dirname(file), {recursive:true, mode:0o700})
    const temporary = file + '.' + process.pid + '.tmp'
    await writeFile(temporary, JSON.stringify(snapshot), {mode:0o600})
    await rename(temporary, file)
  }
  return {saved, persist}
}

export function methodVersion(value) {
  return typeof value === 'string' && /^[1-9]\d{0,3}(?:\.\d{1,4}){0,2}$/.test(value) ? value : null
}

// Rebuild a fresh projection, never forward unknown fields from a saved file.
export function restoreEdition(data) {
  const valid = v => typeof v === 'string' && v.trim() === v && v !== ''
  if (!valid(data?.question) || data.demo !== false || typeof data.retired !== 'boolean' ||
      !Array.isArray(data.rows) || !data.rows.length || data.rows.length > 32) return
  const rows = []
  for (const row of data.rows) {
    if (!valid(row?.model) || !valid(row.name) || rows.some(r => r.model === row.model)) return
    const header = {model:row.model, name:row.name}
    if (row.issue) {
      if (!['응답 누락','응답 중복','측정 주 불일치','빈 응답','응답 실패'].includes(row.issue)) return
      rows.push({...header, issue:row.issue})
      continue
    }
    const {entities, domains} = row
    if (!Array.isArray(entities) || entities.some(e => typeof e?.id !== 'string' || typeof e.name !== 'string' ||
      !(e.rank === null || (Number.isSafeInteger(e.rank) && e.rank > 0)))) return
    if (domains !== null && (!Array.isArray(domains) || domains.some(d => d !== null && !valid(d)))) return
    rows.push({...header, entities:entities.map(({id,name,rank}) => ({id,name,rank})), domains})
  }
  // Old projections discarded the version. Refresh them once without losing quota pauses.
  if (!Object.hasOwn(data,'methodology_version')) return
  return {slug:data.slug, week:data.week, question:data.question, retired:data.retired, rows, demo:false,
    methodology_version:methodVersion(data.methodology_version)}
}
