import { demoArticles } from '../data/demoArticles'
import type { Article, ArticleCategory } from '../types/article'

export function getRecommendations(
  interests: readonly ArticleCategory[],
  excludedArticleIds: readonly string[] = [],
): Article[] {
  if (interests.length === 0) return []

  const preferredCategories = new Set(interests)
  const excludedIds = new Set(excludedArticleIds)

  return demoArticles
    .filter((article) => preferredCategories.has(article.category) && !excludedIds.has(article.id))
    .sort((first, second) => Date.parse(second.publishedAt) - Date.parse(first.publishedAt))
}

export function getSimilarArticles(articleId: string, limit = 3): Article[] {
  const selectedArticle = demoArticles.find((article) => article.id === articleId)
  if (!selectedArticle) return []

  return demoArticles
    .filter((article) => article.id !== articleId && article.category === selectedArticle.category)
    .sort((first, second) => Date.parse(second.publishedAt) - Date.parse(first.publishedAt))
    .slice(0, limit)
}
