import { useCallback, useEffect, useState } from 'react'
import type { ArticleCategory } from '../types/article'
import { readUserProfile, saveUserProfile } from '../services/profileService'

export function useUserProfile() {
  const [interests, setInterests] = useState<ArticleCategory[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadProfile = useCallback(() => {
    setError(null)
    try {
      setInterests(readUserProfile().interests)
    } catch {
      setError('Les préférences locales ne sont pas accessibles. Vérifiez les paramètres de stockage du navigateur.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  const reload = useCallback(() => {
    setIsLoading(true)
    window.setTimeout(loadProfile, 0)
  }, [loadProfile])

  useEffect(() => {
    const timer = window.setTimeout(loadProfile, 0)
    return () => window.clearTimeout(timer)
  }, [loadProfile])

  const saveInterests = useCallback((nextInterests: readonly ArticleCategory[]) => {
    setIsSaving(true)
    setError(null)
    try {
      const profile = saveUserProfile(nextInterests)
      setInterests(profile.interests)
      return true
    } catch {
      setError('Impossible de sauvegarder les préférences dans ce navigateur. Réessayez après avoir autorisé le stockage local.')
      return false
    } finally {
      setIsSaving(false)
    }
  }, [])

  return { interests, isLoading, isSaving, error, reload, saveInterests }
}
