export type AnalyticsEventType =
  | 'page_view'
  | 'article_view'
  | 'category_click'
  | 'category_view'
  | 'recommendation_impression'
  | 'recommendation_click'
  | 'search'
  | 'profile_update'
  | 'digest_generated'

export type AnalyticsCategory = 'World' | 'Sports' | 'Business' | 'Sci/Tech'

export interface AnalyticsEventDetails {
  article_id?: string
  category_id?: AnalyticsCategory
  recommendation_id?: string
  page_path?: string
  metadata?: Record<string, unknown>
}

export type TrackResult =
  | { status: 'sent' }
  | { status: 'disabled' }
  | { status: 'failed'; httpStatus?: number }

interface SessionStorageAdapter {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

interface AnalyticsClientOptions {
  storage?: SessionStorageAdapter | null
  fetcher?: typeof fetch
  timeoutMs?: number
  now?: () => Date
  createId?: () => string
}

const SESSION_STORAGE_KEY = 'intelligent-news-explorer:analytics-session'

export class AnalyticsClient {
  private readonly ingestUrl: string | null
  private readonly storage: SessionStorageAdapter | null
  private readonly fetcher: typeof fetch
  private readonly timeoutMs: number
  private readonly now: () => Date
  private readonly createId: () => string
  private sessionId: string | null = null
  private readonly impressionRequests = new Map<string, Promise<TrackResult>>()
  private readonly clickRequests = new Map<string, Promise<TrackResult>>()

  constructor(baseUrl?: string, options: AnalyticsClientOptions = {}) {
    this.ingestUrl = normalizeIngestUrl(baseUrl)
    this.storage = options.storage === undefined ? getSessionStorage() : options.storage
    this.fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis)
    this.timeoutMs = options.timeoutMs ?? 3000
    this.now = options.now ?? (() => new Date())
    this.createId = options.createId ?? createAnonymousId
  }

  getSessionId(): string {
    if (this.sessionId) return this.sessionId

    try {
      const savedId = this.storage?.getItem(SESSION_STORAGE_KEY)
      if (savedId) {
        this.sessionId = savedId
        return savedId
      }
    } catch {
      // Keep an in-memory session if browser storage is unavailable.
    }

    this.sessionId = this.createId()
    try {
      this.storage?.setItem(SESSION_STORAGE_KEY, this.sessionId)
    } catch {
      // Tracking remains best effort when storage is disabled.
    }
    return this.sessionId
  }

  track(eventType: AnalyticsEventType, details: AnalyticsEventDetails = {}): Promise<TrackResult> {
    if (!this.ingestUrl) return Promise.resolve({ status: 'disabled' })

    const payload = {
      session_id: this.getSessionId(),
      event_type: eventType,
      timestamp: this.now().toISOString(),
      ...details,
    }

    return this.send(payload)
  }

  trackRecommendationImpression(details: Required<Pick<AnalyticsEventDetails, 'article_id' | 'recommendation_id'>> & AnalyticsEventDetails): Promise<TrackResult> {
    const key = `${this.getSessionId()}:${details.recommendation_id}`
    const existing = this.impressionRequests.get(key)
    if (existing) return existing

    const request = this.track('recommendation_impression', details).then((result) => {
      if (result.status !== 'sent') this.impressionRequests.delete(key)
      return result
    })
    this.impressionRequests.set(key, request)
    return request
  }

  trackRecommendationClick(details: Required<Pick<AnalyticsEventDetails, 'article_id' | 'recommendation_id'>> & AnalyticsEventDetails): Promise<TrackResult> {
    const key = `${this.getSessionId()}:${details.recommendation_id}`
    const existing = this.clickRequests.get(key)
    if (existing) return existing

    const request = (async () => {
      const impression = await this.trackRecommendationImpression(details)
      if (impression.status !== 'sent') return impression
      return this.track('recommendation_click', details)
    })().then((result) => {
      if (result.status !== 'sent') this.clickRequests.delete(key)
      return result
    })
    this.clickRequests.set(key, request)
    return request
  }

  private async send(payload: Record<string, unknown>): Promise<TrackResult> {
    if (!this.ingestUrl) return { status: 'disabled' }

    const controller = new AbortController()
    const timeout = globalThis.setTimeout(() => controller.abort(), this.timeoutMs)

    try {
      const response = await this.fetcher(this.ingestUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
        signal: controller.signal,
      })
      return response.ok ? { status: 'sent' } : { status: 'failed', httpStatus: response.status }
    } catch {
      return { status: 'failed' }
    } finally {
      globalThis.clearTimeout(timeout)
    }
  }
}

function normalizeIngestUrl(baseUrl?: string) {
  const normalizedBase = baseUrl?.trim().replace(/\/+$/, '')
  return normalizedBase ? `${normalizedBase}/api/analytics/events` : null
}

function getSessionStorage(): SessionStorageAdapter | null {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null
  }
}

function createAnonymousId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  return `session-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}
