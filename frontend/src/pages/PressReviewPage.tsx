import { useState } from 'react'
import { ArticleDetailPanel } from '../components/ArticleDetailPanel'
import { articleCategories, type Article, type ArticleCategory } from '../types/article'
import { useUserProfile } from '../hooks/useUserProfile'
import { generatePressReview, pressReviewMode } from '../services/pressReviewService'
import type { PressReview } from '../types/pressReview'
import { trackEvent } from '../analytics/tracking'

export function PressReviewPage() {
  const { interests, isLoading: isProfileLoading, error: profileError, reload } = useUserProfile()
  const [categoryOverride, setCategoryOverride] = useState<ArticleCategory[] | null>(null)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [articleLimit, setArticleLimit] = useState(5)
  const [review, setReview] = useState<PressReview | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedArticle, setSelectedArticle] = useState<Article | null>(null)
  const [rating, setRating] = useState<'useful' | 'not_useful' | null>(null)
  const selectedCategories = categoryOverride ?? interests

  function toggleCategory(category: ArticleCategory) {
    setCategoryOverride((current) => {
      const categories = current ?? interests
      return categories.includes(category)
        ? categories.filter((item) => item !== category)
        : [...categories, category]
    })
    setError(null)
  }

  async function handleGenerate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsGenerating(true)
    setError(null)
    setRating(null)

    try {
      const nextReview = await generatePressReview({
        categories: selectedCategories,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        articleLimit,
      })
      setReview(nextReview)
      void trackEvent('digest_generated', {
        metadata: {
          categories: selectedCategories,
          date_from: dateFrom || null,
          date_to: dateTo || null,
          article_count: nextReview.sections.reduce((total, section) => total + section.articles.length, 0),
          content_mode: pressReviewMode === 'api' ? 'real' : 'demo',
        },
      })
    } catch (generationError) {
      setReview(null)
      setError(generationError instanceof Error
        ? generationError.message
        : 'La revue n’a pas pu être générée. Vérifiez vos critères et réessayez.')
    } finally {
      setIsGenerating(false)
    }
  }

  function handleRating(value: 'useful' | 'not_useful') {
    if (!review || rating) return
    setRating(value)
    void trackEvent('agent_feedback', {
      metadata: { rating: value, request_id: review.requestId ?? null, source: 'press-review', content_mode: 'real' },
    })
  }

  return (
    <div className="press-review-page">
      <div className="press-review-heading">
        <div>
          <div className="analytics-eyebrow"><span className="eyebrow-line" /> VOTRE RENDEZ-VOUS D’ACTUALITÉ</div>
          <h1>Revue de <span>presse</span></h1>
          <p>{pressReviewMode === 'api' ? 'Rassemblez les articles du corpus AG News qui correspondent à vos centres d’intérêt.' : 'Rassemblez les articles de démonstration qui correspondent à vos centres d’intérêt.'}</p>
        </div>
        <div className="press-review-mark" aria-hidden="true"><NewspaperIcon /></div>
      </div>

      <form className="press-review-form" onSubmit={handleGenerate}>
        <div className="press-review-form__top">
          <div>
            <div className="section-kicker">PERSONNALISER LA SÉLECTION</div>
            <h2>Préparer ma revue</h2>
          </div>
          <span className="press-review-sample-note">{pressReviewMode === 'api' ? 'Corpus AG News' : 'Données fictives'}</span>
        </div>

        {profileError && (
          <div className="press-profile-warning" role="status">
            <span>Vos préférences enregistrées n’ont pas pu être chargées. Vous pouvez choisir les catégories manuellement.</span>
            <button type="button" onClick={reload}>Réessayer</button>
          </div>
        )}

        <fieldset className="press-category-fieldset">
          <legend>Catégories <span>{isProfileLoading ? 'Chargement du profil…' : 'Vos préférences servent de sélection initiale.'}</span></legend>
          <div className="press-category-options">
            {articleCategories.map((category) => (
              <label key={category} className={`press-category-option${selectedCategories.includes(category) ? ' press-category-option--selected' : ''}`}>
                <input type="checkbox" checked={selectedCategories.includes(category)} onChange={() => toggleCategory(category)} />
                <span className={`filter-dot filter-dot--${category.toLowerCase().replace('/', '-')}`} />
                {category}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="press-review-fields">
          <label className="press-review-field">
            <span>Période · du</span>
            <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => { setDateFrom(event.target.value); setError(null) }} />
          </label>
          <label className="press-review-field">
            <span>Période · au</span>
            <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => { setDateTo(event.target.value); setError(null) }} />
          </label>
          <label className="press-review-field">
            <span>Nombre d’articles</span>
            <select value={articleLimit} onChange={(event) => { setArticleLimit(Number(event.target.value)); setError(null) }}>
              <option value={3}>3 articles</option>
              <option value={5}>5 articles</option>
              <option value={8}>8 articles</option>
            </select>
          </label>
        </div>

        <div className="press-review-form__footer">
          <span className="press-review-form__hint"><LockIcon /> {pressReviewMode === 'api' ? 'Résumés générés par un LLM local : comptez environ 10 s par article. Les dates ne sont pas utilisées (corpus sans date).' : 'Génération locale à partir des résumés disponibles, sans IA.'}</span>
          <button className="generate-review-button" type="submit" disabled={isGenerating}>
            {isGenerating ? <><SpinnerIcon /> Génération…</> : <><SparkleIcon /> {review ? 'Générer une nouvelle revue' : 'Générer ma revue'}</>}
          </button>
        </div>
      </form>

      {error && (
        <div className="press-review-error" role="alert">
          <div><strong>La revue n’a pas pu être générée</strong><p>{error}</p></div>
          <button type="button" onClick={() => setError(null)}>Fermer</button>
        </div>
      )}

      {isGenerating ? (
        <section className="press-review-loading" role="status" aria-live="polite">
          <SpinnerIcon />
          <h2>Votre revue se prépare</h2>
          <p>{pressReviewMode === 'api' ? 'Le modèle local résume les articles, cela peut prendre une minute.' : 'Nous organisons les articles fictifs selon vos critères.'}</p>
          <div className="review-skeleton"><i /><i /><i /></div>
        </section>
      ) : review ? (
        review.sections.length > 0 ? (
          <section className="press-review-results" aria-labelledby="press-results-heading">
            <div className="press-results-heading">
              <div>
                <div className="section-kicker">SÉLECTION PERSONNALISÉE</div>
                <h2 id="press-results-heading">Votre revue de presse</h2>
                <p>{review.sections.reduce((sum, section) => sum + section.articles.length, 0)} articles · Générée le {new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(review.generatedAt))}</p>
              </div>
              <span className="press-results-tag"><span /> {pressReviewMode === 'api' ? 'REVUE LLM LOCALE' : 'REVUE DE DÉMO'}</span>
            </div>
            {review.sections.map((section) => (
              <section className="press-category-section" key={section.category} aria-labelledby={`press-category-${categorySlug(section.category)}`}>
                <div className="press-category-heading">
                  <span className={`filter-dot filter-dot--${categorySlug(section.category)}`} />
                  <h3 id={`press-category-${categorySlug(section.category)}`}>{section.category}</h3>
                  <span>{section.articles.length} article{section.articles.length > 1 ? 's' : ''}</span>
                </div>
                <div className="press-article-list">
                  {section.articles.map((article) => (
                    <article className="press-article" key={article.id}>
                      <div className="press-article__body">
                        <div className="press-article__meta"><span>{article.source}</span>{article.publishedAt && <><span>·</span><time dateTime={article.publishedAt}>{formatArticleDate(article.publishedAt)}</time></>}</div>
                        <h4>{article.title}</h4>
                        <p>{article.summary}</p>
                        {article.publishedAt && <button className="press-article__detail" type="button" onClick={() => setSelectedArticle(article)}>Consulter l’article <ArrowIcon /></button>}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
            {pressReviewMode === 'api' && (
              <div className="press-review-feedback" role="group" aria-label="Évaluer la revue">
                <span>{rating ? 'Merci pour votre évaluation.' : 'Cette revue vous est-elle utile ?'}</span>
                <button type="button" disabled={rating !== null} aria-pressed={rating === 'useful'} onClick={() => handleRating('useful')}>👍 Utile</button>
                <button type="button" disabled={rating !== null} aria-pressed={rating === 'not_useful'} onClick={() => handleRating('not_useful')}>👎 Pas utile</button>
              </div>
            )}
            <div className="press-results-disclaimer"><span className="demo-note__icon">i</span> {pressReviewMode === 'api' ? 'Résumés générés localement par un LLM (Ollama) à partir du titre et de la description des articles AG News, un corpus historique sans date. Chaque résumé garde l’identifiant de son article source.' : 'Cette revue rassemble uniquement des résumés fictifs disponibles dans la démonstration. Aucun texte de synthèse généré par un LLM n’est présenté.'}</div>
          </section>
        ) : (
          <section className="press-review-empty" role="status">
            <span className="press-empty-icon"><NewspaperIcon /></span>
            <h2>Aucun article ne correspond à ces critères</h2>
            <p>Élargissez la période ou sélectionnez une autre catégorie pour générer une revue.</p>
          </section>
        )
      ) : (
        <section className="press-review-empty press-review-empty--initial">
          <span className="press-empty-icon"><NewspaperIcon /></span>
          <h2>Votre revue apparaîtra ici</h2>
          <p>Choisissez vos catégories, ajustez la période ou le nombre d’articles, puis lancez la génération.</p>
        </section>
      )}

      {selectedArticle && <ArticleDetailPanel article={selectedArticle} onClose={() => setSelectedArticle(null)} onSelectArticle={setSelectedArticle} />}
    </div>
  )
}

function categorySlug(category: ArticleCategory) {
  return category.toLowerCase().replace('/', '-')
}

function formatArticleDate(value: string) {
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value))
}

function NewspaperIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M5 4h14v16H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" stroke="currentColor" strokeWidth="1.5"/><path d="M8 8h8M8 11h8M8 14h3m5 0h-1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/><path d="M5 20a2 2 0 0 1-2-2V6" stroke="currentColor" strokeWidth="1.5"/></svg>
}

function SparkleIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="M8 1.5 9.7 6.3 14.5 8l-4.8 1.7L8 14.5l-1.7-4.8L1.5 8l4.8-1.7L8 1.5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/></svg>
}

function LockIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" strokeWidth="1.2"/></svg>
}

function SpinnerIcon() {
  return <svg className="press-spinner" aria-hidden="true" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7" stroke="currentColor" strokeOpacity=".25" strokeWidth="2"/><path d="M17 10a7 7 0 0 0-7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>
}

function ArrowIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="M3.5 8h9m0 0L8.8 4.3M12.5 8l-3.7 3.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
}
