import Constants from 'expo-constants'
import type { SeasonKey } from '../theme/types'

/* ------------------------------------------------------------------ DTOs
 * Espelham exatamente as Views do backend (src/views/*.ts).
 */
export interface CompetitorDTO {
  id: string
  recordAvailable?: boolean
  name: string
  team: string
  seasonType: SeasonKey
  spec: { weight: string; style: string }
  record: { wins: number; losses: number; draws: number; total: number; summary: string }
}

export interface FightDTO {
  id: string
  eventName?: string
  bettingOpen?: boolean
  seasonType: SeasonKey
  scheduledAt: string
  isFinished: boolean
  finishedAt: string | null
  winnerId: string | null
  isDraw: boolean
  competitorA: CompetitorDTO
  competitorB: CompetitorDTO
  odds: { a: number; b: number; houseMargin: number; impliedMargin: number }
}

interface FighterStat {
  name: string
  displayName: string
  displayValue: string
}

export interface FighterDetailsDTO extends CompetitorDTO {
  statistics: {
    summary: FighterStat[]
    categories: { displayName: string; stats: FighterStat[] }[]
  }
  history: {
    id: string
    eventName: string
    date: string
    result: string | null
    opponent: { name: string } | null
    method: string | null
    round: number | null
    time: string | null
  }[]
  upcomingFights: FightDTO[]
}

export type SimulationCorner = 'A' | 'B'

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

export interface FighterAttributes {
  striking: number
  power: number
  grappling: number
  submission: number
  defense: number
  cardio: number
}

export interface SimulationEvent {
  round: number
  second: number
  actor: SimulationCorner | null
  kind: SimulationEventKind
  damage: number
  health: { a: number; b: number }
  stamina: { a: number; b: number }
}

interface MethodBreakdown {
  KO: number
  SUBMISSION: number
  DECISION: number
}

export interface SimulationFactor {
  attribute: keyof FighterAttributes
  favors: SimulationCorner
  a: number
  b: number
  detail: string | null
}

export interface BacktestDTO {
  seasonType: SeasonKey
  isFictional: boolean
  sample: number
  windowDays: number
  model: { accuracy: number; brier: number }
  odds: { accuracy: number; brier: number }
  finishRate: { predicted: number; actual: number } | null
  calibration: { label: string; predicted: number; actual: number; count: number }[]
  recent: {
    fightId: string
    date: string
    competitorA: string
    competitorB: string
    winner: string
    modelPick: string
    modelProbability: number
    hit: boolean
  }[]
  caveats: string[]
  generatedAt: string
}

export type PredictionMethod = 'KO' | 'SUBMISSION' | 'DECISION'

export interface PredictionDTO {
  id: string
  fightId: string
  seasonType: SeasonKey
  scheduledAt: string
  competitorA: { id: string; name: string }
  competitorB: { id: string; name: string }
  pick: { winnerId: string; winnerName: string; method: PredictionMethod | null; round: number | null; confidence: number }
  modelProbability: number
  status: 'PENDING' | 'SCORED' | 'VOID'
  result: {
    winnerName: string | null
    method: PredictionMethod | null
    round: number | null
    points: number
    winnerHit: boolean
    methodHit: boolean
    roundHit: boolean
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

export interface SimulationDTO {
  fightId: string
  seasonType: SeasonKey
  competitors: {
    a: { id: string; name: string; attributes: FighterAttributes }
    b: { id: string; name: string; attributes: FighterAttributes }
  }
  forecast: {
    runs: number
    /** Chance calibrada pelo backtest (a que vira odd justa). */
    probability: { a: number; b: number; draw: number }
    /** Frequência bruta de vitórias nas simulações. */
    rawProbability: { a: number; b: number; draw: number }
    methods: { a: MethodBreakdown; b: MethodBreakdown }
    finishByRound: { round: number; a: number; b: number }[]
    goesToDecision: number
    averageRounds: number
    fairOdds: { a: number | null; b: number | null }
    cardOdds: { a: number; b: number }
  }
  factors: SimulationFactor[]
  replay: {
    seed: number
    rounds: number
    roundSeconds: number
    winner: SimulationCorner | null
    method: FinishMethod
    round: number
    second: number
    scorecards: { a: number; b: number }[]
    events: SimulationEvent[]
  }
}

export interface SeasonDTO {
  seasonType: SeasonKey
  label: string
  endsAt: string | null
  easChannel: string | null
  serverTime: string
}

export interface UserDTO {
  id: string
  name: string
  email: string
  role: 'PLAYER' | 'ADMIN'
  virtualCoins: number
  createdAt: string
}

export interface BetDTO {
  id: string
  amount: number
  oddAtPlacement: number
  potentialPayout: number
  status: 'PENDING' | 'WON' | 'LOST' | 'VOID'
  createdAt: string
  settledAt: string | null
  chosenWinner: CompetitorDTO
  fight: FightDTO
}

export interface PlaceBetResponse {
  bet: BetDTO
  balance: number
}

export interface AuthResponse {
  token: string
  user: UserDTO
}

/* ------------------------------------------------------------------ setup */

const DEFAULT_PORT = 3333
const REQUEST_TIMEOUT_MS = 10_000

/**
 * Resolve a URL da API sem exigir configuração manual:
 *   1. EXPO_PUBLIC_API_URL (env)
 *   2. expo.extra.apiUrl (app.json)
 *   3. IP do Metro (hostUri) — funciona em device físico e emulador
 *   4. localhost
 */
function resolveBaseUrl(): string {
  const fromEnv = process.env['EXPO_PUBLIC_API_URL']
  if (fromEnv) return fromEnv.replace(/\/$/, '')

  const fromConfig = Constants.expoConfig?.extra?.['apiUrl']
  if (typeof fromConfig === 'string' && fromConfig.length > 0) return fromConfig.replace(/\/$/, '')

  const hostUri = Constants.expoConfig?.hostUri
  const devHost = hostUri?.split(':')[0]
  if (devHost) return `http://${devHost}:${DEFAULT_PORT}`

  return `http://localhost:${DEFAULT_PORT}`
}

export const API_BASE_URL = resolveBaseUrl()
let authToken: string | null = null

export function setAuthToken(token: string | null): void {
  authToken = token
}

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

interface ErrorEnvelope {
  error?: { code?: string; message?: string }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(init?.headers ?? {}),
      },
    })

    const raw = await response.text()
    const payload = raw.length > 0 ? (JSON.parse(raw) as unknown) : null

    if (!response.ok) {
      const envelope = payload as ErrorEnvelope | null
      throw new ApiError(
        envelope?.error?.code ?? 'HTTP_ERROR',
        envelope?.error?.message ?? `Falha na requisição (${response.status}).`,
        response.status,
      )
    }

    return payload as T
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError('TIMEOUT', 'A API não respondeu em tempo. O backend está rodando?', 408)
    }
    throw new ApiError(
      'NETWORK_ERROR',
      `Não foi possível falar com a API em ${API_BASE_URL}. Verifique o backend.`,
      0,
    )
  } finally {
    clearTimeout(timeout)
  }
}

/* ------------------------------------------------------------------ rotas */

export const api = {
  /** RF06 — temporada ativa que define tema e dicionário. */
  getSeason: () => request<SeasonDTO>('/season'),

  /** RF03 — card de lutas da temporada. */
  getFights: (season?: SeasonKey) =>
    request<{ seasonType: SeasonKey; total: number; fights: FightDTO[] }>(
      season ? `/fights?season=${season}` : '/fights',
    ),

  /** RF02 — catálogo de competidores. */
  getCompetitors: (season?: SeasonKey) =>
    request<{ seasonType: SeasonKey; total: number; competitors: CompetitorDTO[] }>(
      season ? `/competitors?season=${season}` : '/competitors',
    ),

  login: (input: { email: string; password: string }) =>
    request<AuthResponse>('/auth/login', { method: 'POST', body: JSON.stringify(input) }),

  register: (input: { name: string; email: string; password: string }) =>
    request<AuthResponse>('/auth/register', { method: 'POST', body: JSON.stringify(input) }),

  getMe: () => request<UserDTO>('/auth/me'),

  /** Edição do próprio perfil. E-mail e senha exigem currentPassword. */
  updateMe: (input: { name?: string; email?: string; currentPassword?: string; newPassword?: string }) =>
    request<UserDTO>('/users/me', { method: 'PATCH', body: JSON.stringify(input) }),

  /** RF05 — efetivação da aposta. */
  getFighter: (id: string) => request<FighterDetailsDTO>(`/competitors/${encodeURIComponent(id)}`),

  /** Previsão Monte Carlo + uma luta simulada evento a evento. */
  simulateFight: (id: string, seed?: number) =>
    request<SimulationDTO>(
      `/fights/${encodeURIComponent(id)}/simulation${seed ? `?seed=${seed}` : ''}`,
    ),

  /** Item de credibilidade: o simulador medido em lutas reais já encerradas. */
  getBacktest: (season: SeasonKey) => request<BacktestDTO>(`/fights/backtest?season=${season}`),

  createPrediction: (input: {
    fightId: string
    winnerId: string
    method: PredictionMethod | null
    round: number | null
    confidence: number
  }) => request<PredictionDTO>('/predictions', { method: 'POST', body: JSON.stringify(input) }),

  getMyPredictions: (season: SeasonKey) =>
    request<{ seasonType: SeasonKey; summary: PredictionSummaryDTO; predictions: PredictionDTO[] }>(
      `/users/me/predictions?season=${season}`,
    ),

  getLeaderboard: (season: SeasonKey) =>
    request<{ seasonType: SeasonKey; entries: LeaderboardEntryDTO[] }>(`/predictions/leaderboard?season=${season}`),

  placeBet: (input: { fightId: string; chosenWinnerId: string; amount: number; expectedOdd?: number }) =>
    request<PlaceBetResponse>('/bets', { method: 'POST', body: JSON.stringify(input) }),

  getMyBets: () => request<{ total: number; bets: BetDTO[] }>('/users/me/bets'),
  getUserBets: () => request<{ total: number; bets: BetDTO[] }>('/users/me/bets'),
  claimDailyBonus: () =>
    request<{ success: boolean; bonusAdded: number; virtualCoins: number }>('/users/me/daily-bonus', {
      method: 'POST',
    }),
}
