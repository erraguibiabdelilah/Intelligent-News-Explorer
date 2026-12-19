import { useEffect } from 'react'
import { trackEvent } from '../analytics/tracking'
import { getSimilarArticles } from '../services/recommendationService'
import type { Article } from '../types/article'

interface ArticleDetailPanelProps {
  article: Article
  onClose: () => void
  onSelectArticle: (article: Article) => void
}

export function ArticleDetailPanel({ article, onClose, onSelectArticle }: ArticleDetailPanelProps) {
  const publishedDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(article.publishedAt))
  const similarArticles = getSimilarArticles(article.id)

  useEffect(() => {
    void trackEvent('article_view', {
      article_id: article.id,
      category_id: article.category,
      metadata: { content_mode: 'demo' },
    })
  }, [article.category, article.id])

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  return (
    <div className="detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="detail-panel" role="dialog" aria-modal="true" aria-labelledby="detail-title" tabIndex={-1}>
        <div className="detail-panel__topline">
          <span className="detail-panel__eyebrow">ARTICLE DE DÉMONSTRATION</span>
          <button className="detail-close" type="button" aria-label="Fermer le détail" onClick={onClose}><CloseIcon /></button>
        </div>
        <div className="detail-panel__image"><img src={article.imageUrl} alt={article.imageAlt} /></div>
        <div className="detail-panel__content">
          <span className={`category-pill category-pill--${article.category.toLowerCase().replace('/', '-')}`}>{article.category}</span>
          <h2 id="detail-title">{article.title}</h2>
          <div className="detail-meta"><span>{article.source}</span><span>·</span><time dateTime={article.publishedAt}>{publishedDate}</time><span>·</span><span>{article.readTime} min de lecture</span></div>
          <div className="detail-summary-label">Résumé</div>
          <p className="detail-summary">{article.summary}</p>
          <div className="detail-demo-note"><span className="demo-note__icon">i</span> Texte et source fictifs, fournis uniquement pour cette démonstration.</div>

          <section className="similar-section" aria-labelledby="similar-heading">
            <div className="similar-section__heading">
              <div className="detail-summary-label">À lire aussi</div>
              <h3 id="similar-heading">Articles similaires</h3>
            </div>
            {similarArticles.length > 0 ? (
              <div className="similar-list">
                {similarArticles.map((similarArticle) => (
                  <button key={similarArticle.id} type="button" className="similar-item" onClick={() => onSelectArticle(similarArticle)}>
                    <img src={similarArticle.imageUrl} alt="" />
                    <span className="similar-item__copy"><strong>{similarArticle.title}</strong><span>{similarArticle.category} · {similarArticle.source}</span></span>
                    <span className="similar-item__arrow" aria-hidden="true">↗</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="similar-empty">Aucun autre article de cette catégorie n’est disponible dans les données de démonstration.</p>
            )}
          </section>
        </div>
      </section>
    </div>
  )
}

function CloseIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
}
