import type { Article } from '../types/article'

/** Fictional sample stories for the interface. This is not the full AG News corpus. */
export const demoArticles: Article[] = [
  {
    id: 'world-coastal-cities',
    title: 'Les villes côtières repensent leurs quais face aux grandes marées',
    summary:
      'Plusieurs communes pilotes associent urbanistes et habitants pour adapter leurs promenades, leurs transports et leurs espaces publics.',
    category: 'World',
    publishedAt: '2026-12-15T08:40:00.000Z',
    imageUrl: '/images/world.svg',
    imageAlt: 'Illustration de villes et de paysages autour du monde',
    source: 'Le Courrier du Monde',
    readTime: 4,
  },
  {
    id: 'sports-womens-final',
    title: 'Une finale disputée ouvre une nouvelle saison de records',
    summary:
      'Les deux équipes ont livré un match serré, porté par une défense solide et une fin de rencontre particulièrement intense.',
    category: 'Sports',
    publishedAt: '2026-12-15T07:25:00.000Z',
    imageUrl: '/images/sports.svg',
    imageAlt: 'Illustration abstraite d’un ballon sur un terrain sportif',
    source: 'Le Vestiaire',
    readTime: 3,
  },
  {
    id: 'business-local-markets',
    title: 'Les marchés de proximité accélèrent leur virage numérique',
    summary:
      'De petites entreprises testent des outils de gestion communs pour mieux prévoir les stocks et simplifier les commandes.',
    category: 'Business',
    publishedAt: '2026-12-14T17:10:00.000Z',
    imageUrl: '/images/business.svg',
    imageAlt: 'Illustration de graphiques et de courbes économiques',
    source: 'Économie & Territoires',
    readTime: 5,
  },
  {
    id: 'tech-open-energy-grid',
    title: 'Un réseau énergétique expérimental mise sur des capteurs ouverts',
    summary:
      'Des laboratoires et des collectivités évaluent une plateforme partagée pour suivre la consommation à l’échelle d’un quartier.',
    category: 'Sci/Tech',
    publishedAt: '2026-12-14T14:05:00.000Z',
    imageUrl: '/images/technology.svg',
    imageAlt: 'Illustration de circuits et de nœuds technologiques',
    source: 'Demain Science',
    readTime: 6,
  },
  {
    id: 'world-library-network',
    title: 'Un réseau de bibliothèques relie les petites villes rurales',
    summary:
      'Un programme pilote mutualise les collections et les services de prêt entre des établissements éloignés les uns des autres.',
    category: 'World',
    publishedAt: '2026-12-14T11:30:00.000Z',
    imageUrl: '/images/world.svg',
    imageAlt: 'Illustration de paysages et de repères internationaux',
    source: 'Le Courrier du Monde',
    readTime: 4,
  },
  {
    id: 'sports-community-courts',
    title: 'Des terrains partagés rapprochent clubs et quartiers',
    summary:
      'Une initiative locale ouvre les installations sportives aux écoles et aux associations en dehors des heures de match.',
    category: 'Sports',
    publishedAt: '2026-12-13T16:20:00.000Z',
    imageUrl: '/images/sports.svg',
    imageAlt: 'Illustration graphique d’un terrain sportif',
    source: 'Le Vestiaire',
    readTime: 3,
  },
  {
    id: 'business-repair-coops',
    title: 'Les ateliers de réparation coopératifs gagnent du terrain',
    summary:
      'De nouveaux collectifs s’organisent autour de formations courtes et de pièces partagées pour prolonger la vie des équipements.',
    category: 'Business',
    publishedAt: '2026-12-13T12:00:00.000Z',
    imageUrl: '/images/business.svg',
    imageAlt: 'Illustration de tendances commerciales et de croissance',
    source: 'Économie & Territoires',
    readTime: 4,
  },
  {
    id: 'tech-accessible-maps',
    title: 'De nouvelles cartes numériques décrivent l’accessibilité urbaine',
    summary:
      'Une équipe de recherche combine relevés de terrain et données ouvertes pour mieux renseigner les parcours accessibles.',
    category: 'Sci/Tech',
    publishedAt: '2026-12-12T09:15:00.000Z',
    imageUrl: '/images/technology.svg',
    imageAlt: 'Illustration d’un réseau numérique et de données ouvertes',
    source: 'Demain Science',
    readTime: 5,
  },
]
