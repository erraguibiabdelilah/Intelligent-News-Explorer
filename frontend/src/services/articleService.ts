import { articleCategories, type Article, type ArticleCategory } from '../types/article'
import { trimTrailingSlashes } from '../utils/strings'

const env = import.meta.env ?? ({} as ImportMetaEnv)
/** `api` : l'Explorer lit le corpus AG News via le backend. Toute autre valeur : articles de démonstration. */
export const articlesMode = env.VITE_ARTICLES_PROVIDER === 'api' ? 'api' : 'demo'
const baseUrl = trimTrailingSlashes((env.VITE_ML_API_URL ?? '').trim())

export type SearchMode = 'all-words' | 'exact-phrase'

export interface ArticleQuery {
  query: string
  category: ArticleCategory | null
  mode: SearchMode
  page: number
  pageSize: number
}

export interface ArticlePage {
  total: number
  items: Article[]
}

interface ApiArticle {
  id: string
  title: string
  description: string
  category: ArticleCategory
}

const categoryImages: Record<ArticleCategory, string> = {
  World: '/images/world.svg',
  Sports: '/images/sports.svg',
  Business: '/images/business.svg',
  'Sci/Tech': '/images/technology.svg',
}

/** Recherche paginée dans le corpus (GET /api/articles). */
export async function searchCorpusArticles(query: ArticleQuery, signal?: AbortSignal): Promise<ArticlePage> {
  const params = new URLSearchParams({ page: String(query.page), page_size: String(query.pageSize) })
  if (query.query.trim()) {
    params.set('q', query.query.trim())
    params.set('mode', query.mode === 'exact-phrase' ? 'phrase' : 'all')
  }
  if (query.category) params.set('category', query.category)
  const data = await request<{ total: number; items: ApiArticle[] }>(`/api/articles?${params}`, signal)
  return { total: data.total, items: data.items.map(toArticle) }
}

/** Nombre d'articles du corpus par catégorie (pour les filtres). */
export async function getCorpusCounts(signal?: AbortSignal): Promise<Record<ArticleCategory | 'All', number>> {
  const [all, ...perCategory] = await Promise.all([
    request<{ total: number }>('/api/articles?page_size=1', signal),
    ...articleCategories.map((category) => request<{ total: number }>(`/api/articles?page_size=1&category=${encodeURIComponent(category)}`, signal)),
  ])
  const counts = { All: all.total } as Record<ArticleCategory | 'All', number>
  articleCategories.forEach((category, index) => { counts[category] = perCategory[index].total })
  return counts
}

/** Un article du corpus par identifiant (GET /api/articles/{id}), ou null s'il est introuvable. */
export async function getCorpusArticle(articleId: string, signal?: AbortSignal): Promise<Article | null> {
  try {
    return toArticle(await request<ApiArticle>(`/api/articles/${encodeURIComponent(articleId)}`, signal))
  } catch {
    return null
  }
}

/** Articles similaires (GET /api/articles/{id}/similar, TF-IDF). */
export async function getCorpusSimilarArticles(articleId: string, signal?: AbortSignal): Promise<Article[]> {
  const items = await request<ApiArticle[]>(`/api/articles/${encodeURIComponent(articleId)}/similar?top_k=6&method=tfidf`, signal)
  // Le corpus contient des doublons : on écarte l'article lui-même et les titres répétés.
  const seen = new Set<string>()
  const source = await request<ApiArticle>(`/api/articles/${encodeURIComponent(articleId)}`, signal).catch(() => null)
  if (source) seen.add(cleanText(source.title).toLowerCase())
  return items
    .filter((item) => {
      const key = cleanText(item.title).toLowerCase()
      if (item.id === articleId || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 4)
    .map(toArticle)
}

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${baseUrl}${path}`, { headers: { Accept: 'application/json' }, signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new Error('Le service des articles est indisponible. Vérifiez que le backend est démarré.')
  }
  if (!response.ok) throw new Error(`Le service des articles a répondu avec le statut ${response.status}.`)
  return await response.json() as T
}

/** Convertit un article AG News : texte nettoyé, source tirée du texte, ni date ni image propre. */
export function toArticle(item: ApiArticle): Article {
  const rawTitle = cleanText(item.title)
  const titleSource = trailingParenthesis(rawTitle)
  const { source, text } = extractSource(titleSource?.inner ?? null, cleanText(item.description))
  const words = text.split(/\s+/).filter(Boolean).length
  return {
    id: item.id,
    title: titleSource ? rawTitle.slice(0, titleSource.start).trim() : rawTitle,
    summary: text,
    category: item.category,
    publishedAt: '',
    imageUrl: categoryImages[item.category],
    imageAlt: `Illustration de la catégorie ${item.category}`,
    source,
    readTime: Math.max(1, Math.round(words / 200)),
  }
}

function cleanText(value: string): string {
  return value
    .replace(/\\+/g, ' ')
    .replace(/&lt;.*?&gt;/g, ' ')
    .replace(/&?#36;/g, '$')
    .replace(/&?#39;/g, '’')
    .replace(/&?quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

/** « Reuters - … », « LONDON (Reuters) - … », « AP - … » : l'agence est retirée du texte et sert de source. */
function extractSource(titleSource: string | null, description: string): { source: string; text: string } {
  const separator = [' -- ', ' - '].map((value) => ({ value, index: description.indexOf(value) }))
    .find(({ index }) => index >= 2 && index <= 60)
  if (separator) {
    const lead = description.slice(0, separator.index).trim()
    if (!lead.includes('-')) {
      const agency = trailingParenthesis(lead)?.inner ?? (lead.split(' ').length <= 3 ? lead : null)
      if (agency) return { source: titleSource ?? agency, text: description.slice(separator.index + separator.value.length).trim() }
    }
  }
  return { source: titleSource ?? 'AG News', text: description }
}

/** « Titre (Reuters) » : renvoie « Reuters » et la position de la parenthèse, sans expression régulière. */
function trailingParenthesis(value: string): { inner: string; start: number } | null {
  const trimmed = value.trimEnd()
  if (!trimmed.endsWith(')')) return null
  const start = trimmed.lastIndexOf('(')
  const inner = start >= 0 ? trimmed.slice(start + 1, -1).trim() : ''
  if (start < 0 || inner.length < 2 || inner.length > 40 || inner.includes('(')) return null
  return { inner, start }
}
