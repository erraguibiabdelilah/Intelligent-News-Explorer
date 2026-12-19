import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { trackEvent, trackRecommendationClick, trackRecommendationImpression } from '../analytics/tracking'
import { ArticleCard } from '../components/ArticleCard'
import { ArticleDetailPanel } from '../components/ArticleDetailPanel'
import { useUserProfile } from '../hooks/useUserProfile'
import { demoArticles } from '../data/demoArticles'
import { getRecommendations } from '../services/recommendationService'
import { mlRecommendationProvider, recommendationProviderMode, type MlArticle } from '../services/mlRecommendationProvider'
import type { Article } from '../types/article'

export function RecommendationsPage() {
  const { interests, isLoading: profileLoading, error: profileError, reload } = useUserProfile()
  const [selectedDemoArticle, setSelectedDemoArticle] = useState<Article | null>(null)
  const [mlArticles, setMlArticles] = useState<MlArticle[]>([])
  const [mlLoading, setMlLoading] = useState(false)
  const [mlError, setMlError] = useState<string | null>(null)
  const [selectedMlArticle, setSelectedMlArticle] = useState<MlArticle | null>(null)
  const demoRecommendations = useMemo(() => getRecommendations(interests), [interests])

  useEffect(() => {
    if (recommendationProviderMode !== 'ml' || profileLoading || profileError || interests.length === 0) {
      return
    }

    let active = true
    void (async () => {
      await Promise.resolve()
      if (!active) return
      setMlLoading(true)
      setMlError(null)
      try {
        const results = await mlRecommendationProvider.getRecommendations(interests)
        if (active) setMlArticles(results)
      } catch (error: unknown) {
        if (active) setMlError(error instanceof Error ? error.message : 'Une erreur inconnue a empêché le chargement ML.')
      } finally {
        if (active) setMlLoading(false)
      }
    })()
    return () => { active = false }
  }, [interests, profileError, profileLoading])

  const isMlMode = recommendationProviderMode === 'ml'
  const recommendations = isMlMode ? mlArticles : demoRecommendations

  return (
    <div className="recommendations-page">
      <div className="personalization-heading">
        <div>
          <div className="analytics-eyebrow"><span className="eyebrow-line" /> SÉLECTION PERSONNALISÉE</div>
          <h1>Pour <span>vous</span></h1>
          <p>{isMlMode ? 'Recommandations issues du fournisseur ML configuré.' : 'Démonstration : sélection simulée parmi les articles fictifs.'}</p>
        </div>
        <Link to="/profile" className="edit-interests-link">Modifier mes intérêts <EditIcon /></Link>
      </div>

      {profileLoading ? (
        <div className="profile-loading" role="status"><span className="loading-spinner" /> Chargement de vos intérêts…</div>
      ) : profileError ? (
        <div className="recommendation-error" role="alert"><div><strong>Impossible de lire votre profil</strong><p>{profileError}</p></div><button type="button" onClick={reload}>Réessayer</button></div>
      ) : interests.length === 0 ? (
        <div className="recommendations-empty">
          <span className="recommendations-empty__symbol"><SparkleIcon /></span>
          <h2>Votre sélection commence par vos intérêts</h2>
          <p>Choisissez une ou plusieurs catégories dans votre profil pour obtenir une sélection.</p>
          <Link to="/profile" className="recommendation-primary-link">Choisir mes centres d’intérêt <ArrowIcon /></Link>
        </div>
      ) : isMlMode && mlLoading ? (
        <div className="profile-loading" role="status"><span className="loading-spinner" /> Chargement des recommandations ML…</div>
      ) : isMlMode && mlError ? (
        <div className="recommendation-error" role="alert"><div><strong>Les recommandations ML sont indisponibles</strong><p>{mlError}</p></div><button type="button" onClick={() => reloadMl(interests, setMlLoading, setMlError, setMlArticles)}>Réessayer</button></div>
      ) : recommendations.length === 0 ? (
        <div className="recommendations-empty">
          <span className="recommendations-empty__symbol"><SearchIcon /></span>
          <h2>Aucune recommandation pour le moment</h2>
          <p>{isMlMode ? 'Le fournisseur ML n’a renvoyé aucun article pour ces intérêts.' : `Aucun article de démonstration ne correspond aux catégories choisies (sur ${demoArticles.length} articles fictifs).`}</p>
          <Link to="/profile" className="recommendation-primary-link">Modifier mes intérêts <ArrowIcon /></Link>
        </div>
      ) : (
        <>
          <div className="recommendation-context">
            <div className="recommendation-context__copy"><strong>{recommendations.length} article{recommendations.length > 1 ? 's' : ''} pour vous</strong><span>{isMlMode ? 'Résultats du modèle ML, issus du catalogue AG News historique.' : 'Correspondances simulées dans le contenu de démonstration.'}</span></div>
            <div className="recommendation-interests" aria-label="Vos catégories d’intérêt">{interests.map((interest) => <span key={interest}>{interest}</span>)}</div>
          </div>
          <div className="article-grid recommendations-grid" aria-live="polite">
            {isMlMode
              ? mlArticles.map((article) => <MlRecommendationCard key={article.id} article={article} onOpen={setSelectedMlArticle} />)
              : demoRecommendations.map((article) => <ArticleCard key={article.id} article={article} isRecommendation onOpen={setSelectedDemoArticle} />)}
          </div>
          <p className="recommendation-disclaimer"><span className="demo-note__icon">i</span> {isMlMode ? 'Contenu et score fournis par le moteur ML. Le corpus AG News est historique et ne représente pas un fil d’actualité en direct.' : 'Mode démonstration : ces recommandations sont simulées par catégorie et ne proviennent pas du modèle ML.'}</p>
        </>
      )}

      {selectedDemoArticle && <ArticleDetailPanel article={selectedDemoArticle} onClose={() => setSelectedDemoArticle(null)} onSelectArticle={setSelectedDemoArticle} />}
      {selectedMlArticle && <MlArticleDetailPanel key={selectedMlArticle.id} article={selectedMlArticle} onClose={() => setSelectedMlArticle(null)} onSelectArticle={setSelectedMlArticle} />}
    </div>
  )
}

function MlRecommendationCard({ article, onOpen }: { article: MlArticle; onOpen: (article: MlArticle) => void }) {
  const cardRef = useRef<HTMLElement>(null)
  const recommendationId = useMemo(() => createRecommendationId(), [])
  const sent = useRef(false)
  const details = useMemo(() => ({ article_id: article.id, category_id: article.category, recommendation_id: recommendationId, metadata: { content_mode: 'real', provider: 'ml' } }), [article.category, article.id, recommendationId])

  useEffect(() => {
    const element = cardRef.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[0]
      if (!entry?.isIntersecting || entry.intersectionRatio < 0.5 || document.visibilityState !== 'visible' || sent.current) return
      void trackRecommendationImpression(details).then((result) => { if (result.status === 'sent') sent.current = true })
    }, { threshold: 0.5 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [article.id, article.category, details])

  function openArticle() {
    void trackRecommendationClick(details)
    onOpen(article)
  }

  return (
    <article className="article-card ml-article-card" ref={cardRef}>
      <div className="ml-article-card__top"><span className={`category-pill category-pill--${article.category.toLowerCase().replace('/', '-')}`}>{article.category}</span><span>AG News · modèle ML</span></div>
      <div className="article-card__body"><h3>{article.title}</h3><p>{article.description}</p><div className="article-card__footer"><span className="reading-time">Similarité cosinus : {article.similarity.toFixed(3)}</span><button type="button" className="read-label" onClick={openArticle}>Lire le détail <ArrowIcon /></button></div></div>
    </article>
  )
}

function MlArticleDetailPanel({ article, onClose, onSelectArticle }: { article: MlArticle; onClose: () => void; onSelectArticle: (article: MlArticle) => void }) {
  const [similar, setSimilar] = useState<MlArticle[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void trackEvent('article_view', { article_id: article.id, category_id: article.category, metadata: { content_mode: 'real', provider: 'ml' } })
    let active = true
    void mlRecommendationProvider.getSimilarArticles(article.id)
      .then((items) => { if (active) setSimilar(items) })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Les articles similaires sont indisponibles.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [article.id, article.category])

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])

  return (
    <div className="detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="detail-panel" role="dialog" aria-modal="true" aria-labelledby="ml-detail-title" tabIndex={-1}>
        <div className="detail-panel__topline"><span className="detail-panel__eyebrow">ARTICLE DU CORPUS AG NEWS · ML</span><button className="detail-close" type="button" aria-label="Fermer le détail" onClick={onClose}>×</button></div>
        <div className="detail-panel__content"><span className={`category-pill category-pill--${article.category.toLowerCase().replace('/', '-')}`}>{article.category}</span><h2 id="ml-detail-title">{article.title}</h2><div className="detail-summary-label">Description du corpus</div><p className="detail-summary">{article.description}</p><p className="recommendation-disclaimer">Identifiant : {article.id} · Similarité cosinus : {article.similarity.toFixed(3)}</p>
          <section className="similar-section" aria-labelledby="ml-similar-heading"><div className="similar-section__heading"><div className="detail-summary-label">À lire aussi · ML</div><h3 id="ml-similar-heading">Articles similaires</h3></div>
            {loading ? <p role="status">Chargement des articles similaires…</p> : error ? <p role="alert">{error}</p> : similar.length > 0 ? <div className="similar-list">{similar.map((item) => <button key={item.id} type="button" className="similar-item ml-similar-item" onClick={() => onSelectArticle(item)}><span className="similar-item__copy"><strong>{item.title}</strong><span>{item.category} · Similarité cosinus : {item.similarity.toFixed(3)}</span></span><span className="similar-item__arrow" aria-hidden="true">↗</span></button>)}</div> : <p className="similar-empty">Le moteur ML n’a renvoyé aucun article similaire.</p>}
          </section>
        </div>
      </section>
    </div>
  )
}

function reloadMl(interests: readonly import('../types/article').ArticleCategory[], setLoading: (value: boolean) => void, setError: (value: string | null) => void, setArticles: (value: MlArticle[]) => void) {
  setLoading(true)
  setError(null)
  void mlRecommendationProvider.getRecommendations(interests).then(setArticles).catch((error: unknown) => setError(error instanceof Error ? error.message : 'Une erreur inconnue a empêché le chargement ML.')).finally(() => setLoading(false))
}

function createRecommendationId() {
  return globalThis.crypto?.randomUUID?.() ?? `rec-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function EditIcon() { return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="m3 11.8-.5 2.2 2.2-.5L13 5.2 10.8 3 3 11.8Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/><path d="m9.8 4 2.2 2.2" stroke="currentColor" strokeWidth="1.2"/></svg> }
function SparkleIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="M10 2 12 8l6 2-6 2-2 6-2-6-6-2 6-2 2-6Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/></svg> }
function SearchIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><circle cx="8.8" cy="8.8" r="5.8" stroke="currentColor" strokeWidth="1.5"/><path d="m13.2 13.2 4 4" stroke="currentColor" strokeWidth="1.5"/></svg> }
function ArrowIcon() { return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="M3.5 8h9m0 0L8.8 4.3M12.5 8l-3.7 3.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg> }
