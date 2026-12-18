import { makeServer } from './adapter.mjs'
import { options } from './source.mjs'

const port = Number(process.env.PORT || 4311)
const host = process.env.HOST || '127.0.0.1'
makeServer({ ...options, key: process.env.HEADLINE_GENRANK_KEY }).listen(port, host, () => {
  console.log('딱 그만큼만  http://' + host + ':' + port)
})
