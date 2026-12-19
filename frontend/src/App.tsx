import { lazy, Suspense } from 'react'
import './App.css'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from './layouts/AppLayout'
import { HomePage } from './pages/HomePage'

const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((module) => ({ default: module.AnalyticsPage })))
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((module) => ({ default: module.ProfilePage })))
const RecommendationsPage = lazy(() => import('./pages/RecommendationsPage').then((module) => ({ default: module.RecommendationsPage })))
const PressReviewPage = lazy(() => import('./pages/PressReviewPage').then((module) => ({ default: module.PressReviewPage })))

function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="analytics" element={<Suspense fallback={<div className="route-loading">Chargement du dashboard…</div>}><AnalyticsPage /></Suspense>} />
        <Route path="profile" element={<Suspense fallback={<div className="route-loading">Chargement du profil…</div>}><ProfilePage /></Suspense>} />
        <Route path="recommendations" element={<Suspense fallback={<div className="route-loading">Préparation de votre sélection…</div>}><RecommendationsPage /></Suspense>} />
        <Route path="press-review" element={<Suspense fallback={<div className="route-loading">Chargement de la revue de presse…</div>}><PressReviewPage /></Suspense>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default App
