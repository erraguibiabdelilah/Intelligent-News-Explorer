import { articleCategories } from '../types/article'
import type { ArticleCategory } from '../types/article'
import type { PressReview, PressReviewCriteria } from '../types/pressReview'
import { demoArticles } from '../data/demoArticles'
import { trimTrailingSlashes } from '../utils/strings'

const env = import.meta.env ?? ({} as ImportMetaEnv)
/** `api` : revue générée par le backend (agent LLM local). Tout autre valeur : revue de démonstration. */
export const pressReviewMode = env.VITE_PRESS_REVIEW_PROVIDER === 'api' ? 'api' : 'demo'

interface ApiPressReview {
  request_id?: string
  generatedAt: string
  sections: { category: ArticleCategory; articles: { id: string; title: string; summary: string; category: ArticleCategory; source: string }[] }[]
}

/** Appelle POST /api/press-review. Les articles AG News n'ont ni date ni image : ces champs restent vides. */
async function generateApiPressReview(criteria: PressReviewCriteria): Promise<PressReview> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 180_000)
  try {
    const response = await fetch(`${trimTrailingSlashes(env.VITE_ML_API_URL ?? '')}/api/press-review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ categories: criteria.categories, articleLimit: criteria.articleLimit }),
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`Le service de revue de presse a répondu avec le statut ${response.status}.`)
    const data = await response.json() as ApiPressReview
    return {
      requestId: data.request_id,
      generatedAt: data.generatedAt,
      criteria: { ...criteria, categories: [...criteria.categories] },
      sections: data.sections.map((section) => ({
        category: section.category,
        articles: section.articles.map((article) => ({
          ...article, publishedAt: '', imageUrl: '', imageAlt: '', readTime: 0,
        })),
      })),
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error('La génération de la revue a pris trop de temps. Réessayez avec moins d’articles.')
    if (error instanceof TypeError) throw new Error('Le service de revue de presse est indisponible. Vérifiez son démarrage puis réessayez.')
    throw error
  } finally {
    window.clearTimeout(timeout)
  }
}

/** Builds a mock press review from the local sample articles when the API mode is not enabled. */
export async function generatePressReview(criteria: PressReviewCriteria): Promise<PressReview> {
  if (pressReviewMode === 'api') {
    if (criteria.categories.length === 0) throw new Error('Sélectionnez au moins une catégorie.')
    return generateApiPressReview(criteria)
  }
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
