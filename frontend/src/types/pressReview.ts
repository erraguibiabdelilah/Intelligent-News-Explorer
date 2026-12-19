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
  generatedAt: string
  criteria: PressReviewCriteria
  sections: PressReviewSection[]
}
