import assert from 'node:assert/strict'
import test from 'node:test'
import { AnalyticsApi, AnalyticsApiError } from './analyticsApi.ts'

function dashboardReplies() {
  return [
    { recorded_events: 3, visits: 1, article_views: 1, searches: 1, distinct_sessions: 1, start_date: null, end_date: null },
    { items: [{ article_id: 'demo-article', views: 1, content_mode: 'demo' }] },
    { items: [{ category_id: 'World', clicks: 1 }] },
    { impressions: 1, clicks: 1, ctr_percent: 100, by_article: [], start_date: null, end_date: null },
  ]
}

test('loads real dashboard endpoint data and applies date parameters consistently', async () => {
  const requests = []
  const responses = dashboardReplies()
  const api = new AnalyticsApi('http://localhost:8000/', async (url) => {
    requests.push(url)
    return Response.json(responses[requests.length - 1])
  })

  const result = await api.getDashboard({ startDate: '2026-12-01', endDate: '2026-12-15' })
  assert.equal(requests.length, 4)
  assert.ok(requests.every((url) => url.includes('start_date=2026-12-01') && url.includes('end_date=2026-12-15')))
  assert.equal(result.overview.recorded_events, 3)
  assert.equal(result.popularArticles[0].content_mode, 'demo')
  assert.equal(result.recommendations.ctr_percent, 100)
})

test('reports missing configuration, HTTP errors and invalid response payloads', async () => {
  const unconfigured = new AnalyticsApi(undefined)
  await assert.rejects(unconfigured.getDashboard(), AnalyticsApiError)

  const failedRequest = new AnalyticsApi('http://localhost:8000', async () => new Response('', { status: 503 }))
  await assert.rejects(failedRequest.getDashboard(), (error) => error instanceof AnalyticsApiError && error.status === 503)

  const invalidJson = new AnalyticsApi('http://localhost:8000', async () => new Response('not-json', { status: 200 }))
  await assert.rejects(invalidJson.getDashboard(), /JSON valide/)

  const invalidShape = new AnalyticsApi('http://localhost:8000', async () => Response.json({ items: 'not-an-array' }))
  await assert.rejects(invalidShape.getDashboard(), /données invalides pour overview/)

  let invalidRankingCalls = 0
  const malformedRankingApi = new AnalyticsApi('http://localhost:8000', async () => {
    const responses = dashboardReplies()
    const response = invalidRankingCalls === 1
      ? { items: [{ article_id: 3, views: -1, content_mode: 'other' }] }
      : responses[invalidRankingCalls]
    invalidRankingCalls += 1
    return Response.json(response)
  })
  await assert.rejects(malformedRankingApi.getDashboard(), /données invalides pour popular-articles/)

  const offline = new AnalyticsApi('http://localhost:8000', async () => { throw new Error('network offline') })
  await assert.rejects(offline.getDashboard(), /indisponible/)
})

test('returns zero and empty rankings when the API has no recorded interactions', async () => {
  const responses = [
    { recorded_events: 0, visits: 0, article_views: 0, searches: 0, distinct_sessions: 0, start_date: null, end_date: null },
    { items: [] },
    { items: [] },
    { impressions: 0, clicks: 0, ctr_percent: 0, by_article: [], start_date: null, end_date: null },
  ]
  let requestIndex = 0
  const api = new AnalyticsApi('http://localhost:8000', async () => Response.json(responses[requestIndex++]))
  const data = await api.getDashboard()
  assert.equal(data.overview.recorded_events, 0)
  assert.equal(data.popularArticles.length, 0)
  assert.equal(data.popularCategories.length, 0)
  assert.equal(data.recommendations.ctr_percent, 0)
})
