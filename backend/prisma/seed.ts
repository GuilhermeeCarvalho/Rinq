import { SeasonType, UserRole } from '../generated/prisma/enums.js'
import { prisma } from '../src/lib/prisma.js'
import { CompetitorModel } from '../src/models/CompetitorModel.js'
import { FightModel } from '../src/models/FightModel.js'
import { UserModel } from '../src/models/UserModel.js'
import type { CreateCompetitorInput } from '../src/models/CompetitorModel.js'
import { hashPassword } from '../src/lib/password.js'

type SeedCompetitor = Omit<CreateCompetitorInput, 'seasonType'>

const DEFAULT_ROOSTER_ROSTER: SeedCompetitor[] = [
  // Porte Leve: rápidos e de muito fôlego
  { name: "Garnizé 'Faísca'", team: 'Granja Vale do Sol', specWeight: 'Porte Leve · 2.9 kg', specStyle: 'Golpe Veloz', wins: 11, losses: 3, draws: 0 },
  { name: "Pintado 'Zé Turbo'", team: 'Rancho Três Porteiras', specWeight: 'Porte Leve · 3.0 kg', specStyle: 'Salto Turbo', wins: 8, losses: 4, draws: 1 },
  { name: "Índio 'Bicudo'", team: 'Cocheira Terra Roxa', specWeight: 'Porte Leve · 3.1 kg', specStyle: 'Bicada Precisa', wins: 9, losses: 6, draws: 0 },
  { name: "Sura 'Pena Ligeira'", team: 'Sítio Boa Esperança', specWeight: 'Porte Leve · 2.8 kg', specStyle: 'Voo Rasante', wins: 6, losses: 5, draws: 0 },
  // Porte Médio: equilibrados
  { name: "Carijó 'Fúria Caipira'", team: 'Cocheira Terra Roxa', specWeight: 'Porte Médio · 3.8 kg', specStyle: 'Espora de Fibra', wins: 14, losses: 2, draws: 0 },
  { name: "Trovão 'Bico de Prata'", team: 'Criatório São Judas', specWeight: 'Porte Médio · 3.8 kg', specStyle: 'Golpe Veloz', wins: 10, losses: 5, draws: 1 },
  { name: "Caboclo 'Asa de Ferro'", team: 'Haras Serra Azul', specWeight: 'Porte Médio · 3.7 kg', specStyle: 'Voo Rasante', wins: 12, losses: 4, draws: 0 },
  { name: "Preto 'Navalha'", team: 'Rancho Três Porteiras', specWeight: 'Porte Médio · 3.9 kg', specStyle: 'Lâmina Dupla', wins: 13, losses: 6, draws: 1 },
  { name: "Pedrês 'Relâmpago'", team: 'Granja Vale do Sol', specWeight: 'Porte Médio · 3.6 kg', specStyle: 'Bico de Aço', wins: 7, losses: 3, draws: 0 },
  { name: "Vermelhão 'Brasa Viva'", team: 'Sítio Boa Esperança', specWeight: 'Porte Médio · 4.0 kg', specStyle: 'Espora de Titânio', wins: 9, losses: 7, draws: 0 },
  // Porte Pesado: muita potência, pouco fôlego
  { name: "Mestiço 'Tanque'", team: 'Haras Serra Azul', specWeight: 'Porte Pesado · 4.6 kg', specStyle: 'Couraça Blindada', wins: 15, losses: 5, draws: 1 },
  { name: "Gigante 'Martelo'", team: 'Criatório São Judas', specWeight: 'Porte Pesado · 4.8 kg', specStyle: 'Espora de Fibra', wins: 11, losses: 6, draws: 0 },
  { name: "Brabo 'Couraça'", team: 'Cocheira Terra Roxa', specWeight: 'Porte Pesado · 4.5 kg', specStyle: 'Couraça de Aço', wins: 10, losses: 4, draws: 0 },
  { name: "Tufão 'Esporão'", team: 'Rancho Três Porteiras', specWeight: 'Porte Pesado · 4.7 kg', specStyle: 'Lâmina Dupla', wins: 8, losses: 8, draws: 1 },
]

const HOUR = 60 * 60 * 1000

/** Rinhas futuras (abertas para apostas), em horas a partir de agora. */
const UPCOMING_FIGHTS: [string, string, number][] = [
  ["Carijó 'Fúria Caipira'", "Trovão 'Bico de Prata'", 20],
  ["Garnizé 'Faísca'", "Pintado 'Zé Turbo'", 22],
  ["Mestiço 'Tanque'", "Gigante 'Martelo'", 24],
  ["Caboclo 'Asa de Ferro'", "Preto 'Navalha'", 44],
  ["Índio 'Bicudo'", "Sura 'Pena Ligeira'", 46],
  ["Brabo 'Couraça'", "Tufão 'Esporão'", 48],
  ["Pedrês 'Relâmpago'", "Vermelhão 'Brasa Viva'", 70],
  ["Preto 'Navalha'", "Carijó 'Fúria Caipira'", 94],
]

/** Rinhas já encerradas (vencedor ou null = empate), em dias atrás. Preenchem o histórico. */
const FINISHED_FIGHTS: [string, string, string | null, number][] = [
  ["Carijó 'Fúria Caipira'", "Vermelhão 'Brasa Viva'", "Carijó 'Fúria Caipira'", 3],
  ["Gigante 'Martelo'", "Tufão 'Esporão'", "Gigante 'Martelo'", 4],
  ["Trovão 'Bico de Prata'", "Pedrês 'Relâmpago'", null, 6],
  ["Garnizé 'Faísca'", "Sura 'Pena Ligeira'", "Garnizé 'Faísca'", 8],
  ["Mestiço 'Tanque'", "Brabo 'Couraça'", "Mestiço 'Tanque'", 10],
]

async function reset(): Promise<void> {
  await prisma.bet.deleteMany()
  await prisma.fight.deleteMany()
  await prisma.competitor.deleteMany()
  await prisma.user.deleteMany()
}

async function seedRoosters(): Promise<void> {
  const seasonType = SeasonType.ROBOT_ROOSTER
  const ids = new Map<string, string>()
  for (const entry of DEFAULT_ROOSTER_ROSTER) {
    const competitor = await CompetitorModel.create({ ...entry, seasonType })
    ids.set(competitor.name, competitor.id)
  }
  const idOf = (name: string) => {
    const id = ids.get(name)
    if (!id) throw new Error(`Galo "${name}" não está no elenco do seed.`)
    return id
  }

  // Encerradas primeiro: o resultado entra no cartel antes de as odds das próximas serem congeladas.
  for (const [a, b, winner, daysAgo] of FINISHED_FIGHTS) {
    const fight = await FightModel.create({
      competitorAId: idOf(a),
      competitorBId: idOf(b),
      seasonType,
      scheduledAt: new Date(Date.now() - daysAgo * 24 * HOUR),
    })
    await FightModel.finish(fight.id, winner ? idOf(winner) : null)
  }

  for (const [a, b, hoursAhead] of UPCOMING_FIGHTS) {
    await FightModel.create({
      competitorAId: idOf(a),
      competitorBId: idOf(b),
      seasonType,
      scheduledAt: new Date(Date.now() + hoursAhead * HOUR),
    })
  }
}

async function main(): Promise<void> {
  await reset()

  await UserModel.create({
    name: 'Apostador Demo',
    email: 'demo@rinq.app',
    passwordHash: await hashPassword('player123'),
    role: UserRole.PLAYER,
  })

  await UserModel.create({
    name: 'Administrador Rinq',
    email: process.env['ADMIN_EMAIL'] ?? 'admin@rinq.app',
    passwordHash: await hashPassword(process.env['ADMIN_PASSWORD'] ?? 'admin12345'),
    role: UserRole.ADMIN,
  })

  await seedRoosters()

  const [competitors, fights, users] = await Promise.all([
    prisma.competitor.count(),
    prisma.fight.count(),
    prisma.user.count(),
  ])

  console.log(`Seed concluído: ${users} usuários, ${competitors} competidores, ${fights} lutas.`)
}

main()
  .catch((error: unknown) => {
    console.error('Seed falhou:', error)
    process.exitCode = 1
  })
  .finally(() => {
    void prisma.$disconnect()
  })
