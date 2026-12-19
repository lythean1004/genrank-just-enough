import { makeServer } from './adapter.mjs'
import { options, loadGenRankKey } from './source.mjs'
import { openCache } from './cache.mjs'

const port = Number(process.env.PORT || 4311)
const host = process.env.HOST || '127.0.0.1'
const { key, notice } = await loadGenRankKey(process.env)
if (notice) console.warn(notice)
function onQuota({minute, day, month}) {
  const left = item => (item.remaining ?? '?') + '/' + (item.limit ?? '?')
  console.log('GenRank 잔여량 · 분 ' + left(minute) + ' · 일 ' + left(day) + ' · 월 ' + left(month))
}
const storage = key ? await openCache() : {}
makeServer({ ...options, key, onQuota, ...storage }).listen(port, host, () => {
  console.log('딱 그만큼만  http://' + host + ':' + port)
})
