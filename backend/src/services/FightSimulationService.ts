/**
 * Simulador de lutas — regras puras (sem Prisma, sem HTTP), iguais nas duas temporadas.
 *
 *  1. atributos  = 0–100 em seis eixos, derivados das estatísticas da ESPN (MMA)
 *                  ou do porte/especialidade + cartel (Galos-Robô)
 *  2. luta       = sequência de trocas por round; cada ação é sorteada com
 *                  probabilidades que dependem dos atributos e do cansaço
 *  3. fim        = nocaute (vida zerada / knockdown), finalização ou decisão
 *                  dos juízes (10-9 por round, 10-8 em domínio claro)
 *  4. previsão   = Monte Carlo: a mesma luta roda N vezes com sementes diferentes
 *                  e a frequência de vitórias vira probabilidade e odd justa
 *  5. calibração = a frequência bruta é confiante demais; ela é encolhida em
 *                  direção a 50% (ver CALIBRATION_SHRINK)
 *
 * O gerador é determinístico por semente, então o replay de uma simulação é
 * reproduzível (útil para depurar e para o app "rever" a mesma luta).
 */

export type Corner = 'A' | 'B'

export interface FighterAttributes {
  /** Volume e precisão em pé. */
  striking: number
  /** Chance de golpe pesado / nocaute. */
  power: number
  /** Quedas e controle no chão (Galos: derrubada e imobilização). */
  grappling: number
  /** Ameaça de finalização. */
  submission: number
  /** Esquiva, bloqueio e queixo. */
  defense: number
  /** Resistência ao longo dos rounds. */
  cardio: number
}

export type SimulationEventKind =
  | 'STRIKE'
  | 'HEAVY_STRIKE'
  | 'MISS'
  | 'TAKEDOWN'
  | 'TAKEDOWN_STUFFED'
  | 'GROUND_STRIKE'
  | 'STAND_UP'
  | 'SUB_ATTEMPT'
  | 'SUB_ESCAPE'
  | 'KNOCKDOWN'
  | 'KO'
  | 'SUBMISSION'
  | 'ROUND_END'
  | 'DECISION'
  | 'DRAW'

export type FinishMethod = 'KO' | 'SUBMISSION' | 'DECISION' | 'DRAW'

export interface SimulationEvent {
  round: number
  /** Segundo do round em que a ação acontece. */
  second: number
  /** Quem executa a ação (null para eventos do juiz). */
  actor: Corner | null
  kind: SimulationEventKind
  damage: number
  health: { a: number; b: number }
  stamina: { a: number; b: number }
}

export interface SimulationResult {
  winner: Corner | null
  method: FinishMethod
  round: number
  second: number
  scorecards: { a: number; b: number }[]
  events: SimulationEvent[]
}

export interface MethodBreakdown {
  KO: number
  SUBMISSION: number
  DECISION: number
}

export interface Forecast {
  runs: number
  /** Chance calibrada — é a que vira odd justa e entra nos palpites. */
  probability: { a: number; b: number; draw: number }
  /** Frequência bruta de vitórias nas simulações, antes da calibração. */
  rawProbability: { a: number; b: number; draw: number }
  methods: { a: MethodBreakdown; b: MethodBreakdown }
  /** Chance de a luta acabar antes do gongo em cada round, por canto. */
  finishByRound: { round: number; a: number; b: number }[]
  /** Chance de a luta ir até o fim (decisão ou empate). */
  goesToDecision: number
  averageRounds: number
}

export interface CompetitorProfile {
  name: string
  spec: { weight: string; style: string }
  record: { wins: number; losses: number; draws: number }
  /** Estatísticas da ESPN (`name` → valor), quando existirem. */
  stats?: Record<string, string>
}

export const ROUNDS = 3
export const ROUND_SECONDS = 300
export const FORECAST_RUNS = 2000

/**
 * Backtest em 200 lutas reais do UFC (ago–nov/2026, cartel sem o resultado da
 * própria luta): a frequência bruta acerta ~57% dos vencedores, mas quando diz
 * 80% o favorito vence ~60%. Ajustado só nas 100 lutas mais antigas, encolher
 * a distância até 50% pela metade levou o Brier das 100 mais recentes de 0,258
 * (pior que chutar 50%) para 0,241 (no nível do cartel, melhor que o acaso).
 */
export const CALIBRATION_SHRINK = 0.5

const EXCHANGES_PER_ROUND = 10

interface FighterState {
  attributes: FighterAttributes
  health: number
  stamina: number
  points: number
  /** Pontos acumulados na luta toda: desempate quando os cartões empatam. */
  totalPoints: number
}

/* ------------------------------------------------------------------ utilidades */

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value))
}

/** Comprime os extremos para nenhum atributo encostar no teto (95). */
function softCap(value: number): number {
  return value <= 80 ? clamp(value, 15) : 80 + 15 * (1 - Math.exp(-(value - 80) / 15))
}

function round(value: number, decimals = 0): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

/** mulberry32: PRNG pequeno e determinístico por semente. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash(text: string): number {
  let value = 2166136261
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619)
  return value >>> 0
}

function numberStat(stats: Record<string, string> | undefined, name: string): number | null {
  const value = Number.parseFloat(stats?.[name] ?? '')
  return Number.isFinite(value) ? value : null
}

/** "10-2" → [10, 2] */
function pairStat(stats: Record<string, string> | undefined, name: string): [number, number] | null {
  const [first, second] = (stats?.[name] ?? '').split('-').map((part) => Number.parseInt(part, 10))
  return first !== undefined && second !== undefined && Number.isFinite(first) && Number.isFinite(second)
    ? [first, second]
    : null
}

/* ------------------------------------------------------------------ atributos */

const STYLE_BONUSES: { pattern: RegExp; bonus: Partial<FighterAttributes> }[] = [
  // MMA (estilos da ESPN, em inglês)
  { pattern: /jiu|grappl|sambo|judo/i, bonus: { grappling: 12, submission: 18 } },
  { pattern: /wrestl/i, bonus: { grappling: 20, cardio: 6 } },
  { pattern: /box|kick|muay|karat|taekwon|strik/i, bonus: { striking: 15, power: 10 } },
  // Galos-Robô (especialidades do cadastro)
  { pattern: /espora|lâmina|lamina/i, bonus: { power: 16, submission: 6 } },
  { pattern: /velo|rápid|rapid|turbo/i, bonus: { striking: 14, cardio: 10 } },
  { pattern: /bico/i, bonus: { striking: 10, submission: 8 } },
  { pattern: /voo|salto|asa/i, bonus: { grappling: 16 } },
  { pattern: /blind|couraça|aço|aco|titân|titan/i, bonus: { defense: 16 } },
]

export class FightSimulationService {
  /**
   * Converte o que sabemos de um competidor em atributos 0–100.
   * Com estatísticas da ESPN os números vêm do desempenho real; sem elas,
   * o estilo e o cartel dão a base e o nome dá uma variação estável.
   */
  static deriveAttributes(profile: CompetitorProfile): FighterAttributes {
    const { wins, losses, draws } = profile.record
    const total = wins + losses + draws
    const winRate = total > 0 ? (wins + draws * 0.5) / total : 0.5
    const experience = Math.min(total, 30)
    const tkos = pairStat(profile.stats, 'tkos-tkoLosses')
    const subs = pairStat(profile.stats, 'submissions-submissionLosses')

    const base: FighterAttributes = {
      striking: 45,
      power: 45,
      grappling: 45,
      submission: 40,
      defense: 45,
      cardio: 45 + experience * 0.6,
    }

    const strikeLpm = numberStat(profile.stats, 'strikeLPM')
    const strikeAccuracy = numberStat(profile.stats, 'strikeAccuracy')
    const takedownAvg = numberStat(profile.stats, 'takedownAvg')
    const takedownAccuracy = numberStat(profile.stats, 'takedownAccuracy')
    const submissionAvg = numberStat(profile.stats, 'submissionAvg')

    if (strikeLpm !== null && strikeAccuracy !== null) {
      base.striking = 18 + strikeLpm * 5 + strikeAccuracy * 0.3
    }
    if (takedownAvg !== null && takedownAccuracy !== null) {
      base.grappling = 20 + takedownAvg * 8 + takedownAccuracy * 0.3
    }
    if (tkos && wins > 0) base.power = 30 + (tkos[0] / wins) * 55
    if (subs && wins > 0) base.submission = 25 + (subs[0] / wins) * 60 + (submissionAvg ?? 0) * 10
    if (total > 0) {
      base.defense = 74 - (losses / total) * 60 - (tkos?.[1] ?? 0) * 3 - (subs?.[1] ?? 0) * 2
    }

    for (const { pattern, bonus } of STYLE_BONUSES) {
      if (!pattern.test(profile.spec.style)) continue
      for (const [key, value] of Object.entries(bonus) as [keyof FighterAttributes, number][]) {
        base[key] += value
      }
    }

    // Peso em kg (Galos-Robô: "Porte Médio · 3.8 kg") pesa na potência e no queixo.
    const kg = Number.parseFloat(profile.spec.weight.match(/(\d+(?:[.,]\d+)?)\s*kg/i)?.[1]?.replace(',', '.') ?? '')
    if (Number.isFinite(kg)) {
      base.power += (kg - 3.5) * 14
      base.defense += (kg - 3.5) * 6
      base.cardio -= (kg - 3.5) * 6
    }

    // Quem vence mais luta melhor; o nome dá uma assinatura estável de ±5.
    const form = (winRate - 0.5) * 24
    const signature = hash(profile.name)
    const keys: (keyof FighterAttributes)[] = ['striking', 'power', 'grappling', 'submission', 'defense', 'cardio']
    return Object.fromEntries(
      keys.map((key, index) => {
        const jitter = (((signature >>> (index * 4)) & 0xf) / 15 - 0.5) * 10
        return [key, round(softCap(base[key] + form + jitter))]
      }),
    ) as unknown as FighterAttributes
  }

  /* ---------------------------------------------------------------- luta */

  static simulate(a: FighterAttributes, b: FighterAttributes, seed: number): SimulationResult {
    const random = createRandom(seed)
    const fighters: Record<Corner, FighterState> = {
      A: { attributes: a, health: 100, stamina: 100, points: 0, totalPoints: 0 },
      B: { attributes: b, health: 100, stamina: 100, points: 0, totalPoints: 0 },
    }
    const events: SimulationEvent[] = []
    const scorecards: { a: number; b: number }[] = []
    const fatigue = (corner: Corner) => 0.55 + 0.45 * (fighters[corner].stamina / 100)
    const other = (corner: Corner): Corner => (corner === 'A' ? 'B' : 'A')
    const between = (min: number, max: number) => min + random() * (max - min)

    const push = (roundNumber: number, second: number, actor: Corner | null, kind: SimulationEventKind, damage = 0) => {
      events.push({
        round: roundNumber,
        second,
        actor,
        kind,
        damage: round(damage),
        health: { a: round(fighters.A.health), b: round(fighters.B.health) },
        stamina: { a: round(fighters.A.stamina), b: round(fighters.B.stamina) },
      })
    }

    const tire = (corner: Corner, effort: number) => {
      const fighter = fighters[corner]
      fighter.stamina = clamp(fighter.stamina - effort * (1.35 - fighter.attributes.cardio / 100))
    }

    const hurt = (corner: Corner, damage: number) => {
      fighters[corner].health = clamp(fighters[corner].health - damage)
      fighters[other(corner)].points += damage
    }

    const finish = (winner: Corner, method: 'KO' | 'SUBMISSION', roundNumber: number, second: number): SimulationResult => {
      push(roundNumber, second, winner, method === 'KO' ? 'KO' : 'SUBMISSION')
      scorecards.push(scoreRound())
      return { winner, method, round: roundNumber, second, scorecards, events }
    }

    const scoreRound = () => {
      const diff = fighters.A.points - fighters.B.points
      fighters.A.totalPoints += fighters.A.points
      fighters.B.totalPoints += fighters.B.points
      fighters.A.points = 0
      fighters.B.points = 0
      if (Math.abs(diff) < 1) return { a: 10, b: 10 }
      const loser = Math.abs(diff) > 30 ? 8 : 9
      return diff > 0 ? { a: 10, b: loser } : { a: loser, b: 10 }
    }

    for (let roundNumber = 1; roundNumber <= ROUNDS; roundNumber++) {
      /** Quem está por cima no chão; null = luta em pé. */
      let top: Corner | null = null

      for (let exchange = 0; exchange < EXCHANGES_PER_ROUND; exchange++) {
        const slot = ROUND_SECONDS / (EXCHANGES_PER_ROUND + 1)
        const second = Math.round((exchange + 1) * slot + between(-slot / 3, slot / 3))

        if (top) {
          const bottom = other(top)
          const attacker = fighters[top].attributes
          const defender = fighters[bottom].attributes

          if (random() < 0.18 + (defender.grappling - attacker.grappling) / 250) {
            tire(bottom, 5)
            push(roundNumber, second, bottom, 'STAND_UP')
            top = null
            continue
          }

          if (random() < 0.12 + attacker.submission / 400) {
            tire(top, 7)
            fighters[top].points += 3
            const chance = 0.12 + (attacker.submission - defender.defense * 0.6) / 200
              + (1 - fighters[bottom].health / 100) * 0.25
            if (random() < clamp(chance, 0.04, 0.6)) return finish(top, 'SUBMISSION', roundNumber, second)
            tire(bottom, 6)
            push(roundNumber, second, top, 'SUB_ATTEMPT')
            push(roundNumber, Math.min(second + 4, ROUND_SECONDS), bottom, 'SUB_ESCAPE')
            if (random() < 0.5) top = null
            continue
          }

          const damage = (3 + attacker.power * 0.05) * between(0.6, 1.3) * fatigue(top)
          tire(top, 4)
          hurt(bottom, damage)
          if (fighters[bottom].health <= 0) return finish(top, 'KO', roundNumber, second)
          push(roundNumber, second, top, 'GROUND_STRIKE', damage)
          continue
        }

        // Em pé: quem toma a iniciativa depende de agressividade e fôlego.
        const initiative = (corner: Corner) => {
          const { striking, grappling } = fighters[corner].attributes
          return (striking + grappling) * fatigue(corner)
        }
        const actor: Corner = random() * (initiative('A') + initiative('B')) < initiative('A') ? 'A' : 'B'
        const target = other(actor)
        const attacker = fighters[actor].attributes
        const defender = fighters[target].attributes

        const wantsTakedown = random() < (attacker.grappling / (attacker.striking + attacker.grappling)) * 0.55
        if (wantsTakedown) {
          tire(actor, 6)
          const chance = 0.35 + (attacker.grappling - defender.defense * 0.7) / 160
          if (random() < clamp(chance, 0.1, 0.8) * fatigue(actor)) {
            fighters[actor].points += 5
            top = actor
            push(roundNumber, second, actor, 'TAKEDOWN')
          } else {
            tire(target, 3)
            push(roundNumber, second, actor, 'TAKEDOWN_STUFFED')
          }
          continue
        }

        tire(actor, 4)
        const hitChance = clamp(0.42 + (attacker.striking - defender.defense) / 220, 0.15, 0.8) * fatigue(actor)
        if (random() >= hitChance) {
          push(roundNumber, second, actor, 'MISS')
          continue
        }

        const heavy = random() < 0.08 + attacker.power / 600
        const damage = (4 + attacker.striking * 0.04 + attacker.power * 0.05)
          * between(0.6, 1.3) * fatigue(actor) * (heavy ? 2.3 : 1) * (1.15 - defender.defense / 400)
        hurt(target, damage)
        if (fighters[target].health <= 0) return finish(actor, 'KO', roundNumber, second)

        if (heavy && random() < 0.3 + attacker.power / 300 - defender.defense / 400) {
          fighters[actor].points += 8
          push(roundNumber, second, actor, 'KNOCKDOWN', damage)
          const knockoutChance = 0.15 + (1 - fighters[target].health / 100) * 0.7
          if (random() < knockoutChance) return finish(actor, 'KO', roundNumber, Math.min(second + 3, ROUND_SECONDS))
          continue
        }

        push(roundNumber, second, actor, heavy ? 'HEAVY_STRIKE' : 'STRIKE', damage)
      }

      scorecards.push(scoreRound())
      push(roundNumber, ROUND_SECONDS, null, 'ROUND_END')

      // Intervalo: recupera fôlego, mas o dano fica.
      for (const corner of ['A', 'B'] as const) {
        const fighter = fighters[corner]
        fighter.stamina = clamp(fighter.stamina + 15 + fighter.attributes.cardio * 0.2)
        fighter.health = clamp(fighter.health + 4)
      }
    }

    const totalA = scorecards.reduce((sum, card) => sum + card.a, 0)
    const totalB = scorecards.reduce((sum, card) => sum + card.b, 0)
    // Cartões empatados: vence quem fez mais na luta toda (empate de fato é raro, como no MMA).
    const diff = totalA !== totalB ? totalA - totalB : fighters.A.totalPoints - fighters.B.totalPoints
    const winner: Corner | null = Math.abs(diff) < 1 ? null : diff > 0 ? 'A' : 'B'
    push(ROUNDS, ROUND_SECONDS, winner, winner ? 'DECISION' : 'DRAW')
    return { winner, method: winner ? 'DECISION' : 'DRAW', round: ROUNDS, second: ROUND_SECONDS, scorecards, events }
  }

  /* ---------------------------------------------------------------- Monte Carlo */

  static forecast(a: FighterAttributes, b: FighterAttributes, runs = FORECAST_RUNS): Forecast {
    const methods = {
      a: { KO: 0, SUBMISSION: 0, DECISION: 0 },
      b: { KO: 0, SUBMISSION: 0, DECISION: 0 },
    }
    const finishes = Array.from({ length: ROUNDS }, () => ({ a: 0, b: 0 }))
    let draws = 0
    let rounds = 0

    for (let run = 1; run <= runs; run++) {
      const result = FightSimulationService.simulate(a, b, run * 7919)
      rounds += result.round
      if (!result.winner || result.method === 'DRAW') {
        draws++
        continue
      }
      const side = result.winner === 'A' ? 'a' : 'b'
      methods[side][result.method]++
      const finish = finishes[result.round - 1]
      if (result.method !== 'DECISION' && finish) finish[side]++
    }

    const share = (count: number) => round(count / runs, 4)
    const winsA = methods.a.KO + methods.a.SUBMISSION + methods.a.DECISION
    const winsB = methods.b.KO + methods.b.SUBMISSION + methods.b.DECISION

    // Calibração: só a divisão entre A e B encolhe; empate e "como vence" mantêm as proporções simuladas.
    const drawShare = draws / runs
    const rawA = winsA / Math.max(winsA + winsB, 1)
    const calibratedA = 0.5 + CALIBRATION_SHRINK * (rawA - 0.5)
    const probabilityA = calibratedA * (1 - drawShare)
    const probabilityB = (1 - calibratedA) * (1 - drawShare)
    const scaled = (count: number, wins: number, probability: number) =>
      wins > 0 ? round((count / wins) * probability, 4) : 0

    return {
      runs,
      probability: { a: round(probabilityA, 4), b: round(probabilityB, 4), draw: share(draws) },
      rawProbability: { a: share(winsA), b: share(winsB), draw: share(draws) },
      methods: {
        a: {
          KO: scaled(methods.a.KO, winsA, probabilityA),
          SUBMISSION: scaled(methods.a.SUBMISSION, winsA, probabilityA),
          DECISION: scaled(methods.a.DECISION, winsA, probabilityA),
        },
        b: {
          KO: scaled(methods.b.KO, winsB, probabilityB),
          SUBMISSION: scaled(methods.b.SUBMISSION, winsB, probabilityB),
          DECISION: scaled(methods.b.DECISION, winsB, probabilityB),
        },
      },
      finishByRound: finishes.map((finish, position) => ({ round: position + 1, a: share(finish.a), b: share(finish.b) })),
      goesToDecision: share(methods.a.DECISION + methods.b.DECISION + draws),
      averageRounds: round(rounds / runs, 2),
    }
  }

  /** Odd justa (sem margem da casa) a partir da probabilidade simulada. */
  static fairOdd(probability: number): number | null {
    return probability > 0 ? round(1 / probability, 2) : null
  }
}
