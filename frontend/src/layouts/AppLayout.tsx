import { useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { trackEvent } from '../analytics/tracking'
import { connectedSourcesLabel, hasConnectedSource, sectionDataStatus } from '../services/dataSources'

export function AppLayout() {
  const location = useLocation()
  const lastTrackedPath = useRef<string | null>(null)

  useEffect(() => {
    if (lastTrackedPath.current === location.pathname) return
    lastTrackedPath.current = location.pathname
    void trackEvent('page_view', { page_path: location.pathname })
  }, [location.pathname])

  const currentSection = location.pathname.startsWith('/analytics')
    ? 'Analytics'
    : location.pathname.startsWith('/profile')
      ? 'Mon profil'
      : location.pathname.startsWith('/recommendations')
        ? 'Recommandations'
        : location.pathname.startsWith('/press-review')
          ? 'Revue de presse'
        : 'Explorer'
  const dataStatus = sectionDataStatus(location.pathname)

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink to="/" className="brand" aria-label="Newsroom, accueil">
          <span className="brand-mark"><BrandIcon /></span>
          <span className="brand-name">newsroom<span>.</span></span>
        </NavLink>

        <div className="sidebar-caption">ESPACE DE TRAVAIL</div>
        <nav className="primary-nav" aria-label="Navigation principale">
          <NavLink to="/" end className={({ isActive }) => `nav-item${isActive ? ' nav-item--active' : ''}`}>
            <CompassIcon />
            <span>Explorer</span>
            <span className="nav-item__indicator" />
          </NavLink>
          <NavLink to="/recommendations" className={({ isActive }) => `nav-item${isActive ? ' nav-item--active' : ''}`}>
            <SectionIcon index={0} />
            <span>Recommandations</span>
            <span className="nav-item__indicator" />
          </NavLink>
          <NavLink to="/profile" className={({ isActive }) => `nav-item${isActive ? ' nav-item--active' : ''}`}>
            <SectionIcon index={2} />
            <span>Mon profil</span>
            <span className="nav-item__indicator" />
          </NavLink>
          <NavLink to="/press-review" className={({ isActive }) => `nav-item${isActive ? ' nav-item--active' : ''}`}>
            <SectionIcon index={1} />
            <span>Revue de presse</span>
            <span className="nav-item__indicator" />
          </NavLink>
          <NavLink to="/analytics" className={({ isActive }) => `nav-item${isActive ? ' nav-item--active' : ''}`}>
            <SectionIcon index={3} />
            <span>Analytics</span>
            <span className="nav-item__indicator" />
          </NavLink>
        </nav>

        <div className="sidebar-bottom">
          {hasConnectedSource ? (
            <div className="demo-card demo-card--live">
              <span className="demo-card__spark">◉</span>
              <div>
                <strong>Corpus AG News</strong>
                <p>{connectedSourcesLabel()} connectés.</p>
              </div>
            </div>
          ) : (
            <div className="demo-card">
              <span className="demo-card__spark">✳</span>
              <div>
                <strong>Mode démonstration</strong>
                <p>Articles fictifs pour explorer l’interface.</p>
              </div>
            </div>
          )}
          <div className="workspace-user">
            <div className="user-avatar" aria-hidden="true">G3</div>
            <div className="workspace-user__text">
              <strong>Groupe 3</strong>
              <span>FST Marrakech · NLP</span>
            </div>
            <span className="online-dot" aria-label="En ligne" />
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-separator">/</span><strong>{currentSection}</strong></div>
          <div className={`topbar-status${dataStatus.live ? '' : ' topbar-status--demo'}`}><span className="status-dot" /> {dataStatus.label}</div>
        </header>
        <main className="page-content">
          <Outlet />
        </main>
        <footer className="site-footer">
          <span>Newsroom <span className="footer-dot">·</span> Explorateur d’actualités intelligentes</span>
          <span>{hasConnectedSource ? `Corpus AG News (historique) — ${connectedSourcesLabel()}` : 'Contenu fictif — corpus AG News complet non chargé'}</span>
        </footer>
      </div>
    </div>
  )
}

function BrandIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" fill="none">
      <rect x="2" y="2" width="28" height="28" rx="9" fill="currentColor" />
      <path d="M9 21.5V10.5h3.1l7.8 7.3v-7.3H23v11h-3.1l-7.8-7.3v7.3H9Z" fill="white" />
      <circle cx="23.2" cy="9" r="2.3" fill="#A8F3D1" />
    </svg>
  )
}

function CompassIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
      <circle cx="10" cy="10" r="7.3" stroke="currentColor" strokeWidth="1.5" />
      <path d="m12.8 7.2-1.7 4-3.9 1.6 1.6-3.9 4-1.7Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  )
}

function SectionIcon({ index }: { index: number }) {
  const paths = [
    <><path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h8" /><circle cx="15.5" cy="14.5" r="2.5" /></>,
    <><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M6 8h8M6 11h5" /></>,
    <><circle cx="10" cy="7" r="3" /><path d="M4 17c.6-2.7 2.6-4 6-4s5.4 1.3 6 4" /></>,
    <><path d="M3 16V9m4 7V5m4 11v-4m4 4V7" /><path d="M2 17.5h16" /></>,
  ]

  return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">{paths[index]}</svg>
}
