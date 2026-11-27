import type { PredictionMethod, PredictionStatus, SeasonType } from '../../generated/prisma/enums.js'
import type { PredictionRow } from '../models/PredictionModel.js'
import { precisionIndex } from '../services/PredictionService.js'

export interface PredictionDTO {
  id: string
  fightId: string
  seasonType: SeasonType
  scheduledAt: string
  competitorA: { id: string; name: string }
  competitorB: { id: string; name: string }
  pick: { winnerId: string; winnerName: string; method: PredictionMethod | null; round: number | null; confidence: number }
  /** Chance que a máquina dava ao mesmo vencedor. */
  modelProbability: number
  status: PredictionStatus
  result: {
    /** null = empate. */
    winnerName: string | null
    method: PredictionMethod | null
    round: number | null
    points: number
    winnerHit: boolean
    methodHit: boolean
    roundHit: boolean
    /** Quem chegou mais perto: você, a máquina ou empate. */
    versusMachine: 'YOU' | 'MACHINE' | 'TIE'
  } | null
  createdAt: string
}

export interface PredictionSummaryDTO {
  total: number
  pending: number
  scored: number
  hits: number
  accuracy: number | null
  /** 0–100: 50 = chutar sempre 50%, 100 = perfeito. */
  precision: number | null
  machinePrecision: number | null
  beatMachine: number
  points: number
  streak: number
  bestStreak: number
}

export interface LeaderboardEntryDTO {
  rank: number
  userId: string
  name: string
  predictions: number
  hits: number
  precision: number
  points: number
  beatMachine: number
  isMe: boolean
}

interface ScoredRow {
  userId: string
  points: number | null
  brier: number | null
  modelBrier: number | null
  actualWinnerId: string | null
  pickedWinnerId: string
  user: { name: string }
}

function average(values: number[]): number | null {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null
}

export class PredictionView {
  static render(row: PredictionRow): PredictionDTO {
    const scored = row.status === 'SCORED'
    const winnerHit = scored && row.actualWinnerId === row.pickedWinnerId
    const methodHit = winnerHit && row.pickedMethod !== null && row.pickedMethod === row.actualMethod
    const winnerName = row.actualWinnerId === row.competitorAId
      ? row.competitorAName
      : row.actualWinnerId === row.competitorBId ? row.competitorBName : null
    const brier = row.brier ?? 0
    const modelBrier = row.modelBrier ?? 0

    return {
      id: row.id,
      fightId: row.fightId,
      seasonType: row.seasonType,
      scheduledAt: row.scheduledAt.toISOString(),
      competitorA: { id: row.competitorAId, name: row.competitorAName },
      competitorB: { id: row.competitorBId, name: row.competitorBName },
      pick: {
        winnerId: row.pickedWinnerId,
        winnerName: row.pickedWinnerName,
        method: row.pickedMethod,
        round: row.pickedRound,
        confidence: row.confidence,
      },
      modelProbability: row.modelProbability,
      status: row.status,
      result: scored
        ? {
            winnerName,
            method: row.actualMethod,
            round: row.actualRound,
            points: row.points ?? 0,
            winnerHit,
            methodHit,
            roundHit: methodHit && row.actualMethod !== 'DECISION' && row.pickedRound === row.actualRound,
            versusMachine: Math.abs(brier - modelBrier) < 1e-6 ? 'TIE' : brier < modelBrier ? 'YOU' : 'MACHINE',
          }
        : null,
      createdAt: row.createdAt.toISOString(),
    }
  }

  static renderSummary(rows: PredictionRow[]): PredictionSummaryDTO {
    // Mais recentes primeiro: a sequência atual conta a partir da última luta.
    const scored = rows
      .filter((row) => row.status === 'SCORED')
      .sort((a, b) => b.scheduledAt.getTime() - a.scheduledAt.getTime())
    const hits = scored.map((row) => row.actualWinnerId === row.pickedWinnerId)
    const streak = hits.findIndex((hit) => !hit)
    let best = 0
    let run = 0
    for (const hit of [...hits].reverse()) {
      run = hit ? run + 1 : 0
      best = Math.max(best, run)
    }
    const brier = average(scored.map((row) => row.brier ?? 0))
    const modelBrier = average(scored.map((row) => row.modelBrier ?? 0))

    return {
      total: rows.length,
      pending: rows.filter((row) => row.status === 'PENDING').length,
      scored: scored.length,
      hits: hits.filter(Boolean).length,
      accuracy: scored.length > 0 ? hits.filter(Boolean).length / scored.length : null,
      precision: brier === null ? null : precisionIndex(brier),
      machinePrecision: modelBrier === null ? null : precisionIndex(modelBrier),
      beatMachine: scored.filter((row) => (row.brier ?? 0) < (row.modelBrier ?? 0)).length,
      points: scored.reduce((sum, row) => sum + (row.points ?? 0), 0),
      streak: streak === -1 ? hits.length : streak,
      bestStreak: best,
    }
  }

  static renderLeaderboard(rows: ScoredRow[], userId: string): LeaderboardEntryDTO[] {
    const byUser = new Map<string, ScoredRow[]>()
    for (const row of rows) byUser.set(row.userId, [...(byUser.get(row.userId) ?? []), row])

    const entries = [...byUser].map(([id, own]) => {
      const brier = average(own.map((row) => row.brier ?? 0)) ?? 0.25
      return {
        userId: id,
        name: own[0]?.user.name ?? 'Jogador',
        predictions: own.length,
        hits: own.filter((row) => row.actualWinnerId === row.pickedWinnerId).length,
        precision: precisionIndex(brier),
        points: own.reduce((sum, row) => sum + (row.points ?? 0), 0),
        beatMachine: own.filter((row) => (row.brier ?? 0) < (row.modelBrier ?? 0)).length,
        isMe: id === userId,
        brier,
      }
    })
    // Precisão primeiro; com poucos palpites a sorte pesa, então volume desempata.
    entries.sort((a, b) => a.brier - b.brier || b.predictions - a.predictions || b.points - a.points)

    const ranked = entries.map(({ brier: _brier, ...entry }, index) => ({ ...entry, rank: index + 1 }))
    const top = ranked.slice(0, 20)
    const me = ranked.find((entry) => entry.isMe)
    return me && !top.includes(me) ? [...top, me] : top
  }
}
