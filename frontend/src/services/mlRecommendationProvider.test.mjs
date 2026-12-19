import assert from 'node:assert/strict'
import test from 'node:test'
import { MlApiRecommendationProvider, MlProviderError } from './mlRecommendationProvider.ts'

const contractRow = {
  id: 'ag-news-text-id',
  title: 'Article title from the API contract',
  description: 'Article description from the API contract',
  category: 'Sci/Tech',
  similarity: 0.73,
}

test('posts recommendation inputs to the documented API example route and preserves returned IDs', async () => {
  const requests = []
  const provider = new MlApiRecommendationProvider('http://ml.test/', async (url, init) => {
    requests.push({ url, init })
    return Response.json([contractRow])
  })

  const articles = await provider.getRecommendations(['Sci/Tech'])
  assert.deepEqual(articles, [contractRow])
  assert.equal(articles[0].id, contractRow.id)
  assert.equal(requests[0].url, 'http://ml.test/api/recommendations')
  assert.equal(requests[0].init.method, 'POST')
  assert.deepEqual(JSON.parse(requests[0].init.body), {
    interests: ['Sci/Tech'], categories_filter: ['Sci/Tech'], top_k: 20, method: 'tfidf',
  })
})

test('requests similar articles using the unmodified selected article ID', async () => {
  const requests = []
  const provider = new MlApiRecommendationProvider('/ml-api', async (url, init) => {
    requests.push({ url, init })
    return Response.json([contractRow])
  })

  const articles = await provider.getSimilarArticles('AG/News 42')
  assert.equal(articles[0].id, contractRow.id)
  assert.equal(requests[0].url, '/ml-api/api/articles/AG%2FNews%2042/similar?top_k=5&method=tfidf')
  assert.equal(requests[0].init.method, 'GET')
})

test('returns no recommendations for an empty interest list without calling the API', async () => {
  let called = false
  const provider = new MlApiRecommendationProvider('/ml-api', async () => {
    called = true
    return Response.json([])
  })

  assert.deepEqual(await provider.getRecommendations([]), [])
  assert.equal(called, false)
})

test('reports missing configuration and rejects responses outside the documented row shape', async () => {
  const missingConfig = new MlApiRecommendationProvider(undefined)
  await assert.rejects(missingConfig.getSimilarArticles('ag-news-text-id'), MlProviderError)

  const invalidResponse = new MlApiRecommendationProvider('/ml-api', async () => Response.json([{ ...contractRow, id: 7 }]))
  await assert.rejects(invalidResponse.getSimilarArticles('ag-news-text-id'), MlProviderError)
})

test('turns an unavailable API into a clear ML service error', async () => {
  const unavailable = new MlApiRecommendationProvider('/ml-api', async () => { throw new TypeError('offline') })
  await assert.rejects(unavailable.getRecommendations(['World']), /Le service ML est indisponible/)
})
