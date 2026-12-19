import { readFile } from 'node:fs/promises'
import { parseEnv } from 'node:util'

// The shared file is optional. Never import its contents into process.env.
export async function loadGenRankKey(env, read = readFile) {
  const direct = env.HEADLINE_GENRANK_KEY?.trim()
  if (direct) return { key: direct }
  const path = env.HEADLINE_GENRANK_ENV_FILE?.trim()
  if (!path) return { key: '' }
  try {
    const file = parseEnv(await read(path, 'utf8'))
    const key = file.HEADLINE_GENRANK_KEY?.trim() || file.GENRANK_API_KEY?.trim()
    if (key) return { key }
    return { key: '', notice: '지정한 환경 파일에 GenRank 키가 없어 가상 예시로 실행합니다.' }
  } catch {
    return { key: '', notice: '지정한 환경 파일을 읽을 수 없어 가상 예시로 실행합니다.' }
  }
}

export const options = {
  scope: 'national',
  questions: [
    { slug: 'entertainment-best-general-4', label: '국내 음악 페스티벌' },
    { slug: 'video-streaming-apps-ko', label: '영상 스트리밍 앱' },
    { slug: 'manga-best-web-novel', label: '판타지 웹소설' },
  ],
  project(entities, response) {
    const domains = Array.isArray(response.citations)
      ? response.citations.map(c => typeof c?.domain === 'string' ? c.domain.trim().toLowerCase() || null : null)
      : null
    return { entities, domains }
  },
}
