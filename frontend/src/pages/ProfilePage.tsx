import { useState } from 'react'
import { Link } from 'react-router-dom'
import { articleCategories, type ArticleCategory } from '../types/article'
import { toggleInterestSelection } from '../services/profileService'
import { useUserProfile } from '../hooks/useUserProfile'
import { trackEvent } from '../analytics/tracking'

const categoryDescriptions: Record<ArticleCategory, string> = {
  World: 'Actualité internationale et société',
  Sports: 'Compétitions, équipes et performances',
  Business: 'Économie, entreprises et marchés',
  'Sci/Tech': 'Sciences, innovation et technologies',
}

export function ProfilePage() {
  const { interests, isLoading, isSaving, error, reload, saveInterests } = useUserProfile()
  const [draftInterests, setDraftInterests] = useState<ArticleCategory[] | null>(null)
  const [saved, setSaved] = useState(false)
  const selectedInterests = draftInterests ?? interests
  const isDirty = draftInterests !== null && !sameCategories(draftInterests, interests)

  function toggleCategory(category: ArticleCategory) {
    setDraftInterests((current) => toggleInterestSelection(current ?? interests, category))
    setSaved(false)
  }

  function handleSave() {
    if (draftInterests === null) return
    const didSave = saveInterests(draftInterests)
    if (didSave) {
      void trackEvent('profile_update', { metadata: { category_ids: draftInterests, content_mode: 'demo' } })
      setDraftInterests(null)
      setSaved(true)
    }
  }

  return (
    <div className="profile-page">
      <div className="personalization-heading">
        <div>
          <div className="analytics-eyebrow"><span className="eyebrow-line" /> PERSONNALISATION</div>
          <h1>Votre <span>profil</span></h1>
          <p>Choisissez les thèmes qui vous intéressent pour préparer votre sélection d’articles.</p>
        </div>
        <div className="profile-avatar" aria-hidden="true">G3</div>
      </div>

      {error && <div className="profile-error" role="alert"><span>{error}</span><button type="button" onClick={reload}>Réessayer</button></div>}

      {isLoading ? (
        <div className="profile-loading" role="status"><span className="loading-spinner" /> Chargement de vos préférences…</div>
      ) : (
        <>
          <section className="profile-card" aria-labelledby="interests-heading">
            <div className="profile-card__heading">
              <div>
                <span className="section-kicker">VOTRE SÉLECTION</span>
                <h2 id="interests-heading">Centres d’intérêt</h2>
                <p>Sélectionnez une ou plusieurs catégories. Vous pourrez modifier ces choix à tout moment.</p>
              </div>
              <span className="selected-count">{selectedInterests.length} sélectionnée{selectedInterests.length > 1 ? 's' : ''}</span>
            </div>

            {selectedInterests.length === 0 && (
              <div className="profile-empty" role="status">
                <span className="profile-empty__icon">✳</span>
                <div><strong>Aucun centre d’intérêt sélectionné</strong><p>Choisissez au moins un thème pour recevoir une sélection personnalisée.</p></div>
              </div>
            )}

            <div className="interest-options">
              {articleCategories.map((category) => {
                const selected = selectedInterests.includes(category)
                return (
                  <label key={category} className={`interest-option${selected ? ' interest-option--selected' : ''}`}>
                    <input type="checkbox" checked={selected} onChange={() => toggleCategory(category)} />
                    <span className={`interest-option__marker interest-option__marker--${category.toLowerCase().replace('/', '-')}`}><CategoryShape category={category} /></span>
                    <span className="interest-option__text"><strong>{category}</strong><span>{categoryDescriptions[category]}</span></span>
                    <span className="interest-option__check" aria-hidden="true">✓</span>
                  </label>
                )
              })}
            </div>

            <div className="profile-card__footer">
              <span className="profile-storage-note"><LockIcon /> Préférences conservées dans ce navigateur</span>
              <div className="profile-actions">
                {saved && <span className="save-confirmation" role="status">Préférences enregistrées</span>}
                <button type="button" className="save-profile-button" disabled={!isDirty || isSaving} onClick={handleSave}>
                  {isSaving ? 'Enregistrement…' : 'Enregistrer mes choix'}
                </button>
              </div>
            </div>
          </section>

          <section className="profile-next-step">
            <div className="profile-next-step__icon"><SparkleIcon /></div>
            <div><strong>Votre sélection vous attend</strong><p>Retrouvez les articles associés à vos thèmes dans la rubrique « Pour vous ».</p></div>
            <Link to="/recommendations" className="profile-next-step__link">Voir ma sélection <ArrowIcon /></Link>
          </section>
          <p className="profile-demo-note">La personnalisation de cette démonstration repose sur les catégories des articles fictifs. Aucun profil n’est envoyé à un serveur.</p>
        </>
      )}
    </div>
  )
}

function sameCategories(first: ArticleCategory[], second: ArticleCategory[]) {
  return first.length === second.length && first.every((category) => second.includes(category))
}

function CategoryShape({ category }: { category: ArticleCategory }) {
  if (category === 'World') return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.4"/><path d="M3.5 8h13M3.5 12h13M10 3c1.7 1.8 2.5 4.1 2.5 7s-.8 5.2-2.5 7c-1.7-1.8-2.5-4.1-2.5-7S8.3 4.8 10 3Z" stroke="currentColor" strokeWidth="1.2"/></svg>
  if (category === 'Sports') return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><circle cx="10" cy="10" r="7" stroke="currentColor" strokeWidth="1.4"/><path d="m10 6.5 3 2.2-1.1 3.5H8.1L7 8.7l3-2.2Z" stroke="currentColor" strokeWidth="1.2"/><path d="m10 6.5-.8-3m4 5.2 3-.8m-4.3 4.3.7 3m-4.5-3-2.5 1.8M7 8.7l-3-.8" stroke="currentColor" strokeWidth="1.2"/></svg>
  if (category === 'Business') return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="M3 16V9m4 7V5m4 11v-4m4 4V7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/><path d="M2 17.5h16" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><rect x="5" y="5" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.4"/><path d="M8 8h4v4H8zM2.5 7h2m-2 3h2m-2 3h2m11-6h2m-2 3h2m-2 3h2M7 2.5v2m3-2v2m3-2v2m-6 11v2m3-2v2m3-2v2" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>
}

function LockIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.2"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" strokeWidth="1.2"/></svg>
}

function SparkleIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="M8 1.5 9.7 6.3 14.5 8l-4.8 1.7L8 14.5l-1.7-4.8L1.5 8l4.8-1.7L8 1.5Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" /></svg>
}

function ArrowIcon() {
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none"><path d="M3.5 8h9m0 0L8.8 4.3M12.5 8l-3.7 3.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
