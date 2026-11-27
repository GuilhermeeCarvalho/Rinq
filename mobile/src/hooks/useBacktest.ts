import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { BacktestDTO } from '../api/client'
import type { SeasonKey } from '../theme/types'

/** O backtest muda poucas vezes por dia: uma busca por temporada por sessão basta. */
const cache = new Map<SeasonKey, Promise<BacktestDTO>>()

export function useBacktest(season: SeasonKey): BacktestDTO | null {
  const [backtest, setBacktest] = useState<BacktestDTO | null>(null)

  useEffect(() => {
    let active = true
    let request = cache.get(season)
    if (!request) {
      request = api.getBacktest(season)
      request.catch(() => cache.delete(season))
      cache.set(season, request)
    }
    request.then((data) => active && setBacktest(data)).catch(() => active && setBacktest(null))
    return () => {
      active = false
    }
  }, [season])

  return backtest
}
