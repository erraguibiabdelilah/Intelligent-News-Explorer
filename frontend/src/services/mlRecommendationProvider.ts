import type { ArticleCategory } from '../types/article'
import { trimTrailingSlashes } from '../utils/strings'

export interface MlArticle {
  id: string
  title: string
  description: string
  category: ArticleCategory
  similarity: number
}

export interface RecommendationProvider {
  getRecommendations(interests: readonly ArticleCategory[]): Promise<MlArticle[]>
  getSimilarArticles(articleId: string): Promise<MlArticle[]>
}

export class MlProviderError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MlProviderError'
  }
}

/** Adapter for the documented local FastAPI example. Replace this provider when
 * Ibtissam's backend contract is available; the UI depends only on this interface.
 */
export class MlApiRecommendationProvider implements RecommendationProvider {
  private readonly baseUrl: string | null
  private readonly fetcher: typeof fetch

  constructor(baseUrl?: string, fetcher: typeof fetch = globalThis.fetch.bind(globalThis)) {
    this.baseUrl = (baseUrl ? trimTrailingSlashes(baseUrl.trim()) : '') || null
    this.fetcher = fetcher
  }

  async getRecommendations(interests: readonly ArticleCategory[]): Promise<MlArticle[]> {
    if (interests.length === 0) return []
    const items = await this.request<unknown>('/api/recommendations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ interests, categories_filter: interests, top_k: 20, method: 'tfidf' }),
    })
    return parseArticles(items)
  }

  async getSimilarArticles(articleId: string): Promise<MlArticle[]> {
    const items = await this.request<unknown>(`/api/articles/${encodeURIComponent(articleId)}/similar?top_k=5&method=tfidf`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    })
    return parseArticles(items)
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    if (!this.baseUrl) {
      throw new MlProviderError('Le service ML n’est pas configuré. Définissez VITE_ML_API_URL pour activer le fournisseur ML.')
    }

    const controller = new AbortController()
    const timeout = globalThis.setTimeout(() => controller.abort(), 8000)
    try {
      const response = await this.fetcher(`${this.baseUrl}${path}`, { ...init, signal: controller.signal })
      if (!response.ok) throw new MlProviderError(`Le service ML a répondu avec le statut ${response.status}.`)
      try {
        return await response.json() as T
      } catch {
        throw new MlProviderError('Le service ML a renvoyé une réponse JSON invalide.')
      }
    } catch (error) {
      if (error instanceof MlProviderError) throw error
      throw new MlProviderError('Le service ML est indisponible. Vérifiez son démarrage puis réessayez.')
    } finally {
      globalThis.clearTimeout(timeout)
    }
  }
}

function parseArticles(value: unknown): MlArticle[] {
  if (!Array.isArray(value) || !value.every(isMlArticle)) {
    throw new MlProviderError('Le service ML a renvoyé une liste d’articles invalide.')
  }
  return value
}

function isMlArticle(value: unknown): value is MlArticle {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return typeof item.id === 'string'
    && typeof item.title === 'string'
    && typeof item.description === 'string'
    && (item.category === 'World' || item.category === 'Sports' || item.category === 'Business' || item.category === 'Sci/Tech')
    && typeof item.similarity === 'number'
    && Number.isFinite(item.similarity)
}

const frontendEnv = import.meta.env ?? ({} as ImportMetaEnv)
export const mlRecommendationProvider = new MlApiRecommendationProvider(frontendEnv.VITE_ML_API_URL)
export const recommendationProviderMode = frontendEnv.VITE_RECOMMENDATION_PROVIDER === 'ml' ? 'ml' : 'demo'
