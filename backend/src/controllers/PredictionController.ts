import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { PredictionModel } from '../models/PredictionModel.js'
import { PredictionView } from '../views/PredictionView.js'
import { BusinessRuleError, ConflictError, ValidationError } from '../lib/errors.js'
import { parseOrThrow, seasonQuerySchema } from '../lib/validation.js'
import { FightInsightService } from '../services/FightInsightService.js'
import { PredictionService } from '../services/PredictionService.js'
import { espnAthleteId, espnFightId } from '../services/EspnMmaService.js'
import { PredictionMethod, SeasonType } from '../../generated/prisma/enums.js'

const createPredictionSchema = z.object({
  fightId: z.union([z.uuid(), z.string().regex(espnFightId)]),
  winnerId: z.union([z.uuid(), z.string().regex(espnAthleteId)]),
  method: z.enum([PredictionMethod.KO, PredictionMethod.SUBMISSION, PredictionMethod.DECISION]).nullish(),
  round: z.number().int().min(1).max(5).nullish(),
  confidence: z.number().int().min(50, 'A certeza mínima é 50%.').max(95, 'A certeza máxima é 95%.'),
})

/** Palpites "você vs máquina": não movimentam moedas, só precisão e pontos. */
export class PredictionController {
  static async create(request: FastifyRequest, reply: FastifyReply) {
    const body = parseOrThrow(createPredictionSchema, request.body)
    const userId = request.user.sub

    if (await PredictionModel.findByUserAndFight(userId, body.fightId)) {
      throw new ConflictError('PREDICTION_EXISTS', 'Você já palpitou nesta luta.')
    }
    const fight = await FightInsightService.loadFight(body.fightId)
    if (fight.isFinished || fight.bettingOpen === false || Date.parse(fight.scheduledAt) <= Date.now()) {
      throw new BusinessRuleError('PREDICTION_CLOSED', 'Os palpites desta luta já fecharam.')
    }
    const pickedA = body.winnerId === fight.competitorA.id
    if (!pickedA && body.winnerId !== fight.competitorB.id) {
      throw new ValidationError('O vencedor escolhido não está nesta luta.')
    }

    // Galos: o resultado oficial só registra o vencedor, então método e round não são avaliados.
    const scoresMethod = fight.seasonType === SeasonType.HUMAN_MMA
    const method = scoresMethod ? body.method ?? null : null
    const round = method === PredictionMethod.KO || method === PredictionMethod.SUBMISSION ? body.round ?? null : null

    const { forecast } = await FightInsightService.analyze(fight, 1000)
    const chanceA = forecast.probability.a / Math.max(forecast.probability.a + forecast.probability.b, 1e-9)

    const prediction = await PredictionModel.create({
      userId,
      fightId: fight.id,
      seasonType: fight.seasonType,
      scheduledAt: new Date(fight.scheduledAt),
      competitorAId: fight.competitorA.id,
      competitorAName: fight.competitorA.name,
      competitorBId: fight.competitorB.id,
      competitorBName: fight.competitorB.name,
      pickedWinnerId: body.winnerId,
      pickedWinnerName: pickedA ? fight.competitorA.name : fight.competitorB.name,
      pickedMethod: method,
      pickedRound: round,
      confidence: body.confidence,
      modelProbability: Math.round((pickedA ? chanceA : 1 - chanceA) * 10_000) / 10_000,
    })
    return reply.status(201).send(PredictionView.render(prediction))
  }

  static async listMine(request: FastifyRequest, reply: FastifyReply) {
    const { season } = parseOrThrow(seasonQuerySchema, request.query)
    await PredictionService.settleDue()
    const rows = await PredictionModel.listByUser(request.user.sub, season)
    return reply.send({
      seasonType: season,
      summary: PredictionView.renderSummary(rows),
      predictions: rows.map(PredictionView.render),
    })
  }

  static async leaderboard(request: FastifyRequest, reply: FastifyReply) {
    const { season } = parseOrThrow(seasonQuerySchema, request.query)
    await PredictionService.settleDue()
    const rows = await PredictionModel.listScoredBySeason(season)
    return reply.send({
      seasonType: season,
      entries: PredictionView.renderLeaderboard(rows, request.user.sub),
    })
  }
}
