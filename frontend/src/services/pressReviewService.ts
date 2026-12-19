import { articleCategories } from '../types/article'
import type { ArticleCategory } from '../types/article'
import type { PressReview, PressReviewCriteria } from '../types/pressReview'
import { demoArticles } from '../data/demoArticles'

/** Builds a mock press review from the local sample articles. No LLM or API is called. */
export async function generatePressReview(criteria: PressReviewCriteria): Promise<PressReview> {
  validateCriteria(criteria)

  // Keep a short asynchronous delay so the interface can present its loading state.
  await new Promise((resolve) => window.setTimeout(resolve, 350))

  const categorySet = new Set(criteria.categories)
  const matchingArticles = demoArticles
    .filter((article) => categorySet.has(article.category))
    .filter((article) => {
      const publicationDate = article.publishedAt.slice(0, 10)
      return (!criteria.dateFrom || publicationDate >= criteria.dateFrom)
        && (!criteria.dateTo || publicationDate <= criteria.dateTo)
    })
    .sort((first, second) => Date.parse(second.publishedAt) - Date.parse(first.publishedAt))
    .slice(0, criteria.articleLimit)

  const sections = articleCategories
    .map((category) => ({
      category,
      articles: matchingArticles.filter((article) => article.category === category),
    }))
    .filter((section) => section.articles.length > 0)

  return {
    generatedAt: new Date().toISOString(),
    criteria: { ...criteria, categories: [...criteria.categories] },
    sections,
  }
}

function validateCriteria(criteria: PressReviewCriteria) {
  if (!Number.isInteger(criteria.articleLimit) || criteria.articleLimit < 1 || criteria.articleLimit > demoArticles.length) {
    throw new Error(`Le nombre d’articles doit être compris entre 1 et ${demoArticles.length}.`)
  }

  if (criteria.categories.some((category) => !articleCategories.includes(category as ArticleCategory))) {
    throw new Error('Une catégorie sélectionnée n’est pas reconnue.')
  }

  if (criteria.dateFrom && !isValidDate(criteria.dateFrom)) {
    throw new Error('La date de début n’est pas valide.')
  }

  if (criteria.dateTo && !isValidDate(criteria.dateTo)) {
    throw new Error('La date de fin n’est pas valide.')
  }

  if (criteria.dateFrom && criteria.dateTo && criteria.dateFrom > criteria.dateTo) {
    throw new Error('La période choisie est invalide : la date de début dépasse la date de fin.')
  }
}

function isValidDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00`))
}
