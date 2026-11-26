import type { FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { CompetitorModel } from '../models/CompetitorModel.js'
import { CompetitorView } from '../views/CompetitorView.js'
import { NotFoundError } from '../lib/errors.js'
import { idParamSchema, parseOrThrow, seasonQuerySchema, seasonTypeSchema } from '../lib/validation.js'
import { getActiveSeason } from '../config/runtime.js'
import { EspnMmaService, espnAthleteId } from '../services/EspnMmaService.js'
import { SeasonType } from '../../generated/prisma/enums.js'
import { FightView } from '../views/FightView.js'

const readCompetitorIdSchema = z.object({ id: z.union([z.uuid(), z.string().regex(espnAthleteId)]) })

const createCompetitorSchema = z.object({
  name: z.string().trim().min(2).max(100),
  team: z.string().trim().min(2).max(100),
  specWeight: z.string().trim().min(2).max(100),
  specStyle: z.string().trim().min(2).max(100),
  seasonType: seasonTypeSchema.default(getActiveSeason),
})

const updateCompetitorSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  team: z.string().trim().min(2).max(100).optional(),
  specWeight: z.string().trim().min(2).max(100).optional(),
  specStyle: z.string().trim().min(2).max(100).optional(),
})

export class CompetitorController {
  static async create(request: FastifyRequest, reply: FastifyReply) {
    const body = parseOrThrow(createCompetitorSchema, request.body)
    const competitor = await CompetitorModel.create(body)
    return reply.status(201).send(CompetitorView.render(competitor))
  }

  static async list(request: FastifyRequest, reply: FastifyReply) {
    const { season } = parseOrThrow(seasonQuerySchema, request.query)
    const competitors = season === SeasonType.HUMAN_MMA
      ? await EspnMmaService.listCompetitors()
      : CompetitorView.renderMany(await CompetitorModel.listBySeason(season))

    return reply.send({
      seasonType: season,
      total: competitors.length,
      competitors,
    })
  }

  static async show(request: FastifyRequest, reply: FastifyReply) {
    const { id } = parseOrThrow(readCompetitorIdSchema, request.params)
    if (espnAthleteId.test(id)) return reply.send(await EspnMmaService.fighterDetails(id))
    const competitor = await CompetitorModel.findByIdWithFights(id)
    if (!competitor) throw new NotFoundError('Competidor')

    const fights = [...competitor.fightsAsA, ...competitor.fightsAsB]
    const completedFights = fights.filter((fight) => fight.isFinished)
    const total = competitor.wins + competitor.losses + competitor.draws
    const winRate = total > 0 ? `${Math.round((competitor.wins / total) * 100)}%` : '—'
    const history = completedFights
      .sort((a, b) => (b.finishedAt ?? b.scheduledAt).getTime() - (a.finishedAt ?? a.scheduledAt).getTime())
      .map((fight) => {
        const opponent = fight.competitorAId === id ? fight.competitorB : fight.competitorA
        return {
          id: fight.id,
          eventName: 'Card do circuito',
          date: (fight.finishedAt ?? fight.scheduledAt).toISOString(),
          result: fight.winnerId === null ? 'Empate' : fight.winnerId === id ? 'Vitória' : 'Derrota',
          opponent: { name: opponent.name },
          method: null,
          round: null,
          time: null,
        }
      })
    const upcomingFights = fights
      .filter((fight) => !fight.isFinished)
      .sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime())
      .map((fight) => ({ ...FightView.render(fight) }))

    return reply.send({
      ...CompetitorView.render(competitor),
      statistics: {
        summary: [
          { name: 'total-fights', displayName: 'Lutas registradas', displayValue: String(total) },
          { name: 'win-rate', displayName: 'Taxa de vitórias', displayValue: winRate },
        ],
        categories: [],
      },
      history,
      upcomingFights,
    })
  }

  static async update(request: FastifyRequest, reply: FastifyReply) {
    const { id } = parseOrThrow(idParamSchema, request.params)
    const body = parseOrThrow(updateCompetitorSchema, request.body)
    const competitor = await CompetitorModel.update(id, body)
    return reply.send(CompetitorView.render(competitor))
  }

  static async delete(request: FastifyRequest, reply: FastifyReply) {
    const { id } = parseOrThrow(idParamSchema, request.params)
    await CompetitorModel.delete(id)
    return reply.status(204).send()
  }
}
