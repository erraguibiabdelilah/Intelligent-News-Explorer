import { useEffect, useRef } from 'react'
import { trackRecommendationClick, trackRecommendationImpression } from '../analytics/tracking'
import { createClientId } from '../utils/clientId'
import type { Article } from '../types/article'

interface ArticleCardProps {
  article: Article
  onOpen: (article: Article) => void
  isRecommendation?: boolean
}

export function ArticleCard({ article, onOpen, isRecommendation = false }: ArticleCardProps) {
  const articleCardRef = useRef<HTMLElement>(null)
  const impressionSentRef = useRef(false)
  const recommendationIdRef = useRef<string | null>(null)
  const publishedDate = article.publishedAt
    ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(article.publishedAt))
    : null
  const contentMode = article.id.startsWith('ag_') ? 'real' : 'demo'

  useEffect(() => {
    const element = articleCardRef.current
    if (!isRecommendation || !element || typeof IntersectionObserver === 'undefined') return
    const observedElement = element
    const recommendationId = createClientId('rec')
    recommendationIdRef.current = recommendationId

    function sendImpressionIfVisible(isIntersecting: boolean) {
      const isActuallyVisible = isIntersecting && document.visibilityState === 'visible'
      if (!isActuallyVisible || impressionSentRef.current) return

      void trackRecommendationImpression({
        article_id: article.id,
        category_id: article.category,
        recommendation_id: recommendationId,
        metadata: { content_mode: contentMode },
      }).then((result) => {
        if (result.status === 'sent') impressionSentRef.current = true
      })
    }

    const observer = new IntersectionObserver((entries) => {
      const entry = entries.find((candidate) => candidate.target === observedElement)
      if (entry) sendImpressionIfVisible(entry.isIntersecting && entry.intersectionRatio >= 0.5)
    }, { threshold: 0.5 })

    function checkAfterTabVisibilityChange() {
      const bounds = observedElement.getBoundingClientRect()
      const visibleWidth = Math.max(0, Math.min(bounds.right, window.innerWidth) - Math.max(bounds.left, 0))
      const visibleHeight = Math.max(0, Math.min(bounds.bottom, window.innerHeight) - Math.max(bounds.top, 0))
      const visibleAreaRatio = bounds.width * bounds.height > 0
        ? (visibleWidth * visibleHeight) / (bounds.width * bounds.height)
        : 0
      sendImpressionIfVisible(visibleAreaRatio >= 0.5)
    }

    document.addEventListener('visibilitychange', checkAfterTabVisibilityChange)
    observer.observe(observedElement)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', checkAfterTabVisibilityChange)
      recommendationIdRef.current = null
    }
  }, [article.category, article.id, contentMode, isRecommendation])

  function handleOpen() {
    const recommendationId = isRecommendation
      ? recommendationIdRef.current ?? createClientId('rec')
      : null
    if (recommendationId && !recommendationIdRef.current) recommendationIdRef.current = recommendationId
    if (recommendationId) {
      void trackRecommendationClick({
        article_id: article.id,
        category_id: article.category,
        recommendation_id: recommendationId,
        metadata: { content_mode: contentMode },
      })
    }
    onOpen(article)
  }

  return (
    <article className="article-card" ref={articleCardRef}>
      <div className={`article-card__image category-art category-art--${article.category.toLowerCase().replace('/', '-')}`}>
        <img src={article.imageUrl} alt={article.imageAlt} loading="lazy" />
        <span className={`category-pill category-pill--${article.category.toLowerCase().replace('/', '-')}`}>
          {article.category}
        </span>
      </div>
      <div className="article-card__body">
        <div className="article-meta">
          <span>{article.source}</span>
          <span aria-hidden="true" className="meta-dot">·</span>
          {publishedDate ? <time dateTime={article.publishedAt}>{publishedDate}</time> : <span>Corpus AG News</span>}
        </div>
        <h3>{article.title}</h3>
        <p>{article.summary}</p>
        <div className="article-card__footer">
          <span className="reading-time">
            <ClockIcon /> {article.readTime} min de lecture
          </span>
          <button type="button" className="read-label" onClick={handleOpen} aria-label={`Ouvrir le détail : ${article.title}`}>
            Lire le détail <ArrowIcon />
          </button>
        </div>
      </div>
    </article>
  )
}
function ClockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 4.5V8l2.2 1.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
      <path d="M3.5 8h9m0 0L8.8 4.3M12.5 8l-3.7 3.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
