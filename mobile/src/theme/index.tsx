import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, ApiError } from '../api/client'
import { getSeasonPreference, setSeasonPreference } from '../lib/seasonPreference'
import type { SeasonDTO } from '../api/client'
import { mmaTheme } from './mmaTheme'
import { robotTheme } from './robotTheme'
import type { AppTheme, SeasonKey, ThemeDictionary } from './types'

export const THEMES: Record<SeasonKey, AppTheme> = {
  HUMAN_MMA: mmaTheme,
  ROBOT_ROOSTER: robotTheme,
}

const FALLBACK_SEASON: SeasonKey = 'HUMAN_MMA'

interface ThemeContextValue {
  theme: AppTheme
  dictionary: ThemeDictionary
  season: SeasonDTO | null
  isLoading: boolean
  error: string | null
  refresh: () => Promise<void>
  /** Troca a temporada do app e lembra a escolha no aparelho. */
  selectSeason: (season: SeasonKey) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [activeKey, setActiveKey] = useState<SeasonKey>(FALLBACK_SEASON)
  const [hasPreference, setHasPreference] = useState(false)
  const selectSeason = useCallback((next: SeasonKey) => {
    setActiveKey(next)
    setHasPreference(true)
    void setSeasonPreference(next)
  }, [])
  const [season, setSeason] = useState<SeasonDTO | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setIsLoading(true)
    try {
      const data = await api.getSeason()
      setSeason(data)
      setError(null)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Falha ao carregar a temporada.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    void getSeasonPreference().then((stored) => {
      if (!stored) return
      setActiveKey(stored)
      setHasPreference(true)
    })
  }, [refresh])

  // Sem escolha salva, o app abre na temporada padrão divulgada pela API.
  useEffect(() => {
    if (!hasPreference && season) setActiveKey(season.seasonType)
  }, [hasPreference, season])

  const theme = THEMES[activeKey]

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      dictionary: theme.dictionary,
      season,
      isLoading,
      error,
      refresh,
      selectSeason,
    }),
    [theme, season, isLoading, error, refresh, selectSeason],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useSeasonTheme(): ThemeContextValue {
  const context = useContext(ThemeContext)
  if (!context) throw new Error('useSeasonTheme precisa estar dentro de <ThemeProvider>.')
  return context
}

export function useTheme(): AppTheme {
  return useSeasonTheme().theme
}

export function useDictionary(): ThemeDictionary {
  return useSeasonTheme().dictionary
}

export type { AppTheme, SeasonKey, ThemeDictionary }
