import type { FastifyReply, FastifyRequest } from 'fastify'
import { env } from '../config/env.js'
import { SeasonView } from '../views/SeasonView.js'
import { getActiveSeason } from '../config/runtime.js'

export class SeasonController {
  static async show(_request: FastifyRequest, reply: FastifyReply) {
    return reply.send(
      SeasonView.render({
        seasonType: getActiveSeason(),
        label: env.seasonLabel,
        endsAt: env.seasonEndsAt,
        easChannel: env.easChannel,
      }),
    )
  }
}
