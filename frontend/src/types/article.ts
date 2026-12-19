export const articleCategories = ['World', 'Sports', 'Business', 'Sci/Tech'] as const

export type ArticleCategory = (typeof articleCategories)[number]

export interface Article {
  id: string
  title: string
  summary: string
  category: ArticleCategory
  publishedAt: string
  imageUrl: string
  imageAlt: string
  source: string
  readTime: number
}
