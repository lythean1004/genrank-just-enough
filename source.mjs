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
