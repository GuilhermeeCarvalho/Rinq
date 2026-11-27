import type { FightDTO } from './FightView.js'
import { FightSimulationService, ROUND_SECONDS, ROUNDS } from '../services/FightSimulationService.js'
import type { FighterAttributes, Forecast, SimulationResult } from '../services/FightSimulationService.js'
import type { Backtest, Factor } from '../services/FightInsightService.js'

export interface SimulationDTO {
  fightId: string
  seasonType: FightDTO['seasonType']
  competitors: {
    a: { id: string; name: string; attributes: FighterAttributes }
    b: { id: string; name: string; attributes: FighterAttributes }
  }
  /** Monte Carlo: o que acontece quando a mesma luta roda milhares de vezes. */
  forecast: Forecast & {
    fairOdds: { a: number | null; b: number | null }
    cardOdds: { a: number; b: number }
  }
  /** Por que o modelo pensa assim: maiores diferenças de atributo e o dado real por trás. */
  factors: Factor[]
  /** Uma luta específica, evento a evento, para o app animar. */
  replay: SimulationResult & { seed: number; rounds: number; roundSeconds: number }
}

export class SimulationView {
  static render(input: {
    fight: FightDTO
    attributes: { a: FighterAttributes; b: FighterAttributes }
    forecast: Forecast
    factors: Factor[]
    replay: SimulationResult
    seed: number
  }): SimulationDTO {
    const { fight, attributes, forecast, factors, replay, seed } = input
    return {
      fightId: fight.id,
      seasonType: fight.seasonType,
      competitors: {
        a: { id: fight.competitorA.id, name: fight.competitorA.name, attributes: attributes.a },
        b: { id: fight.competitorB.id, name: fight.competitorB.name, attributes: attributes.b },
      },
      forecast: {
        ...forecast,
        fairOdds: {
          a: FightSimulationService.fairOdd(forecast.probability.a),
          b: FightSimulationService.fairOdd(forecast.probability.b),
        },
        cardOdds: { a: fight.odds.a, b: fight.odds.b },
      },
      factors,
      replay: { ...replay, seed, rounds: ROUNDS, roundSeconds: ROUND_SECONDS },
    }
  }

  static renderBacktest(backtest: Backtest): Backtest {
    return backtest
  }
}
