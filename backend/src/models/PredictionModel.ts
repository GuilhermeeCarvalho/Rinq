import { prisma } from '../lib/prisma.js'
import type { Db } from '../lib/prisma.js'
import { PredictionStatus } from '../../generated/prisma/enums.js'
import type { PredictionMethod, SeasonType } from '../../generated/prisma/enums.js'
import type { Prediction } from '../../generated/prisma/client.js'

export type PredictionRow = Prediction

export interface CreatePredictionInput {
  userId: string
  fightId: string
  seasonType: SeasonType
  scheduledAt: Date
  competitorAId: string
  competitorAName: string
  competitorBId: string
  competitorBName: string
  pickedWinnerId: string
  pickedWinnerName: string
  pickedMethod: PredictionMethod | null
  pickedRound: number | null
  confidence: number
  modelProbability: number
}

export interface ScorePredictionInput {
  status: PredictionStatus
  actualWinnerId: string | null
  actualMethod: PredictionMethod | null
  actualRound: number | null
  points: number | null
  brier: number | null
  modelBrier: number | null
}

export class PredictionModel {
  static create(input: CreatePredictionInput, db: Db = prisma): Promise<PredictionRow> {
    return db.prediction.create({ data: input })
  }

  static findByUserAndFight(userId: string, fightId: string, db: Db = prisma): Promise<PredictionRow | null> {
    return db.prediction.findUnique({ where: { userId_fightId: { userId, fightId } } })
  }

  static listByUser(userId: string, seasonType: SeasonType, db: Db = prisma): Promise<PredictionRow[]> {
    return db.prediction.findMany({
      where: { userId, seasonType },
      orderBy: [{ scheduledAt: 'desc' }],
      take: 100,
    })
  }

  /**
   * Palpites cujas lutas já podem ter resultado: MMA depois do horário marcado;
   * Galos sempre, porque o admin pode encerrar a rinha antes do horário.
   */
  static listDue(before: Date, db: Db = prisma): Promise<PredictionRow[]> {
    return db.prediction.findMany({
      where: {
        status: PredictionStatus.PENDING,
        OR: [{ scheduledAt: { lt: before } }, { NOT: { fightId: { startsWith: 'espn-' } } }],
      },
      orderBy: { scheduledAt: 'asc' },
      take: 200,
    })
  }

  static async scoreFight(
    fightId: string,
    scores: { id: string; data: ScorePredictionInput }[],
  ): Promise<void> {
    await prisma.$transaction(
      scores.map(({ id, data }) =>
        prisma.prediction.update({
          where: { id, fightId, status: PredictionStatus.PENDING },
          data: { ...data, scoredAt: new Date() },
        }),
      ),
    )
  }

  static listScoredBySeason(seasonType: SeasonType, db: Db = prisma) {
    return db.prediction.findMany({
      where: { seasonType, status: PredictionStatus.SCORED },
      select: {
        userId: true,
        points: true,
        brier: true,
        modelBrier: true,
        actualWinnerId: true,
        pickedWinnerId: true,
        user: { select: { name: true } },
      },
    })
  }
}
