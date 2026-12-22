import { trimTrailingSlashes } from '../utils/strings'

export type AnalyticsContentMode = 'demo' | 'real' | 'mixed' | 'unknown'

export interface AnalyticsPeriod {
  start_date: string | null
  end_date: string | null
}

export interface AnalyticsOverview extends AnalyticsPeriod {
  recorded_events: number
  visits: number
  article_views: number
  searches: number
  distinct_sessions: number
}

export interface PopularArticle {
  article_id: string
  views: number
  content_mode: AnalyticsContentMode
}

export interface PopularCategory {
  category_id: 'World' | 'Sports' | 'Business' | 'Sci/Tech'
  clicks: number
}

export interface RecommendationArticleCTR {
  article_id: string
  impressions: number
  clicks: number
  ctr_percent: number
  content_mode: AnalyticsContentMode
}

export interface RecommendationMetrics extends AnalyticsPeriod {
  impressions: number
  clicks: number
  ctr_percent: number
  by_article: RecommendationArticleCTR[]
}

export interface AgentFeedbackMetrics extends AnalyticsPeriod {
  useful: number
  not_useful: number
  total: number
  satisfaction_percent: number
}

export interface AnalyticsDashboardData {
  overview: AnalyticsOverview
  popularArticles: PopularArticle[]
  popularCategories: PopularCategory[]
  recommendations: RecommendationMetrics
}

export interface AnalyticsDateRange {
  startDate?: string
  endDate?: string
}

export class AnalyticsApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'AnalyticsApiError'
    this.status = status
  }
}

export class AnalyticsApi {
  private readonly baseUrl: string | null
  private readonly fetcher: typeof fetch

  constructor(baseUrl?: string, fetcher: typeof fetch = globalThis.fetch.bind(globalThis)) {
    const normalizedUrl = baseUrl ? trimTrailingSlashes(baseUrl.trim()) : ''
    this.baseUrl = normalizedUrl || null
    this.fetcher = fetcher
  }

  async getDashboard(range: AnalyticsDateRange = {}): Promise<AnalyticsDashboardData> {
    if (!this.baseUrl) {
      throw new AnalyticsApiError('Le service Analytics n’est pas configuré. Définissez VITE_ANALYTICS_API_URL puis redémarrez le frontend.')
    }

    const query = new URLSearchParams()
    if (range.startDate) query.set('start_date', range.startDate)
    if (range.endDate) query.set('end_date', range.endDate)
    const suffix = query.size > 0 ? `?${query.toString()}` : ''
    const [overview, articleResponse, categoryResponse, recommendations] = await Promise.all([
      this.get<unknown>(`/api/analytics/overview${suffix}`),
      this.get<unknown>(`/api/analytics/popular-articles${suffix}`),
      this.get<unknown>(`/api/analytics/popular-categories${suffix}`),
      this.get<unknown>(`/api/analytics/recommendations${suffix}`),
    ])

    return {
      overview: parseOverview(overview),
      popularArticles: parseItems(articleResponse, isPopularArticle, 'popular-articles'),
      popularCategories: parseItems(categoryResponse, isPopularCategory, 'popular-categories'),
      recommendations: parseRecommendations(recommendations),
    }
  }

  /** Évaluations « utile / pas utile » de l'agent LLM. Facultatif : renvoie null si le service ne l'expose pas. */
  async getAgentFeedback(range: AnalyticsDateRange = {}): Promise<AgentFeedbackMetrics | null> {
    if (!this.baseUrl) return null
    const query = new URLSearchParams()
    if (range.startDate) query.set('start_date', range.startDate)
    if (range.endDate) query.set('end_date', range.endDate)
    const suffix = query.size > 0 ? `?${query.toString()}` : ''
    try {
      const value = await this.get<unknown>(`/api/analytics/agent-feedback${suffix}`)
      if (!isRecord(value)
        || !isNonNegativeInteger(value.useful) || !isNonNegativeInteger(value.not_useful)
        || !isNonNegativeInteger(value.total) || !isPercentage(value.satisfaction_percent)) return null
      return value as unknown as AgentFeedbackMetrics
    } catch {
      return null
    }
  }

  private async get<T>(path: string): Promise<T> {
    const controller = new AbortController()
    const timeout = globalThis.setTimeout(() => controller.abort(), 5000)
    try {
      const response = await this.fetcher(`${this.baseUrl}${path}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      })
      if (!response.ok) {
        throw new AnalyticsApiError(`Le service Analytics a répondu avec le statut ${response.status}.`, response.status)
      }
      try {
        return await response.json() as T
      } catch {
        throw new AnalyticsApiError('La réponse du service Analytics n’est pas un JSON valide.', response.status)
      }
    } catch (error) {
      if (error instanceof AnalyticsApiError) throw error
      throw new AnalyticsApiError('Le service Analytics est indisponible. Vérifiez qu’il est démarré puis réessayez.')
    } finally {
      globalThis.clearTimeout(timeout)
    }
  }
}

function parseOverview(value: unknown): AnalyticsOverview {
  if (!isRecord(value)
    || !isNonNegativeInteger(value.recorded_events)
    || !isNonNegativeInteger(value.visits)
    || !isNonNegativeInteger(value.article_views)
    || !isNonNegativeInteger(value.searches)
    || !isNonNegativeInteger(value.distinct_sessions)
    || !isNullableDate(value.start_date)
    || !isNullableDate(value.end_date)) {
    throw invalidResponse('overview')
  }
  return value as unknown as AnalyticsOverview
}

function parseItems<T>(value: unknown, isItem: (item: unknown) => item is T, endpoint: string): T[] {
  if (!isRecord(value) || !Array.isArray(value.items) || !value.items.every(isItem)) {
    throw invalidResponse(endpoint)
  }
  return value.items
}

function parseRecommendations(value: unknown): RecommendationMetrics {
  if (!isRecord(value)
    || !isNonNegativeInteger(value.impressions)
    || !isNonNegativeInteger(value.clicks)
    || !isPercentage(value.ctr_percent)
    || !isNullableDate(value.start_date)
    || !isNullableDate(value.end_date)
    || !Array.isArray(value.by_article)
    || !value.by_article.every(isRecommendationArticle)) {
    throw invalidResponse('recommendations')
  }
  return value as unknown as RecommendationMetrics
}

function isPopularArticle(value: unknown): value is PopularArticle {
  return isRecord(value)
    && typeof value.article_id === 'string'
    && isNonNegativeInteger(value.views)
    && isContentMode(value.content_mode)
}

function isPopularCategory(value: unknown): value is PopularCategory {
  return isRecord(value)
    && isCategory(value.category_id)
    && isNonNegativeInteger(value.clicks)
}

function isRecommendationArticle(value: unknown): value is RecommendationArticleCTR {
  return isRecord(value)
    && typeof value.article_id === 'string'
    && isNonNegativeInteger(value.impressions)
    && isNonNegativeInteger(value.clicks)
    && isPercentage(value.ctr_percent)
    && isContentMode(value.content_mode)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function isPercentage(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
}

function isNullableDate(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value))
}

function isContentMode(value: unknown): value is AnalyticsContentMode {
  return value === 'demo' || value === 'real' || value === 'mixed' || value === 'unknown'
}

function isCategory(value: unknown): value is PopularCategory['category_id'] {
  return value === 'World' || value === 'Sports' || value === 'Business' || value === 'Sci/Tech'
}

function invalidResponse(endpoint: string) {
  return new AnalyticsApiError(`Le service Analytics a renvoyé des données invalides pour ${endpoint}.`)
}
