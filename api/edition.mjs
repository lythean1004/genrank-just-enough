import { makeApiHandler } from '../adapter.mjs'
import { options } from '../source.mjs'

export default makeApiHandler('edition', { ...options, key: process.env.HEADLINE_GENRANK_KEY })
