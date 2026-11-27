import { FightModel } from '../models/FightModel.js'
import { FightView } from '../views/FightView.js'
import type { FightDTO } from '../views/FightView.js'
import type { CompetitorDTO } from '../views/CompetitorView.js'
import { NotFoundError } from '../lib/errors.js'
import { SeasonType } from '../../generated/prisma/enums.js'
import { EspnMmaService, espnAthleteId, espnFightId } from './EspnMmaService.js'
import { FightSimulationService, FORECAST_RUNS } from './FightSimulationService.js'
import { HOUSE_MARGIN, OddsService } from './OddsService.js'
import type { CompetitorProfile, Corner, FighterAttributes, Forecast } from './FightSimulationService.js'

/**
 * Orquestra o simulador com dados reais: carrega a luta (ESPN ou banco),
 * monta os perfis, explica a previsão e mede o modelo contra resultados reais.
 * As regras de luta continuam puras em FightSimulationService.
 */

export interface Factor {
  attribute: keyof FighterAttributes
  favors: Corner
  a: number
  b: number
  /** O dado real por trás do atributo, ex.: "5.28 × 3.10 golpes significativos por minuto". */
  detail: string | null
}

export interface FightAnalysis {
  fight: FightDTO
  attributes: { a: FighterAttributes; b: FighterAttributes }
  forecast: Forecast
  factors: Factor[]
}

export interface CalibrationBucket {
  label: string
  /** Chance média que o modelo deu ao favorito nas lutas da faixa. */
  predicted: number
  /** Quantas vezes o favorito realmente venceu. */
  actual: number
  count: number
}

export interface BacktestFight {
  fightId: string
  date: string
  competitorA: string
  competitorB: string
  winner: string
  modelPick: string
  modelProbability: number
  hit: boolean
}

export interface Backtest {
  seasonType: SeasonType
  /** Galos são fictícios: o "resultado real" é o lançado pelo admin. */
  isFictional: boolean
  sample: number
  windowDays: number
  model: { accuracy: number; brier: number }
  /** Linha de base: favorito pelas odds do card (só cartel). */
  odds: { accuracy: number; brier: number }
  finishRate: { predicted: number; actual: number } | null
  calibration: CalibrationBucket[]
  recent: BacktestFight[]
  /** Limitações que o app mostra junto com os números. */
  caveats: string[]
  generatedAt: string
}

const BACKTEST_WINDOW_DAYS = 90
/** As 100 mais recentes: a calibração foi ajustada nas 100 anteriores, então a avaliação é limpa. */
const BACKTEST_MAX_FIGHTS = 100
const BACKTEST_RUNS = 800
const BACKTEST_TTL = 6 * 60 * 60_000
const CONCURRENCY = 6

const backtestCache = new Map<SeasonType, { expiresAt: number; data: Promise<Backtest> }>()

function round(value: number, decimals = 3): number {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function numberStat(stats: Record<string, string> | undefined, name: string): string | null {
  const value = stats?.[name]
  return value && Number.isFinite(Number.parseFloat(value)) ? value : null
}

function pairFirst(stats: Record<string, string> | undefined, name: string, index: 0 | 1): string | null {
  const part = stats?.[name]?.split('-')[index]
  return part && /^\d+$/.test(part) ? part : null
}

function kilograms(weight: string): string | null {
  return weight.match(/(\d+(?:[.,]\d+)?)\s*kg/i)?.[1]?.replace(',', '.') ?? null
}

function known(value: string): boolean {
  return value.trim() !== '' && value.trim() !== '—'
}

/**
 * O cartel de uma luta encerrada já inclui o resultado dela (vencedor +1 vitória).
 * Avaliar o modelo assim seria "colar na prova": desfazemos o resultado antes.
 */
function beforeResult(fight: FightDTO, winnerId: string): FightDTO {
  const undo = (competitor: CompetitorDTO): CompetitorDTO => {
    const won = competitor.id === winnerId
    const wins = Math.max(0, competitor.record.wins - (won ? 1 : 0))
    const losses = Math.max(0, competitor.record.losses - (won ? 0 : 1))
    const { draws } = competitor.record
    return { ...competitor, record: { wins, losses, draws, total: wins + losses + draws, summary: `${wins}-${losses}-${draws}` } }
  }
  const competitorA = undo(fight.competitorA)
  const competitorB = undo(fight.competitorB)
  const { oddA, oddB } = OddsService.buildOdds(competitorA.record, competitorB.record)
  return {
    ...fight,
    competitorA,
    competitorB,
    odds: { a: oddA, b: oddB, houseMargin: HOUSE_MARGIN, impliedMargin: OddsService.impliedMargin(oddA, oddB) },
  }
}

/** Roda tarefas assíncronas com no máximo `limit` ao mesmo tempo (educado com a ESPN). */
async function mapLimited<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = []
  for (let start = 0; start < items.length; start += limit) {
    results.push(...(await Promise.all(items.slice(start, start + limit).map(task))))
  }
  return results
}

export class FightInsightService {
  static async loadFight(id: string): Promise<FightDTO> {
    if (espnFightId.test(id)) return EspnMmaService.findFight(id)
    const stored = await FightModel.findById(id)
    if (!stored) throw new NotFoundError('Luta')
    return FightView.render(stored)
  }

  /** Sem estatísticas da ESPN o simulador cai para estilo + cartel, então a falha não derruba a rota. */
  static async profile(competitor: CompetitorDTO): Promise<CompetitorProfile> {
    const base = { name: competitor.name, spec: competitor.spec, record: competitor.record }
    if (!espnAthleteId.test(competitor.id)) return base
    const stats = await EspnMmaService.fighterStats(competitor.id).catch(() => null)
    if (!stats) return base
    // A ficha do atleta traz estilo de luta; o scoreboard não.
    const details = await EspnMmaService.findCompetitor(competitor.id).catch(() => null)
    const style = details?.competitor.spec.style
    return { ...base, spec: { ...base.spec, style: style && known(style) ? style : base.spec.style }, stats }
  }

  static async analyze(fight: FightDTO, runs = FORECAST_RUNS): Promise<FightAnalysis> {
    const [profileA, profileB] = await Promise.all([
      FightInsightService.profile(fight.competitorA),
      FightInsightService.profile(fight.competitorB),
    ])
    const attributes = {
      a: FightSimulationService.deriveAttributes(profileA),
      b: FightSimulationService.deriveAttributes(profileB),
    }
    return {
      fight,
      attributes,
      forecast: FightSimulationService.forecast(attributes.a, attributes.b, runs),
      factors: FightInsightService.explain(profileA, profileB, attributes.a, attributes.b),
    }
  }

  /** As três maiores diferenças de atributo, com o dado real que as originou. */
  static explain(
    profileA: CompetitorProfile,
    profileB: CompetitorProfile,
    a: FighterAttributes,
    b: FighterAttributes,
  ): Factor[] {
    const pair = (left: string | null, right: string | null, unit: string) =>
      left !== null && right !== null ? `${left} × ${right} ${unit}` : null
    const total = (profile: CompetitorProfile) =>
      String(profile.record.wins + profile.record.losses + profile.record.draws)
    const kgA = kilograms(profileA.spec.weight)
    const kgB = kilograms(profileB.spec.weight)
    const styles = known(profileA.spec.style) && known(profileB.spec.style) && profileA.spec.style !== profileB.spec.style
      ? `${profileA.spec.style} × ${profileB.spec.style}`
      : null

    const details: Record<keyof FighterAttributes, string | null> = {
      striking: pair(numberStat(profileA.stats, 'strikeLPM'), numberStat(profileB.stats, 'strikeLPM'), 'golpes significativos por minuto') ?? styles,
      power: pair(pairFirst(profileA.stats, 'tkos-tkoLosses', 0), pairFirst(profileB.stats, 'tkos-tkoLosses', 0), 'vitórias por nocaute')
        ?? (kgA && kgB && kgA !== kgB ? `${kgA} kg × ${kgB} kg` : styles),
      grappling: pair(numberStat(profileA.stats, 'takedownAvg'), numberStat(profileB.stats, 'takedownAvg'), 'quedas a cada 15 min') ?? styles,
      submission: pair(pairFirst(profileA.stats, 'submissions-submissionLosses', 0), pairFirst(profileB.stats, 'submissions-submissionLosses', 0), 'vitórias por finalização') ?? styles,
      defense: pair(String(profileA.record.losses), String(profileB.record.losses), 'derrotas na carreira'),
      cardio: pair(total(profileA), total(profileB), 'lutas no cartel'),
    }

    return (Object.keys(details) as (keyof FighterAttributes)[])
      .map((attribute) => ({
        attribute,
        favors: (a[attribute] >= b[attribute] ? 'A' : 'B') as Corner,
        a: a[attribute],
        b: b[attribute],
        detail: details[attribute],
      }))
      .sort((left, right) => Math.abs(right.a - right.b) - Math.abs(left.a - left.b))
      .slice(0, 3)
  }

  /* ---------------------------------------------------------------- backtest */

  static backtest(seasonType: SeasonType): Promise<Backtest> {
    const now = Date.now()
    const entry = backtestCache.get(seasonType)
    if (entry && entry.expiresAt > now) return entry.data
    const data = FightInsightService.runBacktest(seasonType)
    data.catch(() => backtestCache.delete(seasonType))
    backtestCache.set(seasonType, { expiresAt: now + BACKTEST_TTL, data })
    return data
  }

  private static async runBacktest(seasonType: SeasonType): Promise<Backtest> {
    const finished = seasonType === SeasonType.HUMAN_MMA
      ? (await EspnMmaService.listFinished(BACKTEST_WINDOW_DAYS))
          .filter(({ fight }) => fight.competitorA.recordAvailable !== false && fight.competitorB.recordAvailable !== false)
          .slice(0, BACKTEST_MAX_FIGHTS)
      : FightView.renderMany(await FightModel.listBySeason({ seasonType, includeFinished: true, take: 100 }))
          .filter((fight) => fight.isFinished && fight.winnerId)
          .map((fight) => ({ fight, winnerId: fight.winnerId ?? '', round: null, wentToDecision: false }))

    const rows = await mapLimited(finished, CONCURRENCY, async (raw) => {
      const item = { ...raw, fight: beforeResult(raw.fight, raw.winnerId) }
      const analysis = await FightInsightService.analyze(item.fight, BACKTEST_RUNS).catch(() => null)
      if (!analysis) return null
      const { probability, goesToDecision } = analysis.forecast
      const pA = probability.a / Math.max(probability.a + probability.b, 1e-9)
      const aWon = item.winnerId === item.fight.competitorA.id
      const inverseA = 1 / item.fight.odds.a
      const oddsA = inverseA / (inverseA + 1 / item.fight.odds.b)
      return { item, pA, aWon, oddsA, goesToDecision }
    })
    const valid = rows.filter((row) => row !== null)
    const count = Math.max(valid.length, 1)

    const score = (probabilityOfA: (row: (typeof valid)[number]) => number) => ({
      accuracy: round(valid.filter((row) => (probabilityOfA(row) >= 0.5) === row.aWon).length / count),
      brier: round(valid.reduce((sum, row) => sum + (probabilityOfA(row) - (row.aWon ? 1 : 0)) ** 2, 0) / count),
    })

    const buckets = [
      { label: '50–60%', min: 0.5, max: 0.6 },
      { label: '60–70%', min: 0.6, max: 0.7 },
      { label: '70–80%', min: 0.7, max: 0.8 },
      { label: '80–100%', min: 0.8, max: 1.01 },
    ].map(({ label, min, max }) => {
      const inside = valid.filter((row) => {
        const favorite = Math.max(row.pA, 1 - row.pA)
        return favorite >= min && favorite < max
      })
      const size = Math.max(inside.length, 1)
      return {
        label,
        predicted: round(inside.reduce((sum, row) => sum + Math.max(row.pA, 1 - row.pA), 0) / size),
        actual: round(inside.filter((row) => (row.pA >= 0.5) === row.aWon).length / size),
        count: inside.length,
      }
    })

    const withRound = valid.filter((row) => row.item.round !== null)
    return {
      seasonType,
      isFictional: seasonType === SeasonType.ROBOT_ROOSTER,
      sample: valid.length,
      windowDays: BACKTEST_WINDOW_DAYS,
      model: score((row) => row.pA),
      odds: score((row) => row.oddsA),
      finishRate: withRound.length > 0
        ? {
            predicted: round(withRound.reduce((sum, row) => sum + (1 - row.goesToDecision), 0) / withRound.length),
            actual: round(withRound.filter((row) => !row.item.wentToDecision).length / withRound.length),
          }
        : null,
      calibration: buckets,
      recent: valid.slice(0, 10).map((row) => {
        const { fight } = row.item
        const modelPicksA = row.pA >= 0.5
        return {
          fightId: fight.id,
          date: fight.scheduledAt,
          competitorA: fight.competitorA.name,
          competitorB: fight.competitorB.name,
          winner: row.aWon ? fight.competitorA.name : fight.competitorB.name,
          modelPick: modelPicksA ? fight.competitorA.name : fight.competitorB.name,
          modelProbability: round(modelPicksA ? row.pA : 1 - row.pA),
          hit: modelPicksA === row.aWon,
        }
      }),
      caveats: seasonType === SeasonType.HUMAN_MMA
        ? [
            'O cartel de cada luta foi recalculado sem o resultado dela.',
            'As estatísticas de golpes e quedas são da carreira atual e ainda incluem a luta avaliada.',
            'Calibração ajustada em lutas mais antigas do que as avaliadas aqui.',
          ]
        : ['Galos são fictícios: o resultado é o lançado pelo administrador.'],
      generatedAt: new Date().toISOString(),
    }
  }
}
