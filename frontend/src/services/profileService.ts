import { articleCategories, type ArticleCategory } from '../types/article'
import type { UserProfile } from '../types/profile'

const PROFILE_STORAGE_KEY = 'intelligent-news-explorer:user-profile'

export function readUserProfile(): UserProfile {
  if (typeof window === 'undefined') return { interests: [] }

  const storedProfile = window.localStorage.getItem(PROFILE_STORAGE_KEY)
  if (!storedProfile) return { interests: [] }

  try {
    const parsedProfile = JSON.parse(storedProfile) as Partial<UserProfile>
    const interests = Array.isArray(parsedProfile.interests)
      ? parsedProfile.interests.filter(isArticleCategory)
      : []
    return { interests: [...new Set(interests)] }
  } catch {
    return { interests: [] }
  }
}

export function saveUserProfile(interests: readonly ArticleCategory[]): UserProfile {
  const profile: UserProfile = { interests: [...new Set(interests.filter(isArticleCategory))] }

  if (typeof window === 'undefined') {
    throw new Error('Le stockage du profil est indisponible dans cet environnement.')
  }

  window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile))
  return profile
}

export function toggleInterestSelection(
  currentInterests: readonly ArticleCategory[],
  category: ArticleCategory,
): ArticleCategory[] {
  return currentInterests.includes(category)
    ? currentInterests.filter((interest) => interest !== category)
    : [...currentInterests, category]
}

function isArticleCategory(value: unknown): value is ArticleCategory {
  return typeof value === 'string' && articleCategories.some((category) => category === value)
}
