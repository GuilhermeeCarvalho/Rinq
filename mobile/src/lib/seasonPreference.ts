import { Platform } from 'react-native'
import * as SecureStore from 'expo-secure-store'
import type { SeasonKey } from '../theme/types'

const SEASON_KEY = 'rinq.season'

function isSeasonKey(value: string | null): value is SeasonKey {
  return value === 'HUMAN_MMA' || value === 'ROBOT_ROOSTER'
}

/** Temporada escolhida pelo usuário no seletor do topo (null = nunca escolheu). */
export async function getSeasonPreference(): Promise<SeasonKey | null> {
  const stored = Platform.OS === 'web'
    ? globalThis.localStorage.getItem(SEASON_KEY)
    : await SecureStore.getItemAsync(SEASON_KEY)
  return isSeasonKey(stored) ? stored : null
}

export async function setSeasonPreference(season: SeasonKey): Promise<void> {
  if (Platform.OS === 'web') {
    globalThis.localStorage.setItem(SEASON_KEY, season)
    return
  }
  await SecureStore.setItemAsync(SEASON_KEY, season)
}
