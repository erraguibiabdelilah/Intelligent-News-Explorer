import type { Article } from './article'
import type { ArticleCategory } from './article'

export interface PressReviewCriteria {
  categories: ArticleCategory[]
  dateFrom?: string
  dateTo?: string
  articleLimit: number
}

export interface PressReviewSection {
  category: ArticleCategory
  articles: Article[]
}

export interface PressReview {
  /** Identifiant de l'exécution de l'agent (mode API) : relie l'évaluation de l'utilisateur au journal de l'agent. */
  requestId?: string
  generatedAt: string
  criteria: PressReviewCriteria
  sections: PressReviewSection[]
}
