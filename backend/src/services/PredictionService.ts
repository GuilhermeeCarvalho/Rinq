import { PredictionModel } from '../models/PredictionModel.js'
import type { PredictionRow, ScorePredictionInput } from '../models/PredictionModel.js'
import { FightModel } from '../models/FightModel.js'
import { EspnMmaService, espnFightId } from './EspnMmaService.js'
import { PredictionStatus } from '../../generated/prisma/enums.js'
import type { PredictionMethod } from '../../generated/prisma/enums.js'

/**
 * "Você vs máquina": como um palpite vira pontos e precisão.
 *
 *  pontos   = 10 pelo vencedor; +5 pelo método (se acertou o vencedor);
 *             +5 pelo round (se acertou vencedor e método, e não foi decisão)
 *  brier    = (certeza − acertou)²  → 0 é perfeito, 0.25 é chutar 50%
 *  máquina  = o mesmo cálculo com a chance que o simulador dava ao vencedor escolhido
 *
 * O ranking usa a precisão (Brier), não as moedas: premia quem analisa bem,
 * não quem arrisca mais.
 */

export interface FightResult {
  /** null = empate. */
  winnerId: string | null
  method: PredictionMethod | null
  round: number | null
  /** Sem resultado esportivo (no contest/cancelada): palpite anulado. */
  isVoid: boolean
}

/** Uma vez por minuto basta: evita bater na ESPN a cada abertura de tela. */
const SETTLE_INTERVAL_MS = 60_000
/** Margem depois do horário marcado antes de procurar o resultado. */
const RESULT_GRACE_MS = 15 * 60_000

let lastSettle = 0
let settling: Promise<void> | null = null

function round(value: number): number {
  return Math.round(value * 10_000) / 10_000
}

/** Índice de 0 a 100 para o app: 50 = chutar sempre 50%, 100 = perfeito. */
export function precisionIndex(brier: number): number {
  return Math.max(0, Math.min(100, Math.round(100 * (1 - 2 * brier))))
}

export class PredictionService {
  static score(prediction: PredictionRow, result: FightResult): ScorePredictionInput {
    if (result.isVoid) {
      return { status: PredictionStatus.VOID, actualWinnerId: null, actualMethod: null, actualRound: null, points: null, brier: null, modelBrier: null }
    }
    const won = result.winnerId === prediction.pickedWinnerId ? 1 : 0
    const methodHit = won === 1 && prediction.pickedMethod !== null && prediction.pickedMethod === result.method
    const roundHit = methodHit && result.method !== 'DECISION' && prediction.pickedRound !== null &&
      prediction.pickedRound === result.round

    return {
      status: PredictionStatus.SCORED,
      actualWinnerId: result.winnerId,
      actualMethod: result.method,
      actualRound: result.round,
      points: won * 10 + (methodHit ? 5 : 0) + (roundHit ? 5 : 0),
      brier: round((prediction.confidence / 100 - won) ** 2),
      modelBrier: round((prediction.modelProbability - won) ** 2),
    }
  }

  static async readResult(fightId: string): Promise<FightResult | null> {
    if (espnFightId.test(fightId)) {
      const official = await EspnMmaService.readResult(fightId).catch(() => null)
      const result = official?.result
      if (!result) return null
      if (result.outcome === 'NO_CONTEST' || result.outcome === 'CANCELLED') {
        return { winnerId: null, method: null, round: null, isVoid: true }
      }
      return { winnerId: result.winnerId, method: official.method, round: official.round, isVoid: false }
    }
    const fight = await FightModel.findById(fightId)
    if (!fight) return { winnerId: null, method: null, round: null, isVoid: true }
    if (!fight.isFinished) return null
    // Galos: o admin só registra o vencedor (ou empate).
    return { winnerId: fight.winnerId, method: null, round: null, isVoid: false }
  }

  /** Pontua palpites de lutas que já terminaram. Chamado de forma preguiçosa pelas rotas de leitura. */
  static settleDue(): Promise<void> {
    if (settling) return settling
    if (Date.now() - lastSettle < SETTLE_INTERVAL_MS) return Promise.resolve()
    lastSettle = Date.now()
    settling = (async () => {
      const due = await PredictionModel.listDue(new Date(Date.now() - RESULT_GRACE_MS))
      const byFight = new Map<string, PredictionRow[]>()
      for (const prediction of due) {
        byFight.set(prediction.fightId, [...(byFight.get(prediction.fightId) ?? []), prediction])
      }
      for (const [fightId, predictions] of [...byFight].slice(0, 25)) {
        const result = await PredictionService.readResult(fightId)
        if (!result) continue
        await PredictionModel.scoreFight(
          fightId,
          predictions.map((prediction) => ({ id: prediction.id, data: PredictionService.score(prediction, result) })),
        )
      }
    })().finally(() => {
      settling = null
    })
    return settling
  }
}
