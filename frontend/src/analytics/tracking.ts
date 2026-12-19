import { AnalyticsClient, type AnalyticsEventDetails, type AnalyticsEventType } from './analyticsClient'
import { AnalyticsApi } from './analyticsApi'

const analyticsApiUrl = import.meta.env.VITE_ANALYTICS_API_URL
export const analyticsClient = new AnalyticsClient(analyticsApiUrl)
export const analyticsApi = new AnalyticsApi(analyticsApiUrl)

export function trackEvent(eventType: AnalyticsEventType, details: AnalyticsEventDetails = {}) {
  return analyticsClient.track(eventType, details)
}

export function trackRecommendationImpression(details: Required<Pick<AnalyticsEventDetails, 'article_id' | 'recommendation_id'>> & AnalyticsEventDetails) {
  return analyticsClient.trackRecommendationImpression(details)
}

export function trackRecommendationClick(details: Required<Pick<AnalyticsEventDetails, 'article_id' | 'recommendation_id'>> & AnalyticsEventDetails) {
  return analyticsClient.trackRecommendationClick(details)
}
