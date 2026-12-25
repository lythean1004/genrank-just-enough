'use strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { restoreEdition, methodVersion } from './cache.mjs'

const base = 'https://www.genrank.com/api/v2'
const assets = new Map([
  ['/', 'text/html'], ['/index.html', 'text/html'], ['/style.css','text/css'],
  ['/demo.js','text/javascript'], ['/logic.js','text/javascript'], ['/app.js','text/javascript'],
  ['/card.js','text/javascript'],
  ['/headline.js','text/javascript'],
  ['/desk.js','text/javascript'], ['/worksheet.js','text/javascript'],
  ['/compare.js','text/javascript'],
  ['/mark.svg','image/svg+xml'],
  ['/manuscript.js','text/javascript'], ['/paper-file.js','text/javascript'],
  ['/edition.css','text/css'],
  ['/sitemap.xml','application/xml'], ['/robots.txt','text/plain'],
  ['/fonts.txt','text/plain'], ['/numbers.woff2','font/woff2'], ['/serif.woff2','font/woff2'],
  ['/sans.woff2','font/woff2'], ['/type.css','text/css'],
  ['/practice.css','text/css'], ['/practice.js','text/javascript'], ['/pairs.js','text/javascript'],
  ...['index','pentaport','seoul-jazz','coupang-play','omniscient-reader',
    'q-entertainment-best-general-4','q-video-streaming-apps-ko','q-manga-best-web-novel'].flatMap(name=>[
    ['/'+name+'.html','text/html'], ['/share-'+name+'.png','image/png'],
  ]),
])
const problem = (status, message, retry = 0) => Object.assign(new Error(message), { status, retry, safe: true })
const absent = () => problem(404, '이 측정 주에 공개된 결과가 없습니다. 다른 측정 주를 골라 주세요.')
const invalid = () => problem(502, '기준 주나 응답 구성이 일치하지 않아 계산을 멈췄습니다.')
const sunday = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  new Date(value).getUTCDay() === 0 && new Date(value).toISOString().startsWith(value)
const clean = v => typeof v === 'string' ? v.trim() : ''

// Only these numeric counters are useful to the operator. Keep them off the public API.
export function readQuota(headers) {
  const number = name => {
    const value = headers.get(name)
    return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null
  }
  const count = prefix => ({limit:number(prefix + '-Limit'), remaining:number(prefix + '-Remaining')})
  return {
    minute: count('X-RateLimit'), day: count('X-Quota'), month: count('X-Quota-Month'),
    reset: number('X-RateLimit-Reset'),
  }
}

function resumeAt(quota, time) {
  const kst = 9 * 3600000
  const date = new Date(time + kst)
  const y = date.getUTCFullYear(), m = date.getUTCMonth()
  if (quota.month.remaining === 0) return Date.UTC(y,m+1,1) - kst
  if (quota.day.remaining === 0) return Date.UTC(y,m,date.getUTCDate()+1) - kst
  if (quota.minute.remaining === 0) return quota.reset * 1000 > time ? quota.reset * 1000 : time + 60000
  return 0
}

// One process per deployment. Keep only projected data in the cache.
const runsTTL = 6 * 3600000, editionTTL = 7 * 86400000
const editionPath = (slug, week) => '/questions/' + slug + '/results?language=ko&week=' + week
export function createReader({ key, scope, questions, project, request = fetch, now = Date.now, onQuota, saved, persist }) {
  const cache = new Map()
  const waiting = new Map()
  const recent = []
  let chain = Promise.resolve()
  let pausedUntil = 0
  let pauseStatus = 429
  const enabled = Boolean(clean(key))
  const runsPath = '/runs?language=ko&scope=' + scope + '&weeks=12'
  const start = now()
  if (enabled && saved?.scope === scope && saved.version === 1) {
    if (Number.isSafeInteger(saved.pausedUntil) && saved.pausedUntil > start && saved.pausedUntil <= start + 32 * 86400000) {
      pausedUntil = saved.pausedUntil
      pauseStatus = saved.pauseStatus === 503 ? 503 : 429
    }
    if (Array.isArray(saved.recent)) recent.push(...saved.recent.filter(t =>
      Number.isSafeInteger(t) && t > start - 60000 && t <= start).sort((a,b) => a-b).slice(-10))
    const {dates, until} = saved.weeks || {}
    if (Number.isSafeInteger(until) && until > start && until <= start + runsTTL &&
        Array.isArray(dates) && dates.length && dates.length <= 12 && dates.every(sunday) &&
        dates.every((date,i) => !i || date < dates[i-1])) {
      cache.set(runsPath, {value:{enabled, dates:[...dates], questions}, until})
    }
    if (Array.isArray(saved.editions)) for (const item of saved.editions) {
      const data = item?.value
      if (!Number.isSafeInteger(item?.until) || item.until <= start || item.until > start + editionTTL ||
          !questions.some(q => q.slug === data?.slug) || !sunday(data.week)) continue
      const value = restoreEdition(data)
      if (value) cache.set(editionPath(value.slug,value.week), {value, until:item.until})
    }
  }

  async function save() {
    const weeks = cache.get(runsPath)
    const editions = [...cache.values()].filter(item => item.value?.rows && item.until > now())
    try {
      await persist({version:1, scope, pausedUntil, pauseStatus, recent:[...recent], editions,
        weeks:weeks?.value && {dates:weeks.value.dates, until:weeks.until}})
    } catch {
      console.warn('측정값을 파일에 저장하지 못해 메모리에서만 재사용합니다.')
    }
  }

  async function get(path, lifetime, projectBody) {
    const cached = cache.get(path)
    if (cached?.until > now()) {
      if (cached.error) throw problem(cached.error.status, cached.error.message, Math.ceil((cached.until - now()) / 1000))
      return cached.value
    }
    if (waiting.has(path)) return waiting.get(path)
    const task = chain.then(async () => {
      const t = now()
      for (const [p, item] of cache) if (item.until <= t) cache.delete(p)
      while (recent.length && recent[0] <= t - 60000) recent.shift()
      if (recent.length >= 10 && recent[0] + 60000 > pausedUntil) {
        pausedUntil = recent[0] + 60000
        pauseStatus = 429
      }
      if (t < pausedUntil) throw problem(pauseStatus, pauseStatus === 503 ? '원본 서비스가 응답을 준비 중입니다.' : '조회 한도에 도달했습니다.', Math.ceil((pausedUntil - t) / 1000))
      recent.push(t)
      try {
        const res = await request(base + path, {
          headers: { Authorization: 'Bearer ' + key.trim() },
          signal: AbortSignal.timeout(9000), redirect: 'error',
        })
        const quota = readQuota(res.headers)
        onQuota?.(quota)
        const resume = resumeAt(quota, now())
        if (resume > pausedUntil) {
          pausedUntil = resume
          pauseStatus = 429
        }
        if (res.status === 401 || res.status === 403) throw problem(503, '서버의 API 인증 설정을 확인해 주세요.')
        if (res.status === 429 || res.status === 503) {
          const seconds = Number.parseInt(res.headers.get('Retry-After'), 10)
          const delay = seconds > 0 ? seconds : 60
          const retryAt = now() + delay * 1000
          if (retryAt >= pausedUntil) {
            pausedUntil = retryAt
            pauseStatus = res.status
          }
          throw problem(res.status, res.status === 429 ? '조회 한도에 도달했습니다.' : '원본 서비스가 응답을 준비 중입니다.', Math.ceil((pausedUntil - now()) / 1000))
        }
        if (res.status === 404) throw absent()
        if (!res.ok) throw invalid()
        if (res.headers.has('X-GenRank-Stale')) {
          const stamp = Date.parse(res.headers.get('X-GenRank-Stale'))
          const when = Number.isFinite(stamp) ? new Date(stamp).toISOString() + ' 기준 ' : ''
          throw problem(503, when + '이전 저장본이어서 판정을 멈췄습니다.', 60)
        }
        const data = await res.json()
        if (data?.meta?.language !== 'ko' || data.meta.scope !== scope) throw invalid()
        const value = projectBody(data)
        cache.set(path, { value, until: now() + lifetime })
        return value
      } catch (cause) {
        const error = cause?.safe ? cause : problem(502, '데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.', 20)
        if (!error.retry || ![429,503].includes(error.status)) {
          cache.set(path, { error, until: now() + (error.status === 404 ? 900000 : 20000) })
        } else if (!pausedUntil || pausedUntil <= now()) {
          cache.set(path, { error, until: now() + error.retry * 1000 })
        }
        throw error
      } finally {
        if (persist) await save()
      }
    })
    chain = task.catch(() => {})
    waiting.set(path, task)
    try { return await task } finally { waiting.delete(path) }
  }

  async function weeks() {
    if (!enabled) return { enabled: false }
    return get(runsPath, runsTTL, data => {
      if (!Array.isArray(data.runs)) throw invalid()
      const completed = data.runs.filter(r => r.status === 'completed' && r.scope === scope &&
        (r.language === 'ko' || r.language === null) && sunday(r.week_start)).map(r => r.week_start)
      const dates = [...new Set(completed)].sort().reverse().slice(0, 12)
      if (!dates.length) throw absent()
      return { enabled, dates, questions }
    })
  }

  async function edition(slug, week) {
    if (!enabled) throw problem(503, '서버에 이 작품의 API 키가 없습니다.')
    if (!questions.some(q => q.slug === slug) || !sunday(week) || !(await weeks()).dates.includes(week)) {
      throw problem(400, '목록에서 완료된 측정 주와 질문을 선택해 주세요.')
    }
    return get(editionPath(slug,week), editionTTL, d => {
      if (d.week_start === null) throw absent()
      if (d.week_start !== week || d.meta.week_start !== week || d.question?.slug !== slug ||
          !clean(d.question.text) || !Array.isArray(d.models) || !Array.isArray(d.responses) ||
          d.question.region_id !== d.meta.region_id ||
          (scope === 'national' ? d.meta.region_id !== null : d.meta.region_id !== slug.split('--')[1])) throw invalid()
      const ids = new Set(d.models.map(m => clean(m.model_id)))
      if (ids.has('') || !ids.size || ids.size !== d.models.length || ids.size > 32 ||
          d.responses.some(r => !ids.has(r.model_id))) throw invalid()
      const rows = d.models.map(m => {
        if (!clean(m.name) || !ids.has(m.model_id)) throw invalid()
        const matches = d.responses.filter(r => r.model_id === m.model_id)
        const r = matches[0]
        const issue = !r ? '응답 누락' : matches.length > 1 ? '응답 중복' :
          r.week_start !== week ? '측정 주 불일치' : r.status === 'empty' ? '빈 응답' :
            r.status !== 'ok' ? '응답 실패' : ''
        const row = { model: m.model_id, name: clean(m.name) }
        if (issue) return { ...row, issue }
        const entities = Array.isArray(r.entities) ? r.entities.map(e => ({
          id: clean(e?.id), name: clean(e?.name), rank: Number.isSafeInteger(e?.rank) && e.rank > 0 ? e.rank : null,
        })) : []
        return { ...row, ...project(entities, r) }
      })
      const version = methodVersion(d.methodology_version ?? d.meta.methodology_version)
      const conflict = d.meta.methodology_version != null && methodVersion(d.meta.methodology_version) !== version
      return { slug, week, question: clean(d.question.text), retired: d.question.status === 'retired',
        methodology_version:conflict ? null : version, rows, demo: false }
    })
  }
  return { weeks, edition }
}

export function makeServer(options) {
  const api = createReader(options)
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' blob: data:; form-action 'none'")
    const json = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    try {
      if (req.method !== 'GET') return json(405, { error: 'GET 요청만 가능합니다.' })
      const { pathname, searchParams: params } = new URL(req.url, 'http://localhost')
      if (pathname === '/api/weeks') return json(200, await api.weeks())
      if (pathname === '/api/edition') return json(200, await api.edition(params.get('slug'), params.get('week')))
      if (!assets.has(pathname)) return json(404, { error: '페이지가 없습니다.' })
      const name = pathname === '/' ? 'index.html' : pathname.slice(1)
      const body = await readFile(new URL('./public/' + name, import.meta.url))
      const type=assets.get(pathname)
      res.writeHead(200, { 'Content-Type': type.startsWith('text/') ? type+'; charset=utf-8' : type })
      res.end(body)
    } catch (e) {
      if (e.safe && e.retry) res.setHeader('Retry-After', e.retry)
      json(e.safe ? e.status : 500, { error: e.safe ? e.message : '요청을 처리할 수 없습니다.' })
    }
  })
}

// Vercel runs the two public endpoints separately, without a writable project directory.
// Share the same projection, allow lists and rate limits as the local application.
export function makeApiHandler(route, options) {
  const reader = createReader(options)
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    const send = (status, data) => {
      res.statusCode = status
      res.end(JSON.stringify(data))
    }
    if (req.method !== 'GET') return send(405, { error: 'GET 요청만 가능합니다.' })
    try {
      const params = new URL(req.url, 'https://localhost').searchParams
      const result = route === 'weeks' ? await reader.weeks() :
        await reader.edition(params.get('slug'), params.get('week'))
      // These public results contain no user input or credentials. Never cache failures.
      if (result.enabled !== false) {
        const ttl = route === 'weeks' ? 900 : 21600
        res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=' + ttl)
      }
      send(200, result)
    } catch (error) {
      if (error.safe && error.retry) res.setHeader('Retry-After', error.retry)
      send(error.safe ? error.status : 500, { error: error.safe ? error.message : '요청을 처리할 수 없습니다.' })
    }
  }
}
