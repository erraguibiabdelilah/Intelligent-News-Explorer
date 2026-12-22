import { useEffect, useState, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { analyticsApi } from '../analytics/tracking'
import type { AgentFeedbackMetrics, AnalyticsDashboardData, AnalyticsDateRange, PopularArticle } from '../analytics/analyticsApi'
import { demoArticles } from '../data/demoArticles'
import { connectedSources } from '../services/dataSources'
import { getCorpusArticle } from '../services/articleService'
import type { Article } from '../types/article'

const demoArticlesById = new Map(demoArticles.map((article) => [article.id, article]))

export function AnalyticsPage() {
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [appliedRange, setAppliedRange] = useState<AnalyticsDateRange>({})
  const [retryCount, setRetryCount] = useState(0)
  const [data, setData] = useState<AnalyticsDashboardData | null>(null)
  const [agentFeedback, setAgentFeedback] = useState<AgentFeedbackMetrics | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [corpusArticles, setCorpusArticles] = useState<Map<string, Article>>(new Map())
  const articleById = (id: string) => demoArticlesById.get(id) ?? corpusArticles.get(id)

  // Les articles du corpus (identifiants « ag_… ») sont résolus par l'API pour afficher leur titre.
  useEffect(() => {
    if (!data) return
    const ids = [...new Set([...data.popularArticles.map((row) => row.article_id), ...data.recommendations.by_article.map((row) => row.article_id)])]
      .filter((id) => id.startsWith('ag_'))
    if (ids.length === 0) return
    const controller = new AbortController()
    void Promise.all(ids.map((id) => getCorpusArticle(id, controller.signal))).then((articles) => {
      if (controller.signal.aborted) return
      setCorpusArticles(new Map(articles.filter((article): article is Article => article !== null).map((article) => [article.id, article])))
    })
    return () => controller.abort()
  }, [data])

  useEffect(() => {
    let isCurrentRequest = true
    void analyticsApi.getAgentFeedback(appliedRange).then((feedback) => {
      if (isCurrentRequest) setAgentFeedback(feedback)
    })
    void analyticsApi.getDashboard(appliedRange).then((result) => {
      if (!isCurrentRequest) return
      setData(result)
      setError(null)
    }).catch((requestError: unknown) => {
      if (!isCurrentRequest) return
      setError(requestError instanceof Error ? requestError.message : 'Le Dashboard Analytics n’a pas pu être chargé.')
    }).finally(() => {
      if (isCurrentRequest) setIsLoading(false)
    })
    return () => { isCurrentRequest = false }
  }, [appliedRange, retryCount])

  function applyPeriod() {
    if (startDate && endDate && startDate > endDate) {
      setError('La date de début doit précéder ou être égale à la date de fin.')
      return
    }
    setError(null)
    setIsLoading(true)
    setAppliedRange({ startDate: startDate || undefined, endDate: endDate || undefined })
  }

  function retry() {
    setError(null)
    setIsLoading(true)
    setRetryCount((current) => current + 1)
  }

  const periodLabel = appliedRange.startDate || appliedRange.endDate
    ? `${appliedRange.startDate || 'Sans début'} — ${appliedRange.endDate || 'Sans fin'}`
    : 'Toute la période disponible'

  return (
    <div className="analytics-page">
      <div className="analytics-heading">
        <div>
          <div className="analytics-eyebrow"><span className="eyebrow-line" /> WEB ANALYTICS · ÉVÉNEMENTS SQLITE</div>
          <h1>Dashboard <span>Analytics</span></h1>
          <p>Activité enregistrée par le service Analytics, sans statistiques simulées.</p>
        </div>
        <div className="analytics-period"><CalendarIcon /> {periodLabel}</div>
      </div>

      <div className="analytics-demo-banner" role="note">
        <span className="analytics-demo-icon">i</span>
        <span>{connectedSources.corpus
          ? 'Statistiques calculées uniquement à partir des interactions réellement enregistrées. Le type de contenu indique si l’article vient du corpus AG News ou des données de démonstration.'
          : 'Statistiques calculées à partir des interactions réellement enregistrées sur les articles de démonstration. Elles ne représentent pas encore l’utilisation du corpus AG News réel.'}</span>
      </div>

      <section className="analytics-filter-panel" aria-label="Filtrer les statistiques par période">
        <label><span>Du</span><input type="date" value={startDate} max={endDate || undefined} onChange={(event) => setStartDate(event.target.value)} /></label>
        <label><span>Au</span><input type="date" value={endDate} min={startDate || undefined} onChange={(event) => setEndDate(event.target.value)} /></label>
        <button type="button" onClick={applyPeriod} disabled={isLoading}>Appliquer la période</button>
        <button type="button" className="analytics-reset-button" onClick={() => { setStartDate(''); setEndDate(''); setError(null); setIsLoading(true); setAppliedRange({}) }} disabled={isLoading}>Tout afficher</button>
      </section>

      {isLoading && <div className="analytics-state" role="status"><span className="loading-spinner" /> Chargement des événements enregistrés…</div>}

      {!isLoading && error && (
        <div className="analytics-error" role="alert">
          <div><strong>Les indicateurs n’ont pas pu être chargés.</strong><p>{error}</p></div>
          <button type="button" onClick={retry}>Réessayer</button>
        </div>
      )}

      {!isLoading && !error && data && (
        <>
          <div className="analytics-provenance">
            <span className="analytics-provenance__live"><i /> Interactions réellement enregistrées</span>
            <span>Les événements artificiels marqués <code>data_mode: demo</code> sont exclus.</span>
          </div>

          <section className="analytics-kpis" aria-label="Indicateurs clés">
            <KpiCard label="Visites" value={data.overview.visits} caption="pages consultées" icon={<EyeIcon />} tone="green" />
            <KpiCard label="Consultations" value={data.overview.article_views} caption="détails d’articles ouverts" icon={<DocumentIcon />} tone="blue" />
            <KpiCard label="Recherches" value={data.overview.searches} caption="recherches enregistrées" icon={<SearchIcon />} tone="purple" />
            <KpiCard label="Sessions" value={data.overview.distinct_sessions} caption="sessions anonymes distinctes" icon={<SessionIcon />} tone="amber" />
            <KpiCard label="Impressions" value={data.recommendations.impressions} caption="recommandations visibles" icon={<ImpressionIcon />} tone="green" />
            <KpiCard label="Clics recommandation" value={data.recommendations.clicks} caption="clics appariés aux impressions" icon={<ClickIcon />} tone="rose" />
            <KpiCard label="CTR recommandations" value={`${formatNumber(data.recommendations.ctr_percent)} %`} caption="clics ÷ impressions × 100" icon={<PercentIcon />} tone="purple" />
            {agentFeedback && <KpiCard label="Satisfaction agent" value={agentFeedback.total ? `${formatNumber(agentFeedback.satisfaction_percent)} %` : '—'} caption={`${agentFeedback.useful} utile · ${agentFeedback.not_useful} pas utile`} icon={<ActivityIcon />} tone="green" />}
          </section>

          {data.overview.recorded_events === 0 ? (
            <section className="analytics-empty" role="status">
              <span className="analytics-empty__icon"><ActivityIcon /></span>
              <h2>Aucune interaction enregistrée pour cette période</h2>
              <p>Consultez un article, effectuez une recherche ou ouvrez la rubrique « Pour vous ». Les indicateurs apparaîtront ici après l’enregistrement des interactions par le service Analytics.</p>
              <span>Aucun événement de démonstration n’est créé pour remplir ce tableau de bord.</span>
            </section>
          ) : (
            <section className="analytics-chart-grid" aria-label="Classements calculés depuis les interactions">
              <article className="analytics-panel">
                <PanelHeading title="Articles les plus consultés" subtitle="Consultations d’articles réellement enregistrées" />
                {data.popularArticles.length ? (
                  <div className="analytics-ranking-chart analytics-ranking-chart--articles" role="img" aria-label="Graphique des articles les plus consultés">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.popularArticles.slice(0, 8).map((article) => ({
                        label: shortLabel(articleById(article.article_id)?.title ?? article.article_id),
                        views: article.views,
                      }))} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
                        <CartesianGrid horizontal={false} stroke="#edf1ef" />
                        <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#87948f', fontSize: 9 }} />
                        <YAxis type="category" dataKey="label" width={116} axisLine={false} tickLine={false} tick={{ fill: '#687a73', fontSize: 8 }} />
                        <Tooltip formatter={(value) => [`${Number(value).toLocaleString('fr-FR')}`, 'Consultations']} />
                        <Bar dataKey="views" fill="#39836a" radius={[0, 4, 4, 0]} maxBarSize={18} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : <p className="analytics-panel-empty">Aucune consultation d’article enregistrée sur cette période.</p>}
                {data.popularArticles.length > 0 && <div className="analytics-table-wrap"><table className="analytics-table">
                    <thead><tr><th>Article</th><th>Type de contenu</th><th>Consultations</th></tr></thead>
                    <tbody>{data.popularArticles.map((article) => <ArticleRow key={article.article_id} article={article} details={articleById(article.article_id)} />)}</tbody>
                  </table></div>}
              </article>

              <article className="analytics-panel">
                <PanelHeading title="Catégories populaires" subtitle="Classement par clics sur les catégories" />
                {data.popularCategories.length ? (
                  <div className="analytics-ranking-chart analytics-ranking-chart--categories" role="img" aria-label="Graphique des clics par catégorie">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={data.popularCategories} margin={{ top: 12, right: 8, bottom: 0, left: -18 }}>
                        <CartesianGrid vertical={false} stroke="#edf1ef" />
                        <XAxis dataKey="category_id" axisLine={false} tickLine={false} tick={{ fill: '#687a73', fontSize: 8 }} />
                        <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#87948f', fontSize: 9 }} />
                        <Tooltip formatter={(value) => [`${Number(value).toLocaleString('fr-FR')}`, 'Clics']} />
                        <Bar dataKey="clicks" fill="#7184b5" radius={[4, 4, 0, 0]} maxBarSize={34} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : <p className="analytics-panel-empty">Aucun clic de catégorie enregistré sur cette période.</p>}
                {data.popularCategories.length > 0 && <div className="analytics-category-list">{data.popularCategories.map((category) => (
                    <div className="analytics-category-row" key={category.category_id}>
                      <span>{category.category_id}</span><strong>{category.clicks.toLocaleString('fr-FR')} clic{category.clicks === 1 ? '' : 's'}</strong>
                    </div>
                  ))}</div>}
              </article>

              <article className="analytics-panel analytics-panel--wide">
                <PanelHeading title="Performance des recommandations" subtitle="Clics appariés à une impression de la même session et du même article" />
                {data.recommendations.by_article.length ? (
                  <div className="analytics-table-wrap"><table className="analytics-table">
                    <thead><tr><th>Article recommandé</th><th>Impressions</th><th>Clics</th><th>CTR</th></tr></thead>
                    <tbody>{data.recommendations.by_article.map((row) => {
                      const article = articleById(row.article_id)
                      const isDemo = demoArticlesById.has(row.article_id)
                      const isDemoContent = row.content_mode === 'demo' || (row.content_mode === 'unknown' && isDemo)
                      const modeLabel = isDemoContent
                        ? 'Article de démonstration' : row.content_mode === 'real' ? 'Corpus/API' : row.content_mode === 'mixed' ? 'Contenu mixte' : 'Origine non précisée'
                      return <tr key={row.article_id}>
                        <td><strong>{article?.title ?? row.article_id}</strong><span className={`content-mode-badge${isDemoContent ? ' content-mode-badge--demo' : ''}`}>{modeLabel}</span></td>
                        <td>{row.impressions.toLocaleString('fr-FR')}</td><td>{row.clicks.toLocaleString('fr-FR')}</td><td>{formatNumber(row.ctr_percent)} %</td>
                      </tr>
                    })}</tbody>
                  </table></div>
                ) : <p className="analytics-panel-empty">Aucune impression de recommandation enregistrée sur cette période.</p>}
              </article>
            </section>
          )}
        </>
      )}
    </div>
  )
}

function ArticleRow({ article, details }: { article: PopularArticle; details?: Article }) {
  const sample = details
  const title = sample?.title ?? article.article_id
  const isDemoContent = article.content_mode === 'demo' || (article.content_mode === 'unknown' && demoArticlesById.has(article.article_id))
  const modeLabel = isDemoContent
    ? 'Article de démonstration'
    : article.content_mode === 'real' ? 'Corpus/API' : article.content_mode === 'mixed' ? 'Contenu mixte' : 'Origine non précisée'
  return <tr>
    <td><strong>{title}</strong><small>{sample ? `${sample.category} · ${sample.source}` : article.article_id}</small></td>
    <td><span className={`content-mode-badge${isDemoContent ? ' content-mode-badge--demo' : ''}`}>{modeLabel}</span></td>
    <td>{article.views.toLocaleString('fr-FR')}</td>
  </tr>
}

function KpiCard({ label, value, caption, icon, tone }: { label: string; value: number | string; caption: string; icon: ReactNode; tone: string }) {
  return <article className="kpi-card">
    <div className={`kpi-icon kpi-icon--${tone}`}>{icon}</div>
    <div className="kpi-label">{label}</div>
    <div className="kpi-value">{typeof value === 'number' ? value.toLocaleString('fr-FR') : value}</div>
    <div className="kpi-caption">{caption}</div>
  </article>
}

function PanelHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="panel-heading"><div><h2>{title}</h2><p>{subtitle}</p></div></div>
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(value)
}

function shortLabel(value: string) {
  return value.length > 25 ? `${value.slice(0, 22)}…` : value
}

function CalendarIcon() {
  return <svg aria-hidden="true" viewBox="0 0 18 18" fill="none"><rect x="2.5" y="4" width="13" height="11" rx="2" stroke="currentColor" strokeWidth="1.4"/><path d="M5.5 2.5v3M12.5 2.5v3M2.5 7.5h13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
}

function DocumentIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="M5 2.8h6.3l3.7 3.7v10.7H5V2.8Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/><path d="M11 3v4h4M7.5 10h5M7.5 13h5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
}

function EyeIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="M2.5 10s2.7-5 7.5-5 7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5Z" stroke="currentColor" strokeWidth="1.5"/><circle cx="10" cy="10" r="2.2" stroke="currentColor" strokeWidth="1.5"/></svg>
}

function SearchIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><circle cx="8.8" cy="8.8" r="5.8" stroke="currentColor" strokeWidth="1.5"/><path d="m13.2 13.2 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
}

function SessionIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><circle cx="7.5" cy="7" r="3" stroke="currentColor" strokeWidth="1.4"/><path d="M2.8 16c.5-2.5 2.1-3.7 4.7-3.7s4.2 1.2 4.7 3.7M13 5.2a2.7 2.7 0 0 1 0 5.1m1.2 2.2c1.7.5 2.7 1.6 3 3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
}

function ImpressionIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><rect x="3" y="3" width="14" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.4"/><path d="M6 10h8M10 6v8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
}

function ClickIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="m4 2.8 9.7 8.1-4.5.8 2.3 4.2-2.1 1.2-2.3-4.2-2.7 3.5L4 2.8Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round"/></svg>
}

function PercentIcon() {
  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><circle cx="5.5" cy="5.5" r="2.2" stroke="currentColor" strokeWidth="1.4"/><circle cx="14.5" cy="14.5" r="2.2" stroke="currentColor" strokeWidth="1.4"/><path d="m15.5 4.5-11 11" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/></svg>
}

function ActivityIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M3 12h4l2.2-6 4.1 12 2.4-6H21" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
}
