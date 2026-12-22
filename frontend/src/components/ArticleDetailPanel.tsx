import { useEffect, useState } from 'react'
import { trackEvent } from '../analytics/tracking'
import { getCorpusSimilarArticles } from '../services/articleService'
import { getSimilarArticles } from '../services/recommendationService'
import type { Article } from '../types/article'

interface ArticleDetailPanelProps {
  article: Article
  onClose: () => void
  onSelectArticle: (article: Article) => void
}

export function ArticleDetailPanel({ article, onClose, onSelectArticle }: ArticleDetailPanelProps) {
  const isCorpusArticle = article.id.startsWith('ag_')
  const publishedDate = article.publishedAt
    ? new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(article.publishedAt))
    : null
  const [corpusSimilar, setCorpusSimilar] = useState<{ articleId: string; items: Article[] } | null>(null)
  const similarArticles = isCorpusArticle ? (corpusSimilar?.articleId === article.id ? corpusSimilar.items : []) : getSimilarArticles(article.id)
  const similarLoading = isCorpusArticle && corpusSimilar?.articleId !== article.id

  useEffect(() => {
    if (!isCorpusArticle) return
    const controller = new AbortController()
    getCorpusSimilarArticles(article.id, controller.signal)
      .then((items) => setCorpusSimilar({ articleId: article.id, items }))
      .catch(() => { if (!controller.signal.aborted) setCorpusSimilar({ articleId: article.id, items: [] }) })
    return () => controller.abort()
  }, [article.id, isCorpusArticle])

  useEffect(() => {
    void trackEvent('article_view', {
      article_id: article.id,
      category_id: article.category,
      metadata: { content_mode: isCorpusArticle ? 'real' : 'demo' },
    })
  }, [article.category, article.id, isCorpusArticle])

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
          <span className="detail-panel__eyebrow">{isCorpusArticle ? 'CORPUS AG NEWS' : 'ARTICLE DE DÉMONSTRATION'}</span>
          <button className="detail-close" type="button" aria-label="Fermer le détail" onClick={onClose}><CloseIcon /></button>
        </div>
        <div className="detail-panel__image"><img src={article.imageUrl} alt={article.imageAlt} /></div>
        <div className="detail-panel__content">
          <span className={`category-pill category-pill--${article.category.toLowerCase().replace('/', '-')}`}>{article.category}</span>
          <h2 id="detail-title">{article.title}</h2>
          <div className="detail-meta"><span>{article.source}</span><span>·</span>{publishedDate ? <time dateTime={article.publishedAt}>{publishedDate}</time> : <span>Sans date (corpus historique)</span>}<span>·</span><span>{article.readTime} min de lecture</span></div>
          <div className="detail-summary-label">{isCorpusArticle ? 'Description' : 'Résumé'}</div>
          <p className="detail-summary">{article.summary}</p>
          <div className="detail-demo-note"><span className="demo-note__icon">i</span> {isCorpusArticle ? 'Titre et description d’origine de la dépêche AG News (en anglais). Articles similaires calculés par le modèle TF-IDF.' : 'Texte et source fictifs, fournis uniquement pour cette démonstration.'}</div>

          <section className="similar-section" aria-labelledby="similar-heading">
            <div className="similar-section__heading">
              <div className="detail-summary-label">À lire aussi</div>
              <h3 id="similar-heading">Articles similaires</h3>
            </div>
            {similarLoading ? (
              <p className="similar-empty">Recherche des articles similaires…</p>
            ) : similarArticles.length > 0 ? (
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
              <p className="similar-empty">{isCorpusArticle ? 'Aucun article similaire trouvé dans le corpus.' : 'Aucun autre article de cette catégorie n’est disponible dans les données de démonstration.'}</p>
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
