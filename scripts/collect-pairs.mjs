import {openCache,restoreEdition} from '../cache.mjs'
import {writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import Pairs from '../public/pairs.js'
export function collectPairs(saved) {
  if(saved.scope!=='national') throw Error('전국 측정 자료 필요')
  return [['manga-best-web-novel','2026-12-20'],['entertainment-best-general-4','2026-12-13'],
    ['video-streaming-apps-ko','2026-12-20']].map(([slug,week])=>{
    const item=saved.editions.find(e=>e.value.slug===slug && e.value.week===week)
    return Pairs.project(restoreEdition(item?.value))
  })
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const records=collectPairs((await openCache()).saved)
  await writeFile(new URL('pair-notes.json',import.meta.url),JSON.stringify(records,null,2)+'\n')
}
