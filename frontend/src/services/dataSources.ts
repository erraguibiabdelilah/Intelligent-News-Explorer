import { articlesMode } from './articleService'
import { recommendationProviderMode } from './mlRecommendationProvider'
import { pressReviewMode } from './pressReviewService'

/** Sources réellement branchées, d’après la configuration Vite. */
export const connectedSources = {
  ml: recommendationProviderMode === 'ml',
  llm: pressReviewMode === 'api',
  corpus: articlesMode === 'api',
}

export const hasConnectedSource = connectedSources.ml || connectedSources.llm || connectedSources.corpus

export type SectionDataStatus = { label: string; live: boolean }

/** Origine des données affichées dans la section courante (badge de la barre supérieure). */
export function sectionDataStatus(pathname: string): SectionDataStatus {
  if (pathname.startsWith('/press-review')) {
    return connectedSources.llm
      ? { label: 'Corpus AG News · LLM local', live: true }
      : { label: 'Données de démonstration', live: false }
  }
  if (pathname.startsWith('/recommendations')) {
    return connectedSources.ml
      ? { label: 'Corpus AG News · modèle ML', live: true }
      : { label: 'Données de démonstration', live: false }
  }
  if (pathname.startsWith('/analytics')) {
    return { label: 'Interactions enregistrées', live: true }
  }
  if (pathname.startsWith('/profile')) {
    return { label: 'Préférences locales', live: true }
  }
  return connectedSources.corpus
    ? { label: 'Corpus AG News · recherche plein texte', live: true }
    : { label: 'Articles de démonstration', live: false }
}

/** Libellé des sources connectées, pour la barre latérale et le pied de page. */
export function connectedSourcesLabel(): string {
  const parts = [connectedSources.ml && 'modèle ML', connectedSources.llm && 'LLM local (Ollama)'].filter(Boolean)
  return parts.length > 0 ? parts.join(' et ') : 'API du corpus'
}
