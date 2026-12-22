import { useEffect, useMemo, useRef, useState } from 'react'
import { ArticleCard } from '../components/ArticleCard'
import { ArticleDetailPanel } from '../components/ArticleDetailPanel'
import { trackEvent } from '../analytics/tracking'
import { demoArticles } from '../data/demoArticles'
import { articlesMode, getCorpusCounts, searchCorpusArticles, type ArticlePage, type SearchMode } from '../services/articleService'
import { articleCategories, type Article, type ArticleCategory } from '../types/article'

type CategoryFilter = 'All' | ArticleCategory
type ArticleSort = 'date-desc' | 'date-asc' | 'relevance'

const isCorpus = articlesMode === 'api'
const contentMode = isCorpus ? 'real' : 'demo'
const PAGE_SIZE = isCorpus ? 6 : 4
const numberFormat = new Intl.NumberFormat('fr-FR')
const todayLabel = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
}).format(new Date()).toLocaleUpperCase('fr')

const sources = [...new Set(demoArticles.map((article) => article.source))].sort((a, b) => a.localeCompare(b, 'fr'))

export function HomePage() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<CategoryFilter>('All')
  const [source, setSource] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [searchMode, setSearchMode] = useState<SearchMode>('all-words')
  const [sort, setSort] = useState<ArticleSort>('date-desc')
  const [page, setPage] = useState(1)
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const categoryViewSent = useRef(false)
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [corpusPage, setCorpusPage] = useState<ArticlePage>({ total: 0, items: [] })
  const [corpusCounts, setCorpusCounts] = useState<Record<CategoryFilter, number> | null>(null)
  const [corpusLoading, setCorpusLoading] = useState(isCorpus)
  const [corpusError, setCorpusError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedQuery(query.trim()), 350)
    return () => window.clearTimeout(timeoutId)
  }, [query])

  useEffect(() => {
    if (!isCorpus) return
    const controller = new AbortController()
    getCorpusCounts(controller.signal).then(setCorpusCounts).catch(() => undefined)
    return () => controller.abort()
  }, [reloadKey])

  useEffect(() => {
    if (!isCorpus) return
    const controller = new AbortController()
    setCorpusLoading(true)
    setCorpusError(null)
    searchCorpusArticles({ query: debouncedQuery, category: category === 'All' ? null : category, mode: searchMode, page, pageSize: PAGE_SIZE }, controller.signal)
      .then((result) => { setCorpusPage(result); setCorpusLoading(false) })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setCorpusError(error instanceof Error ? error.message : 'Le service des articles est indisponible.')
        setCorpusLoading(false)
      })
    return () => controller.abort()
  }, [category, debouncedQuery, page, searchMode, reloadKey])

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }

    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  useEffect(() => {
    if (!query.trim()) return
    const timeoutId = window.setTimeout(() => {
      void trackEvent('search', { metadata: { query: query.trim(), mode: searchMode, content_mode: contentMode } })
    }, 500)
    return () => window.clearTimeout(timeoutId)
  }, [query, searchMode])

  useEffect(() => {
    const container = document.querySelector('.category-filters')
    if (!container || categoryViewSent.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting && document.visibilityState === 'visible')) return
      categoryViewSent.current = true
      articleCategories.forEach((categoryId) => {
        void trackEvent('category_view', { category_id: categoryId, metadata: { content_mode: contentMode } })
      })
      observer.disconnect()
    }, { threshold: 0.1 })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!selectedArticle) return

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelectedArticle(null)
    }

    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [selectedArticle])

  const filteredArticles = useMemo(() => {
    if (isCorpus) return []
    const normalizedQuery = normalize(query.trim())
    const terms = normalizedQuery.split(/\s+/).filter(Boolean)

    const matches = demoArticles.filter((article) => {
      if (category !== 'All' && article.category !== category) return false
      if (source && article.source !== source) return false

      const publishedDate = article.publishedAt.slice(0, 10)
      if (dateFrom && publishedDate < dateFrom) return false
      if (dateTo && publishedDate > dateTo) return false

      if (!normalizedQuery) return true

      const searchableText = normalize(`${article.title} ${article.summary} ${article.source} ${article.category}`)
      if (searchMode === 'exact-phrase') return searchableText.includes(normalizedQuery)
      return terms.every((term) => searchableText.includes(term))
    })

    return [...matches].sort((first, second) => {
      if (sort === 'relevance' && normalizedQuery) {
        const scoreDifference = relevanceScore(second, terms) - relevanceScore(first, terms)
        if (scoreDifference !== 0) return scoreDifference
      }

      const dateDifference = new Date(second.publishedAt).getTime() - new Date(first.publishedAt).getTime()
      return sort === 'date-asc' ? -dateDifference : dateDifference
    })
  }, [category, dateFrom, dateTo, query, searchMode, sort, source])

  const resultCount = isCorpus ? corpusPage.total : filteredArticles.length
  const pageCount = Math.max(1, Math.ceil(resultCount / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const visibleArticles = isCorpus ? corpusPage.items : filteredArticles.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
  const categoryCount = (item: CategoryFilter) => isCorpus
    ? (corpusCounts ? numberFormat.format(corpusCounts[item]) : '…')
    : item === 'All' ? demoArticles.length : demoArticles.filter((article) => article.category === item).length

  function resetFilters() {
    setQuery('')
    setCategory('All')
    setSource('')
    setDateFrom('')
    setDateTo('')
    setSearchMode('all-words')
    setSort('date-desc')
    setPage(1)
  }

  function selectCategory(nextCategory: CategoryFilter) {
    if (nextCategory !== 'All') {
      void trackEvent('category_click', { category_id: nextCategory, metadata: { content_mode: contentMode } })
    }
    setCategory(nextCategory)
    setPage(1)
  }

  return (
    <div className="home-page explorer-page">
      <section className="welcome-row" aria-labelledby="page-title">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> {todayLabel}</div>
          <h1 id="page-title">Le monde, <span>en perspective.</span></h1>
          <p className="welcome-copy">Explorez les sujets qui comptent et découvrez l’actualité sous un nouvel angle.</p>
        </div>
        <div className="welcome-stamp" aria-label={isCorpus ? 'Corpus AG News' : 'Sélection de démonstration'}>
          <span className="stamp-spark">✳</span>
          <span>CURATION<br />ÉDITORIALE</span>
        </div>
      </section>

      <section className="search-panel" aria-label="Recherche d’articles">
        <div className="search-box">
          <SearchIcon />
          <label className="sr-only" htmlFor="article-search">Rechercher dans les articles</label>
          <input
            id="article-search"
            ref={searchInputRef}
            type="search"
            placeholder="Rechercher un sujet, une source, un mot-clé..."
            value={query}
            onChange={(event) => { setQuery(event.target.value); setPage(1) }}
          />
          {query && <button className="clear-search" type="button" onClick={() => { setQuery(''); setPage(1) }}>Effacer</button>}
          <span className="search-shortcut" aria-hidden="true">⌘ K</span>
        </div>
        <span className="search-hint"><SparkleIcon /> {isCorpus ? `Recherche dans les ${corpusCounts ? numberFormat.format(corpusCounts.All) : '120 000'} articles du corpus AG News (titres et descriptions en anglais)` : 'Recherche dans les articles de démonstration'}</span>

        <details className="advanced-search">
          <summary><FilterIcon /> Recherche avancée <span className="advanced-search__toggle">Affiner</span></summary>
          <div className="advanced-search__fields">
            {!isCorpus && <>
            <label className="advanced-field">
              <span>Source</span>
              <select value={source} onChange={(event) => { setSource(event.target.value); setPage(1) }}>
                <option value="">Toutes les sources</option>
                {sources.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </label>
            <label className="advanced-field">
              <span>Depuis le</span>
              <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => { setDateFrom(event.target.value); setPage(1) }} />
            </label>
            <label className="advanced-field">
              <span>Jusqu’au</span>
              <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => { setDateTo(event.target.value); setPage(1) }} />
            </label>
            </>}
            <label className="advanced-field">
              <span>Mode de recherche</span>
              <select value={searchMode} onChange={(event) => { setSearchMode(event.target.value as SearchMode); setPage(1) }}>
                <option value="all-words">Tous les mots</option>
                <option value="exact-phrase">Expression exacte</option>
              </select>
            </label>
          </div>
        </details>
      </section>

      <section className="stories-section" id="articles" aria-labelledby="stories-heading">
        <div className="section-heading-row">
          <div>
            <div className="section-kicker">{isCorpus ? <>CORPUS AG NEWS <span>—</span> 4 CATÉGORIES</> : <>À LA UNE <span>—</span> SÉLECTION DU JOUR</>}</div>
            <h2 id="stories-heading">Explorez l’actualité</h2>
          </div>
          <div className="story-count"><span className="count-number">{isCorpus ? numberFormat.format(resultCount) : resultCount.toString().padStart(2, '0')}</span> RÉSULTATS</div>
        </div>

        <div className="explorer-controls">
          <div className="category-filters" role="group" aria-label="Filtrer les articles par catégorie">
            <button type="button" className={`filter-chip${category === 'All' ? ' filter-chip--active' : ''}`} aria-pressed={category === 'All'} onClick={() => selectCategory('All')}>
              Tout <span>{categoryCount('All')}</span>
            </button>
            {articleCategories.map((item) => {
              const count = categoryCount(item)
              return (
                <button key={item} type="button" className={`filter-chip${category === item ? ' filter-chip--active' : ''}`} aria-pressed={category === item} onClick={() => selectCategory(item)}>
                  <span className={`filter-dot filter-dot--${item.toLowerCase().replace('/', '-')}`} />
                  {item} <span>{count}</span>
                </button>
              )
            })}
          </div>
          {!isCorpus && <label className="sort-control">
            <span>Trier par</span>
            <select value={sort} onChange={(event) => { setSort(event.target.value as ArticleSort); setPage(1) }}>
              <option value="date-desc">Plus récents</option>
              <option value="date-asc">Plus anciens</option>
              <option value="relevance">Pertinence</option>
            </select>
          </label>}
        </div>
        {!isCorpus && sort === 'relevance' && !query.trim() && <p className="sort-hint">La pertinence utilise votre recherche. Sans mot-clé, les articles restent triés par date.</p>}

        {corpusError ? (
          <div className="empty-state">
            <span className="empty-state__icon"><SearchIcon /></span>
            <h3>Corpus indisponible</h3>
            <p>{corpusError}</p>
            <button type="button" className="reset-button" onClick={() => setReloadKey((key) => key + 1)}>Réessayer</button>
          </div>
        ) : corpusLoading && visibleArticles.length === 0 ? (
          <div className="empty-state" aria-busy="true">
            <span className="empty-state__icon"><SearchIcon /></span>
            <h3>Chargement des articles…</h3>
            <p>Lecture du corpus AG News.</p>
          </div>
        ) : visibleArticles.length > 0 ? (
          <>
            <div className={`article-grid${corpusLoading ? ' article-grid--loading' : ''}`} aria-live="polite" aria-busy={corpusLoading}>
              {visibleArticles.map((article) => <ArticleCard key={article.id} article={article} onOpen={setSelectedArticle} />)}
            </div>
            <Pagination page={currentPage} pageCount={pageCount} onPageChange={setPage} />
          </>
        ) : (
          <div className="empty-state">
            <span className="empty-state__icon"><SearchIcon /></span>
            <h3>Aucun article trouvé</h3>
            <p>Modifiez votre recherche ou élargissez les filtres de catégorie, source ou date.</p>
            <button type="button" className="reset-button" onClick={resetFilters}>Réinitialiser les filtres</button>
          </div>
        )}
      </section>
      <div className="demo-note"><span className="demo-note__icon">i</span> {isCorpus
        ? 'Dépêches du corpus AG News (Zhang et al., 2015), en anglais et sans date de publication. Les illustrations représentent la catégorie de l’article.'
        : 'Articles et sources fictifs créés pour la démonstration. Ils ne représentent pas le corpus AG News complet.'}</div>

      {selectedArticle && <ArticleDetailPanel article={selectedArticle} onClose={() => setSelectedArticle(null)} onSelectArticle={setSelectedArticle} />}
    </div>
  )
}

function Pagination({ page, pageCount, onPageChange }: { page: number; pageCount: number; onPageChange: (page: number) => void }) {
  if (pageCount <= 1) return null

  return (
    <nav className="pagination" aria-label="Pagination des articles">
      <button type="button" className="pagination__arrow" aria-label="Page précédente" disabled={page === 1} onClick={() => onPageChange(page - 1)}><ChevronIcon direction="left" /></button>
      {visiblePages(page, pageCount).map((pageNumber, index) => pageNumber === null ? (
        <span key={`gap-${index}`} className="pagination__gap" aria-hidden="true">…</span>
      ) : (
        <button key={pageNumber} type="button" className={`pagination__page${pageNumber === page ? ' pagination__page--active' : ''}`} aria-current={pageNumber === page ? 'page' : undefined} onClick={() => onPageChange(pageNumber)}>{pageNumber}</button>
      ))}
      <button type="button" className="pagination__arrow" aria-label="Page suivante" disabled={page === pageCount} onClick={() => onPageChange(page + 1)}><ChevronIcon direction="right" /></button>
      <span className="pagination__label">Page {numberFormat.format(page)} sur {numberFormat.format(pageCount)}</span>
    </nav>
  )
}

/** Pages affichées : la première, la dernière et celles autour de la page courante. */
function visiblePages(page: number, pageCount: number): (number | null)[] {
  const pages = new Set([1, pageCount, page - 1, page, page + 1].filter((value) => value >= 1 && value <= pageCount))
  const sorted = [...pages].sort((first, second) => first - second)
  return sorted.flatMap((value, index) => (index > 0 && value - sorted[index - 1] > 1 ? [null, value] : [value]))
}

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')
}

function relevanceScore(article: Article, terms: string[]) {
  const title = normalize(article.title)
  const summary = normalize(article.summary)
  const source = normalize(article.source)

  return terms.reduce((score, term) => {
    if (title.includes(term)) return score + 4
    if (summary.includes(term)) return score + 2
    if (source.includes(term)) return score + 1
    return score
  }, 0)
}

function SearchIcon() {
  return <svg className="search-icon" aria-hidden="true" viewBox="0 0 20 20" fill="none"><circle cx="8.8" cy="8.8" r="5.8" stroke="currentColor" strokeWidth="1.6" /><path d="m13.2 13.2 4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
}

function SparkleIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="M8 1.5 9.7 6.3 14.5 8l-4.8 1.7L8 14.5l-1.7-4.8L1.5 8l4.8-1.7L8 1.5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" /></svg>
}

function FilterIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="M2 3h12L9.5 8.2v4.1l-3 1V8.2L2 3Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" /></svg>
}

function ChevronIcon({ direction }: { direction: 'left' | 'right' }) {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d={direction === 'left' ? 'm9.5 3.5-4.5 4.5 4.5 4.5' : 'm6.5 3.5 4.5 4.5-4.5 4.5'} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
