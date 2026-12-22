import assert from 'node:assert/strict'
import test from 'node:test'
import { AnalyticsClient } from './analyticsClient.ts'

function createStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
}

function successfulFetch(requests) {
  return async (url, init) => {
    requests.push({ url, init, body: JSON.parse(init.body) })
    return new Response('{}', { status: 201 })
  }
}

test('persists and reuses one anonymous session id with ISO timestamps', async () => {
  const storage = createStorage()
  const requests = []
  const options = {
    storage,
    fetcher: successfulFetch(requests),
    now: () => new Date('2026-12-15T12:00:00.000Z'),
    createId: () => 'anonymous-session-1',
  }
  const firstClient = new AnalyticsClient('http://localhost:8000/', options)
  const firstSession = firstClient.getSessionId()
  await firstClient.track('page_view', { page_path: '/' })
  const nextClient = new AnalyticsClient('http://localhost:8000', options)
  assert.equal(nextClient.getSessionId(), firstSession)
  assert.equal(requests[0].url, 'http://localhost:8000/api/analytics/events')
  assert.equal(requests[0].body.timestamp, '2026-12-15T12:00:00.000Z')
  assert.equal(requests[0].body.session_id, firstSession)
})

test('sends every supported event using the API event names', async () => {
  const requests = []
  const client = new AnalyticsClient('http://localhost:8000', {
    storage: createStorage(), fetcher: successfulFetch(requests), createId: () => 'session-events',
  })
  const events = [
    ['page_view', { page_path: '/' }],
    ['article_view', { article_id: 'demo-1' }],
    ['category_view', { category_id: 'World' }],
    ['category_click', { category_id: 'World' }],
    ['recommendation_impression', { article_id: 'demo-1', recommendation_id: 'rec-1' }],
    ['recommendation_click', { article_id: 'demo-1', recommendation_id: 'rec-1' }],
    ['search', { metadata: { query: 'news' } }],
    ['profile_update', { metadata: { category_ids: ['World'] } }],
    ['digest_generated', { metadata: { data_mode: 'demo' } }],
    ['agent_feedback', { metadata: { rating: 'useful' } }],
  ]
  for (const [eventType, details] of events) await client.track(eventType, details)
  assert.deepEqual(requests.map(({ body }) => body.event_type), events.map(([eventType]) => eventType))
})

test('sends a recommendation impression before one matching click', async () => {
  const requests = []
  const client = new AnalyticsClient('http://localhost:8000', {
    storage: createStorage(), fetcher: successfulFetch(requests), createId: () => 'session-recommendations',
  })
  const details = { article_id: 'demo-2', recommendation_id: 'rec-2', metadata: { data_mode: 'demo' } }
  await Promise.all([client.trackRecommendationImpression(details), client.trackRecommendationClick(details)])
  await client.trackRecommendationClick(details)
  await client.track('article_view', { article_id: 'demo-2' })
  assert.deepEqual(requests.map(({ body }) => body.event_type), ['recommendation_impression', 'recommendation_click', 'article_view'])
  assert.equal(requests[0].body.recommendation_id, requests[1].body.recommendation_id)
  assert.equal(requests[0].body.article_id, requests[1].body.article_id)
  assert.equal(requests[0].body.session_id, requests[1].body.session_id)
  assert.equal(requests[1].body.session_id, requests[2].body.session_id)
})

test('reports unavailable and disabled service without throwing', async () => {
  const unavailable = new AnalyticsClient('http://localhost:8000', {
    storage: createStorage(), fetcher: async () => { throw new Error('offline') }, createId: () => 'session-offline',
  })
  const disabled = new AnalyticsClient(undefined, { storage: createStorage() })
  assert.deepEqual(await unavailable.track('page_view', { page_path: '/' }), { status: 'failed' })
  assert.deepEqual(await disabled.track('page_view', { page_path: '/' }), { status: 'disabled' })
})
