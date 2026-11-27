import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Polygon } from 'react-native-svg'
import { api, ApiError } from '../../api/client'
import type {
  BacktestDTO,
  FightDTO,
  FighterAttributes,
  PredictionDTO,
  SimulationCorner,
  SimulationDTO,
  SimulationEvent,
} from '../../api/client'
import { useBacktest } from '../../hooks/useBacktest'
import { useSeasonTheme } from '../../theme'
import type { AppTheme, SimulationDictionary } from '../../theme/types'
import { cornerColor } from '../FightCard'
import { Icon } from '../Icon'
import { ArenaFloor, FighterSprite, SPRITE_RATIO } from './Sprites'
import type { SpritePose } from './Sprites'
import { PredictionForm } from './PredictionForm'

export interface FightSimulatorProps {
  fight: FightDTO | null
  onClose: () => void
  /** Palpite que o usuário já fez nesta luta, se houver. */
  prediction?: PredictionDTO | null
  /** Sem este callback o simulador não oferece o palpite (ex.: luta encerrada). */
  onPredicted?: (prediction: PredictionDTO) => void
}

type Speed = 1 | 2 | 4

const CORNERS: SimulationCorner[] = ['A', 'B']
const ATTRIBUTE_KEYS: (keyof FighterAttributes)[] = ['striking', 'power', 'grappling', 'submission', 'defense', 'cardio']
const STRIKE_KINDS = new Set(['STRIKE', 'HEAVY_STRIKE', 'GROUND_STRIKE', 'KNOCKDOWN', 'KO'])
/** Ações que só acontecem em pé: se aparecem, a luta voltou a ficar em pé. */
const STANDING_KINDS = new Set(['STRIKE', 'HEAVY_STRIKE', 'MISS', 'TAKEDOWN_STUFFED', 'KNOCKDOWN', 'STAND_UP', 'ROUND_END'])
const STEP_MS = 1050

const LIGHT_TECHNIQUES: SpritePose[] = ['jab', 'cross', 'jab', 'lowKick']
const HEAVY_TECHNIQUES: SpritePose[] = ['hook', 'headKick', 'cross', 'uppercut']

/** Escolhe o golpe do MMA de forma estável para o mesmo replay. */
function pickTechnique(kind: SimulationEvent['kind'], eventIndex: number): SpritePose {
  if (kind === 'GROUND_STRIKE') return 'groundPunch'
  const pool = kind === 'STRIKE' || kind === 'MISS' ? LIGHT_TECHNIQUES : HEAVY_TECHNIQUES
  return pool[(eventIndex * 7 + 3) % pool.length] ?? 'jab'
}

function other(corner: SimulationCorner): SimulationCorner {
  return corner === 'A' ? 'B' : 'A'
}

/** +1 = canto 1 ataca para a direita; −1 = canto 2 ataca para a esquerda. */
function direction(corner: SimulationCorner): number {
  return corner === 'A' ? 1 : -1
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`
}

function clock(second: number): string {
  return `${Math.floor(second / 60)}:${String(second % 60).padStart(2, '0')}`
}

function useCornerValues(initial: number) {
  return useRef({ A: new Animated.Value(initial), B: new Animated.Value(initial) }).current
}

export function FightSimulator({ fight, onClose, prediction = null, onPredicted }: FightSimulatorProps) {
  const { theme, dictionary } = useSeasonTheme()
  const sim = dictionary.simulation
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const styles = useMemo(() => createStyles(theme), [theme])

  const [data, setData] = useState<SimulationDTO | null>(null)
  /** Primeiro o palpite, depois a máquina: evita que os números dela ancorem o usuário. */
  const [stage, setStage] = useState<'predict' | 'simulate'>('simulate')
  const backtest = useBacktest(theme.key)
  const predictionRef = useRef(prediction)
  predictionRef.current = prediction
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  /** Quantos eventos do replay já foram exibidos. */
  const [index, setIndex] = useState(0)
  const [isPlaying, setIsPlaying] = useState(false)
  const [speed, setSpeed] = useState<Speed>(1)
  const [poses, setPoses] = useState<Record<SimulationCorner, SpritePose>>({ A: 'guard', B: 'guard' })
  const [hit, setHit] = useState<{ corner: SimulationCorner; text: string } | null>(null)
  const [banner, setBanner] = useState<string | null>(null)

  const offset = useCornerValues(0)
  const lift = useCornerValues(0)
  const tilt = useCornerValues(0)
  /** Inclinação do tronco no golpe (somada à rotação de queda). */
  const lean = useCornerValues(0)
  /** Gingado parado (MMA) / ciscar (galos). */
  const bob = useCornerValues(0)
  const flash = useCornerValues(0)
  const health = useCornerValues(100)
  const stamina = useCornerValues(100)
  const hitFloat = useRef(new Animated.Value(0)).current
  const bannerOpacity = useRef(new Animated.Value(0)).current
  const poseTimers = useRef<Record<SimulationCorner, ReturnType<typeof setTimeout>[]>>({ A: [], B: [] })

  /* ---------------------------------------------------------------- medidas */

  const arenaWidth = width - theme.spacing(4)
  const arenaHeight = arenaWidth * 0.8
  const spriteSize = arenaWidth * 0.27
  const spriteHeight = spriteSize * SPRITE_RATIO
  const floorY = arenaHeight * 0.72 + arenaHeight * 0.24 * 0.3
  const baseLeft = {
    A: arenaWidth / 2 - arenaWidth * 0.015 - spriteSize,
    B: arenaWidth / 2 + arenaWidth * 0.015,
  }
  const reach = arenaWidth * 0.07
  const lyingDrop = spriteHeight / 2 - spriteSize * 0.22

  /* ---------------------------------------------------------------- dados */

  const events = data?.replay.events ?? []
  const isFinished = data !== null && index >= events.length
  const names = useMemo(
    () => ({ A: data?.competitors.a.name ?? '', B: data?.competitors.b.name ?? '' }),
    [data],
  )

  /** Quem está por cima no chão depois de cada evento (null = em pé). */
  const groundAfter = useMemo(() => {
    let top: SimulationCorner | null = null
    return events.map((event) => {
      if (event.kind === 'TAKEDOWN' && event.actor) top = event.actor
      else if (STANDING_KINDS.has(event.kind)) top = null
      return top
    })
  }, [events])

  const resetStage = useCallback(() => {
    for (const corner of CORNERS) {
      poseTimers.current[corner].forEach(clearTimeout)
      poseTimers.current[corner] = []
      offset[corner].setValue(0)
      lift[corner].setValue(0)
      tilt[corner].setValue(0)
      lean[corner].setValue(0)
      flash[corner].setValue(0)
      health[corner].setValue(100)
      stamina[corner].setValue(100)
    }
    bannerOpacity.setValue(0)
    setPoses({ A: 'guard', B: 'guard' })
    setHit(null)
    setBanner(null)
    setIndex(0)
  }, [offset, lift, tilt, lean, flash, health, stamina, bannerOpacity])

  const load = useCallback(
    async (seed?: number) => {
      if (!fight) return
      setIsLoading(true)
      setIsPlaying(false)
      setError(null)
      try {
        const result = await api.simulateFight(fight.id, seed)
        resetStage()
        setData(result)
        setIsPlaying(true)
      } catch (cause) {
        setError(cause instanceof ApiError ? cause.message : 'Não foi possível simular a luta.')
      } finally {
        setIsLoading(false)
      }
    },
    [fight, resetStage],
  )

  useEffect(() => {
    if (!fight) {
      setData(null)
      resetStage()
      return
    }
    const isOpen = !fight.isFinished && fight.bettingOpen !== false && Date.parse(fight.scheduledAt) > Date.now()
    if (onPredicted && isOpen && !predictionRef.current) {
      setStage('predict')
      return
    }
    setStage('simulate')
    void load()
    // Decide a etapa só quando o simulador abre; o palpite recém-feito não deve recarregar.
  }, [fight, load, resetStage])

  function finishPrediction(created: PredictionDTO | null) {
    if (created) onPredicted?.(created)
    setStage('simulate')
    void load()
  }

  useEffect(() => {
    const timers = poseTimers.current
    return () => CORNERS.forEach((corner) => timers[corner].forEach(clearTimeout))
  }, [])

  /* ---------------------------------------------------------------- animação */

  /** Encadeia quadros-chave de um canto e volta para a guarda no fim. */
  const playPoses = useCallback((corner: SimulationCorner, frames: [SpritePose, number][]) => {
    poseTimers.current[corner].forEach(clearTimeout)
    poseTimers.current[corner] = []
    let elapsed = 0
    for (const [pose, duration] of frames) {
      const at = elapsed
      if (at === 0) setPoses((current) => ({ ...current, [corner]: pose }))
      else poseTimers.current[corner].push(setTimeout(() => setPoses((current) => ({ ...current, [corner]: pose })), at))
      elapsed += duration
    }
    poseTimers.current[corner].push(setTimeout(() => setPoses((current) => ({ ...current, [corner]: 'guard' })), elapsed))
  }, [])

  const showBanner = useCallback(
    (text: string) => {
      setBanner(text)
      bannerOpacity.setValue(0)
      Animated.sequence([
        Animated.timing(bannerOpacity, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.delay(900 / speed),
        Animated.timing(bannerOpacity, { toValue: 0, duration: 260, useNativeDriver: true }),
      ]).start()
    },
    [bannerOpacity, speed],
  )

  const applyEvent = useCallback(
    (event: SimulationEvent, eventIndex: number, top: SimulationCorner | null, roundsTotal: number) => {
      const unit = 1 / speed
      const ms = (value: number) => value * unit
      const move = (value: Animated.Value, toValue: number, duration: number, easing = Easing.out(Easing.quad)) =>
        Animated.timing(value, { toValue, duration: ms(duration), easing, useNativeDriver: true })
      const wait = (duration: number) => Animated.delay(ms(duration))
      const isRooster = theme.key === 'ROBOT_ROOSTER'

      // Barras de vida e fôlego acompanham o placar do evento.
      for (const corner of CORNERS) {
        const key = corner === 'A' ? 'a' : 'b'
        Animated.timing(health[corner], { toValue: event.health[key], duration: ms(320), useNativeDriver: false }).start()
        Animated.timing(stamina[corner], { toValue: event.stamina[key], duration: ms(320), useNativeDriver: false }).start()
      }

      const actor = event.actor
      const target = actor ? other(actor) : null

      // Posição de base: em pé lado a lado, ou um por cima do outro no chão.
      for (const corner of CORNERS) {
        const isBottom = top !== null && corner !== top
        const isTop = top === corner
        const lying = isBottom || ((event.kind === 'KO' || event.kind === 'SUBMISSION') && corner !== actor)
        // Na queda, quem é derrubado só cai depois do ataque chegar.
        const delay = event.kind === 'TAKEDOWN' && corner === target ? 220 : event.kind === 'KO' && corner === target ? 160 : 0
        Animated.sequence([
          wait(delay),
          Animated.parallel([
            move(tilt[corner], lying ? -90 * direction(corner) : 0, 280),
            move(lift[corner], lying ? lyingDrop : isTop ? spriteHeight * 0.2 : 0, 280),
            move(offset[corner], isTop ? direction(corner) * reach * 1.4 : 0, 280),
          ]),
        ]).start()
      }

      if (!actor || !target) {
        if (event.kind === 'ROUND_END' && event.round < roundsTotal) {
          showBanner(`${sim.events.ROUND_END.replace(/\.$/, '')} ${event.round}`)
        }
        return
      }

      const dir = direction(actor)
      const base = top === actor ? dir * reach * 1.4 : 0
      const impactAt = isRooster ? 300 : 210
      const lands = STRIKE_KINDS.has(event.kind)

      const impact = () => {
        Animated.sequence([
          wait(impactAt),
          Animated.timing(flash[target], { toValue: 1, duration: ms(60), useNativeDriver: true }),
          Animated.timing(flash[target], { toValue: 0, duration: ms(380), useNativeDriver: true }),
        ]).start()
        if (event.kind !== 'KO') {
          poseTimers.current[target].push(setTimeout(() => playPoses(target, [['hurt', ms(380)]]), ms(impactAt)))
          // A cabeça/corpo de quem apanha joga para trás e volta.
          Animated.sequence([
            wait(impactAt),
            move(lean[target], -14 * direction(target), 90),
            move(lean[target], 0, 320),
          ]).start()
        }
        if (top === null && event.kind !== 'KO' && event.kind !== 'KNOCKDOWN') {
          Animated.sequence([wait(impactAt), move(offset[target], dir * reach * 0.45, 100), move(offset[target], 0, 300)]).start()
        }
        if (event.kind === 'KNOCKDOWN') {
          Animated.sequence([
            wait(impactAt),
            Animated.parallel([move(tilt[target], -75 * direction(target), 220), move(lift[target], lyingDrop * 0.8, 220)]),
            wait(420),
            Animated.parallel([move(tilt[target], 0, 280), move(lift[target], 0, 280)]),
          ]).start()
        }
        if (event.damage > 0) {
          poseTimers.current[target].push(
            setTimeout(() => {
              setHit({ corner: target, text: `-${event.damage}` })
              hitFloat.setValue(0)
              Animated.timing(hitFloat, { toValue: 1, duration: ms(700), useNativeDriver: true }).start()
            }, ms(impactAt)),
          )
        }
      }

      /* ------------------------------------------------ galos: salto batendo asas */
      if (isRooster) {
        const jump = spriteHeight * (event.kind === 'HEAVY_STRIKE' || event.kind === 'KNOCKDOWN' || event.kind === 'KO' ? 0.42 : 0.34)
        const airborne = (corner: SimulationCorner, height: number, forward: number, airtime: number) =>
          Animated.sequence([
            Animated.parallel([move(lift[corner], spriteHeight * 0.04, 90), move(lean[corner], -6 * direction(corner), 90)]),
            Animated.parallel([
              move(lift[corner], -height, airtime * 0.45, Easing.out(Easing.quad)),
              move(offset[corner], forward, airtime * 0.45),
              move(lean[corner], -18 * direction(corner), airtime * 0.45),
            ]),
            Animated.parallel([
              move(lift[corner], 0, airtime * 0.55, Easing.in(Easing.quad)),
              move(offset[corner], corner === top ? direction(corner) * reach * 1.4 : 0, airtime * 0.55),
              move(lean[corner], 0, airtime * 0.55),
            ]),
          ])
        const flutter = (finisher: SpritePose): [SpritePose, number][] => [
          ['windup', ms(90)], ['flap', ms(70)], ['guard', ms(50)], ['flap', ms(70)], [finisher, ms(170)], ['flap', ms(90)],
        ]

        if (event.kind === 'GROUND_STRIKE') {
          playPoses(actor, [['flap', ms(80)], ['spurKick', ms(160)], ['flap', ms(80)]])
          Animated.sequence([move(lift[actor], spriteHeight * 0.08, 120), move(lift[actor], spriteHeight * 0.2, 200)]).start()
          impact()
          return
        }
        if (lands || event.kind === 'MISS' || event.kind === 'TAKEDOWN' || event.kind === 'TAKEDOWN_STUFFED') {
          playPoses(actor, flutter(lands || event.kind === 'MISS' ? 'spurKick' : 'flap'))
          airborne(actor, jump, base + dir * reach * (event.kind === 'TAKEDOWN' ? 1.8 : 1.4), 560).start()
          // Galos costumam subir juntos e se chocar no ar.
          const meetsInAir = event.kind === 'MISS' || event.kind === 'TAKEDOWN_STUFFED' || (lands && top === null && eventIndex % 2 === 0)
          if (meetsInAir) {
            playPoses(target, flutter(event.kind === 'MISS' || event.kind === 'TAKEDOWN_STUFFED' ? 'spurKick' : 'flap'))
            airborne(target, jump * 0.85, dir * reach * (lands ? 0.1 : -0.2), 540).start()
          }
          if (lands) impact()
          return
        }
        if (event.kind === 'STAND_UP' || event.kind === 'SUB_ESCAPE') {
          playPoses(actor, [['flap', ms(80)], ['guard', ms(60)], ['flap', ms(80)], ['guard', ms(60)], ['flap', ms(80)]])
          return
        }
      }

      /* ------------------------------------------------ MMA: golpes em quadros */
      const technique = pickTechnique(event.kind, eventIndex)
      const isKick = technique === 'lowKick' || technique === 'headKick'

      if (lands || event.kind === 'MISS') {
        const windup: [SpritePose, number] = ['windup', ms(isKick ? 140 : 100)]
        playPoses(actor, [windup, [technique, ms(isKick ? 260 : 200)]])
        const reachOut = top === actor ? 0 : dir * reach * (isKick ? 1.3 : technique === 'cross' ? 1.9 : 1.7)
        const bodyLean = isKick ? -12 : technique === 'uppercut' ? 4 : technique === 'groundPunch' ? 14 : 9
        Animated.sequence([
          Animated.parallel([move(offset[actor], base - dir * 4, isKick ? 140 : 100), move(lean[actor], -4 * dir, 100)]),
          Animated.parallel([move(offset[actor], base + reachOut, 110), move(lean[actor], bodyLean * dir, 110)]),
          wait(isKick ? 160 : 90),
          Animated.parallel([move(offset[actor], base, 240), move(lean[actor], 0, 240)]),
        ]).start()
        if (technique === 'groundPunch') {
          Animated.sequence([wait(100), move(lift[actor], spriteHeight * 0.26, 110), move(lift[actor], spriteHeight * 0.2, 220)]).start()
        }
        if (lands) {
          impact()
        } else {
          // Esquiva: quem defende inclina para trás e dá um passo.
          Animated.sequence([
            wait(120),
            Animated.parallel([move(lean[target], -16 * direction(target), 120), move(offset[target], dir * reach * 0.5, 140)]),
            Animated.parallel([move(lean[target], 0, 260), move(offset[target], 0, 300)]),
          ]).start()
        }
      } else if (event.kind === 'TAKEDOWN' || event.kind === 'TAKEDOWN_STUFFED') {
        // Entrada nas pernas: abaixa, inclina e avança.
        playPoses(actor, [['windup', ms(120)], ['hook', ms(260)]])
        const stuffed = event.kind === 'TAKEDOWN_STUFFED'
        Animated.sequence([
          Animated.parallel([
            move(lean[actor], 28 * dir, 160),
            move(lift[actor], spriteHeight * 0.14, 160),
            move(offset[actor], dir * reach * (stuffed ? 0.8 : 1), 200),
          ]),
          wait(120),
          Animated.parallel([
            move(lean[actor], 0, 260),
            move(lift[actor], stuffed ? 0 : spriteHeight * 0.2, 260),
            move(offset[actor], stuffed ? -dir * reach * 0.3 : dir * reach * 1.4, 260),
          ]),
          ...(stuffed ? [move(offset[actor], 0, 240)] : []),
        ]).start()
        if (stuffed) {
          Animated.sequence([wait(160), move(lean[target], 18 * direction(target), 140), move(lean[target], 0, 280)]).start()
        }
      } else if (event.kind === 'SUB_ATTEMPT' || event.kind === 'SUB_ESCAPE' || event.kind === 'SUBMISSION') {
        playPoses(event.kind === 'SUB_ESCAPE' ? actor : target, [['hurt', ms(520)]])
        Animated.sequence([6, -6, 5, -5, 3, 0].map((delta) => move(offset[target], delta, 70))).start()
      } else if (event.kind === 'STAND_UP') {
        Animated.sequence([move(lean[actor], -10 * dir, 140), move(lean[actor], 0, 220)]).start()
      }

      if (event.kind === 'DECISION' || event.kind === 'KO' || event.kind === 'SUBMISSION') {
        // Comemoração do vencedor.
        if (isRooster) playPoses(actor, [['guard', ms(300)], ['flap', ms(120)], ['guard', ms(80)], ['flap', ms(120)], ['guard', ms(80)], ['flap', ms(160)]])
        Animated.sequence([
          wait(event.kind === 'DECISION' ? 0 : 420),
          move(lift[actor], -spriteHeight * 0.16, 200),
          move(lift[actor], 0, 240, Easing.in(Easing.quad)),
        ]).start()
      }
    },
    [speed, theme.key, health, stamina, tilt, lift, lean, offset, flash, hitFloat, lyingDrop, spriteHeight, reach, playPoses, showBanner, sim.round],
  )

  // Relógio da reprodução: um evento por passo, mais pausa nos intervalos.
  useEffect(() => {
    if (!data || !isPlaying) return
    if (index >= events.length) {
      setIsPlaying(false)
      return
    }
    const previous = events[index - 1]
    const pause = index === 0 ? 500 : previous?.kind === 'ROUND_END' ? STEP_MS * 1.6 : STEP_MS
    const timer = setTimeout(() => {
      const event = events[index]
      if (event) applyEvent(event, index, groundAfter[index] ?? null, data.replay.rounds)
      setIndex((current) => current + 1)
    }, pause / speed)
    return () => clearTimeout(timer)
  }, [data, isPlaying, index, events, groundAfter, applyEvent, speed])

  function replaySame() {
    resetStage()
    setIsPlaying(true)
  }

  function skipToEnd() {
    const lastIndex = events.length - 1
    const last = events[lastIndex]
    if (!data || !last) return
    setIsPlaying(false)
    applyEvent(last, lastIndex, groundAfter[lastIndex] ?? null, data.replay.rounds)
    setIndex(events.length)
  }

  function cycleSpeed() {
    setSpeed((current) => (current === 1 ? 2 : current === 2 ? 4 : 1))
  }

  /* ---------------------------------------------------------------- render */

  const current = events[Math.max(0, index - 1)]
  const lastTop = index > 0 ? groundAfter[index - 1] ?? null : null
  const finishedBy = isFinished && (data?.replay.method === 'KO' || data?.replay.method === 'SUBMISSION')
    ? data.replay.winner
    : null
  const lyingCorner: SimulationCorner | null = lastTop ? other(lastTop) : finishedBy ? other(finishedBy) : null
  const isGrounded = lastTop !== null || finishedBy !== null

  // Gingado parado: para quando alguém está no chão.
  useEffect(() => {
    const amplitude = theme.key === 'ROBOT_ROOSTER' ? 2.5 : 3.5
    const loops = CORNERS.map((corner) => {
      bob[corner].setValue(0)
      if (!data || isGrounded) return null
      const half = corner === 'A' ? 330 : 380
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(bob[corner], { toValue: -amplitude, duration: half, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(bob[corner], { toValue: 0, duration: half, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      )
      loop.start()
      return loop
    })
    return () => loops.forEach((loop) => loop?.stop())
  }, [data, isGrounded, bob, theme.key])
  const narration = events
    .slice(0, index)
    .filter((event) => event.kind !== 'ROUND_END')
    .slice(-4)
    .reverse()

  return (
    <Modal visible={fight !== null} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.topBar}>
          <View style={styles.topTitle}>
            <Text style={styles.eyebrow}>{dictionary.arena}</Text>
            <Text style={styles.title}>{sim.title}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar simulador"
            onPress={onClose}
            hitSlop={8}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Icon name="close" size={20} color={theme.palette.text} />
          </Pressable>
        </View>

        {stage === 'predict' && fight ? (
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + theme.spacing(4) }]}>
            <PredictionForm fight={fight} onPredicted={finishPrediction} onSkip={() => finishPrediction(null)} />
          </ScrollView>
        ) : error ? (
          <View style={styles.centered}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => void load()} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>Tentar novamente</Text>
            </Pressable>
          </View>
        ) : !data ? (
          <View style={styles.centered}>
            <ActivityIndicator color={theme.palette.primary} size="large" />
            <Text style={styles.mutedText}>Rodando milhares de lutas...</Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + theme.spacing(4) }]}>
            {/* placar */}
            <View style={styles.hud}>
              {CORNERS.map((corner) => (
                <View key={corner} style={[styles.hudSide, corner === 'B' && styles.hudSideRight]}>
                  <Text style={[styles.hudName, corner === 'B' && styles.textRight]} numberOfLines={1}>
                    {names[corner]}
                  </Text>
                  <Meter value={health[corner]} color={cornerColor(theme, corner)} height={8} align={corner} theme={theme} />
                  <Meter value={stamina[corner]} color={theme.palette.accent} height={3} align={corner} theme={theme} />
                </View>
              ))}
            </View>
            <View style={styles.clockRow}>
              <Icon name="timer" size={13} color={theme.palette.textMuted} />
              <Text style={styles.clockText}>
                {current
                  ? `${sim.round} ${current.round}/${data.replay.rounds} · ${clock(current.second)}`
                  : `${sim.round} 1/${data.replay.rounds} · 0:00`}
              </Text>
            </View>

            {/* arena */}
            <View style={[styles.arena, { height: arenaHeight }]}>
              <ArenaFloor
                season={theme.key}
                width={arenaWidth}
                height={arenaHeight}
                primary={theme.palette.primary}
                border={theme.palette.border}
              />
              {CORNERS.map((corner) => (
                <Animated.View
                  key={`shadow-${corner}`}
                  style={[
                    styles.shadow,
                    {
                      left: baseLeft[corner] + spriteSize * 0.1,
                      top: floorY - 4,
                      width: spriteSize * (lyingCorner === corner ? 1.3 : 0.8),
                      transform: [{ translateX: offset[corner] }],
                    },
                  ]}
                />
              ))}
              {CORNERS.map((corner) => (
                <Animated.View
                  key={corner}
                  style={[
                    styles.sprite,
                    {
                      left: baseLeft[corner],
                      top: floorY - spriteHeight,
                      width: spriteSize,
                      height: spriteHeight,
                      transform: [
                        { translateX: offset[corner] },
                        { translateY: Animated.add(lift[corner], bob[corner]) },
                        {
                          rotate: Animated.add(tilt[corner], lean[corner]).interpolate({
                            inputRange: [-180, 180],
                            outputRange: ['-180deg', '180deg'],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <FighterSprite
                    season={theme.key}
                    color={cornerColor(theme, corner)}
                    pose={poses[corner]}
                    mirrored={corner === 'B'}
                    size={spriteSize}
                  />
                </Animated.View>
              ))}

              {CORNERS.map((corner) => (
                <Animated.View
                  key={`impact-${corner}`}
                  pointerEvents="none"
                  style={[
                    styles.impact,
                    {
                      left: baseLeft[corner] + spriteSize * (corner === 'A' ? 0.45 : 0.05),
                      top: lyingCorner === corner ? floorY - spriteSize * 0.55 : floorY - spriteHeight * 0.9,
                      opacity: flash[corner],
                      transform: [{ translateX: offset[corner] }, { scale: flash[corner] }],
                    },
                  ]}
                >
                  <Impact size={spriteSize * 0.5} color={theme.palette.accent} />
                </Animated.View>
              ))}

              {hit ? (
                <Animated.Text
                  style={[
                    styles.damage,
                    {
                      left: baseLeft[hit.corner] + spriteSize * 0.3,
                      top: floorY - spriteHeight - 6,
                      opacity: hitFloat.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
                      transform: [{ translateY: hitFloat.interpolate({ inputRange: [0, 1], outputRange: [0, -34] }) }],
                    },
                  ]}
                >
                  {hit.text}
                </Animated.Text>
              ) : null}

              {banner ? (
                <Animated.View pointerEvents="none" style={[styles.banner, { opacity: bannerOpacity }]}>
                  <Text style={styles.bannerText}>{banner}</Text>
                </Animated.View>
              ) : null}

              {isFinished ? <ResultOverlay data={data} names={names} sim={sim} theme={theme} styles={styles} /> : null}
            </View>

            {/* controles */}
            <View style={styles.controls}>
              <ControlButton
                icon={isPlaying ? 'pause' : isFinished ? 'replay' : 'play'}
                label={isPlaying ? 'Pausar' : isFinished ? 'Rever' : 'Continuar'}
                onPress={() => (isFinished ? replaySame() : setIsPlaying((value) => !value))}
                theme={theme}
                styles={styles}
              />
              <ControlButton icon="fastForward" label={`${speed}x`} onPress={cycleSpeed} theme={theme} styles={styles} />
              <ControlButton icon="skip" label="Pular" onPress={skipToEnd} disabled={isFinished} theme={theme} styles={styles} />
              <ControlButton
                icon="dices"
                label={sim.replayAgain}
                onPress={() => void load()}
                disabled={isLoading}
                theme={theme}
                styles={styles}
                highlighted
              />
            </View>

            {/* narração */}
            <View style={styles.panel}>
              {narration.length === 0 ? (
                <Text style={styles.mutedText}>A luta vai começar...</Text>
              ) : (
                narration.map((event, position) => (
                  <View key={`${index}-${position}`} style={styles.narrationRow}>
                    <View
                      style={[
                        styles.narrationDot,
                        { backgroundColor: event.actor ? cornerColor(theme, event.actor) : theme.palette.textMuted },
                      ]}
                    />
                    <Text style={[styles.narrationText, position === 0 && styles.narrationLatest]}>
                      {narrate(sim, event, names)}
                    </Text>
                  </View>
                ))
              )}
            </View>

            <Forecast
              data={data}
              names={names}
              sim={sim}
              theme={theme}
              styles={styles}
              prediction={prediction}
              backtest={backtest}
            />
            <Factors data={data} names={names} sim={sim} theme={theme} styles={styles} />
            <Attributes data={data} sim={sim} theme={theme} styles={styles} />
          </ScrollView>
        )}
      </View>
    </Modal>
  )
}

/* ------------------------------------------------------------------ peças */

type Styles = ReturnType<typeof createStyles>

function narrate(sim: SimulationDictionary, event: SimulationEvent, names: Record<SimulationCorner, string>): string {
  const actor = event.actor
  return sim.events[event.kind]
    .replaceAll('{a}', actor ? names[actor] : '')
    .replaceAll('{b}', actor ? names[other(actor)] : '')
}

function Meter(props: { value: Animated.Value; color: string; height: number; align: SimulationCorner; theme: AppTheme }) {
  const { value, color, height, align, theme } = props
  return (
    <View
      style={{
        height,
        borderRadius: height / 2,
        backgroundColor: theme.palette.surfaceAlt,
        overflow: 'hidden',
        marginTop: 5,
        flexDirection: align === 'A' ? 'row' : 'row-reverse',
      }}
    >
      <Animated.View
        style={{
          backgroundColor: color,
          width: value.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'], extrapolate: 'clamp' }),
        }}
      />
    </View>
  )
}

function Impact({ size, color }: { size: number; color: string }) {
  const points = Array.from({ length: 16 }, (_, index) => {
    const angle = (index * Math.PI) / 8
    const radius = index % 2 === 0 ? 50 : 22
    return `${50 + Math.cos(angle) * radius},${50 + Math.sin(angle) * radius}`
  }).join(' ')
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Polygon points={points} fill={color} opacity={0.9} />
      <Polygon points={points} fill="#fff" transform="translate(25 25) scale(0.5)" />
    </Svg>
  )
}

function ControlButton(props: {
  icon: 'play' | 'pause' | 'replay' | 'fastForward' | 'skip' | 'dices'
  label: string
  onPress: () => void
  disabled?: boolean
  highlighted?: boolean
  theme: AppTheme
  styles: Styles
}) {
  const { icon, label, onPress, disabled, highlighted, theme, styles } = props
  const color = highlighted ? theme.palette.primaryContrast : theme.palette.text
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.control,
        highlighted && styles.controlHighlighted,
        (pressed || disabled) && styles.pressed,
      ]}
    >
      <Icon name={icon} size={18} color={color} />
      <Text style={[styles.controlText, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  )
}

function ResultOverlay(props: {
  data: SimulationDTO
  names: Record<SimulationCorner, string>
  sim: SimulationDictionary
  theme: AppTheme
  styles: Styles
}) {
  const { data, names, sim, theme, styles } = props
  const { replay } = data
  const totals = replay.scorecards.reduce((sum, card) => ({ a: sum.a + card.a, b: sum.b + card.b }), { a: 0, b: 0 })
  const detail = replay.method === 'DECISION' || replay.method === 'DRAW'
    ? `${sim.methods[replay.method]} · ${totals.a} × ${totals.b}`
    : `${sim.methods[replay.method]} · ${sim.round} ${replay.round}, ${clock(replay.second)}`
  return (
    <View style={styles.result}>
      <Icon name="trophy" size={18} color={replay.winner ? cornerColor(theme, replay.winner) : theme.palette.info} />
      <Text style={styles.resultTitle} numberOfLines={2}>
        {replay.winner ? names[replay.winner] : sim.methods.DRAW}
      </Text>
      <Text style={styles.resultDetail}>{detail}</Text>
    </View>
  )
}

function Forecast(props: {
  data: SimulationDTO
  names: Record<SimulationCorner, string>
  sim: SimulationDictionary
  theme: AppTheme
  styles: Styles
  prediction: PredictionDTO | null
  backtest: BacktestDTO | null
}) {
  const { data, names, sim, theme, styles, prediction, backtest } = props
  const { forecast } = data
  const sides = [
    { corner: 'A' as const, probability: forecast.probability.a, methods: forecast.methods.a, fair: forecast.fairOdds.a, card: forecast.cardOdds.a },
    { corner: 'B' as const, probability: forecast.probability.b, methods: forecast.methods.b, fair: forecast.fairOdds.b, card: forecast.cardOdds.b },
  ]

  return (
    <View style={styles.panel}>
      <View style={styles.panelHeader}>
        <Icon name="activity" size={16} color={theme.palette.accent} />
        <Text style={styles.panelTitle}>{sim.forecastTitle}</Text>
      </View>
      <Text style={styles.mutedText}>
        {forecast.runs.toLocaleString('pt-BR')} {sim.forecastHint}
      </Text>
      {backtest && backtest.sample > 0 ? <BacktestBadge backtest={backtest} theme={theme} styles={styles} /> : null}
      {prediction ? (
        <YouVersusMachine data={data} names={names} prediction={prediction} theme={theme} styles={styles} />
      ) : null}

      <View style={styles.probabilityRow}>
        {sides.map(({ corner, probability }) => (
          <View key={corner} style={[styles.probabilitySide, corner === 'B' && styles.hudSideRight]}>
            <Text style={[styles.probabilityValue, { color: cornerColor(theme, corner) }]}>{percent(probability)}</Text>
            <Text style={[styles.mutedText, corner === 'B' && styles.textRight]} numberOfLines={1}>
              {names[corner]}
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.probabilityTrack}>
        <View style={{ flex: forecast.probability.a, backgroundColor: cornerColor(theme, 'A') }} />
        {forecast.probability.draw > 0 ? (
          <View style={{ flex: forecast.probability.draw, backgroundColor: theme.palette.textMuted }} />
        ) : null}
        <View style={{ flex: forecast.probability.b, backgroundColor: cornerColor(theme, 'B') }} />
      </View>
      {forecast.probability.draw > 0 ? (
        <Text style={[styles.mutedText, styles.centerText]}>
          {sim.methods.DRAW}: {percent(forecast.probability.draw)}
        </Text>
      ) : null}

      <Text style={[styles.mutedText, styles.centerText]}>
        Frequência bruta nas simulações: {percent(forecast.rawProbability.a)} × {percent(forecast.rawProbability.b)}
        {' '}(calibrada para não exagerar na confiança)
      </Text>

      <View style={styles.methodsGrid}>
        {sides.map(({ corner, methods }) => (
          <View key={corner} style={styles.methodsColumn}>
            {(['KO', 'SUBMISSION', 'DECISION'] as const).map((method) => (
              <View key={method} style={styles.methodRow}>
                <Text style={styles.methodLabel}>{sim.methods[method]}</Text>
                <View style={styles.methodTrack}>
                  <View
                    style={{
                      width: `${Math.round(methods[method] * 100)}%`,
                      height: '100%',
                      backgroundColor: cornerColor(theme, corner),
                    }}
                  />
                </View>
                <Text style={styles.methodValue}>{percent(methods[method])}</Text>
              </View>
            ))}
          </View>
        ))}
      </View>

      <Text style={styles.subheading}>Quando a luta acaba</Text>
      {forecast.finishByRound.map(({ round, a, b }) => (
        <View key={round} style={styles.roundRow}>
          <Text style={styles.roundLabel}>
            {sim.round} {round}
          </Text>
          <View style={styles.roundTrack}>
            <View style={{ width: `${a * 100}%`, backgroundColor: cornerColor(theme, 'A') }} />
            <View style={{ width: `${b * 100}%`, backgroundColor: cornerColor(theme, 'B') }} />
          </View>
          <Text style={styles.methodValue}>{percent(a + b)}</Text>
        </View>
      ))}
      <View style={styles.roundRow}>
        <Text style={styles.roundLabel}>{sim.methods.DECISION}</Text>
        <View style={styles.roundTrack}>
          <View style={{ width: `${forecast.goesToDecision * 100}%`, backgroundColor: theme.palette.textMuted }} />
        </View>
        <Text style={styles.methodValue}>{percent(forecast.goesToDecision)}</Text>
      </View>
      <Text style={styles.mutedText}>
        Duração média: {forecast.averageRounds.toFixed(1).replace('.', ',')} {sim.round.toLowerCase()}s
      </Text>

      <View style={styles.oddsTable}>
        {sides.map(({ corner, fair, card }) => {
          const hasValue = fair !== null && card > fair
          return (
            <View key={corner} style={styles.oddsColumn}>
              <Text style={styles.oddsCaption}>{sim.fairOdd}</Text>
              <Text style={[styles.oddsValue, { color: cornerColor(theme, corner) }]}>{fair?.toFixed(2) ?? '—'}</Text>
              <Text style={styles.oddsCaption}>{sim.cardOdd}</Text>
              <Text style={styles.oddsValue}>{card.toFixed(2)}</Text>
              {hasValue ? (
                <View style={styles.valueTag}>
                  <Icon name="target" size={12} color={theme.palette.success} />
                  <Text style={styles.valueTagText}>Aposta de valor</Text>
                </View>
              ) : null}
            </View>
          )
        })}
      </View>
      <Text style={styles.footnote}>
        Odd justa = 1 ÷ chance simulada. Quando o card paga mais do que isso, a aposta tem valor esperado positivo.
      </Text>
    </View>
  )
}

function BacktestBadge({ backtest, theme, styles }: { backtest: BacktestDTO; theme: AppTheme; styles: Styles }) {
  const better = backtest.model.brier < 0.25
  return (
    <View style={styles.badge}>
      <Icon name="shield" size={14} color={better ? theme.palette.success : theme.palette.textMuted} />
      <Text style={styles.badgeText}>
        {backtest.isFictional
          ? `Testado em ${backtest.sample} rinhas encerradas (circuito fictício): acertou ${percent(backtest.model.accuracy)}.`
          : `Testado em ${backtest.sample} lutas reais: acertou ${percent(backtest.model.accuracy)} dos vencedores (cartel: ${percent(backtest.odds.accuracy)}).`}
      </Text>
    </View>
  )
}

function YouVersusMachine(props: {
  data: SimulationDTO
  names: Record<SimulationCorner, string>
  prediction: PredictionDTO
  theme: AppTheme
  styles: Styles
}) {
  const { data, prediction, theme, styles } = props
  const { a, b } = data.forecast.probability
  const pickedA = prediction.pick.winnerId === data.competitors.a.id
  const machine = (pickedA ? a : b) / Math.max(a + b, 1e-9)
  const agree = machine >= 0.5
  return (
    <View style={styles.versus}>
      <View style={styles.versusSide}>
        <Text style={styles.versusCaption}>Você</Text>
        <Text style={[styles.versusValue, { color: cornerColor(theme, pickedA ? 'A' : 'B') }]}>{prediction.pick.confidence}%</Text>
      </View>
      <Text style={styles.versusText}>
        em {prediction.pick.winnerName}.{' '}
        {agree ? 'A máquina concorda' : 'A máquina discorda'}: dá {percent(machine)} para ele.
      </Text>
      <View style={[styles.versusSide, styles.hudSideRight]}>
        <Text style={styles.versusCaption}>Máquina</Text>
        <Text style={styles.versusValue}>{percent(machine)}</Text>
      </View>
    </View>
  )
}

function Factors(props: {
  data: SimulationDTO
  names: Record<SimulationCorner, string>
  sim: SimulationDictionary
  theme: AppTheme
  styles: Styles
}) {
  const { data, names, sim, theme, styles } = props
  if (data.factors.length === 0) return null
  return (
    <View style={styles.panel}>
      <View style={styles.panelHeader}>
        <Icon name="zap" size={16} color={theme.palette.accent} />
        <Text style={styles.panelTitle}>Por que a máquina pensa assim</Text>
      </View>
      {data.factors.map((factor) => (
        <View key={factor.attribute} style={styles.factorRow}>
          <View style={[styles.narrationDot, { backgroundColor: cornerColor(theme, factor.favors) }]} />
          <View style={styles.factorBody}>
            <Text style={styles.factorTitle}>
              {sim.attributes[factor.attribute]}: vantagem de {names[factor.favors]} ({factor.a} × {factor.b})
            </Text>
            {factor.detail ? <Text style={styles.mutedText}>{factor.detail}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  )
}

function Attributes(props: { data: SimulationDTO; sim: SimulationDictionary; theme: AppTheme; styles: Styles }) {
  const { data, sim, theme, styles } = props
  const { a, b } = data.competitors
  return (
    <View style={styles.panel}>
      <View style={styles.panelHeader}>
        <Icon name="gauge" size={16} color={theme.palette.accent} />
        <Text style={styles.panelTitle}>Atributos</Text>
      </View>
      {ATTRIBUTE_KEYS.map((key) => (
        <View key={key} style={styles.attributeRow}>
          <Text style={[styles.attributeValue, { color: cornerColor(theme, 'A') }]}>{a.attributes[key]}</Text>
          <View style={[styles.attributeTrack, styles.attributeTrackLeft]}>
            <View style={{ width: `${a.attributes[key]}%`, backgroundColor: cornerColor(theme, 'A') }} />
          </View>
          <Text style={styles.attributeLabel}>{sim.attributes[key]}</Text>
          <View style={styles.attributeTrack}>
            <View style={{ width: `${b.attributes[key]}%`, backgroundColor: cornerColor(theme, 'B') }} />
          </View>
          <Text style={[styles.attributeValue, { color: cornerColor(theme, 'B') }]}>{b.attributes[key]}</Text>
        </View>
      ))}
    </View>
  )
}

/* ------------------------------------------------------------------ estilos */

function createStyles(theme: AppTheme) {
  const { palette, typography, radii, spacing } = theme
  const body = typography.bodyFontFamily

  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.background },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing(2),
      paddingVertical: spacing(1.25),
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      backgroundColor: palette.surface,
    },
    topTitle: { flexShrink: 1 },
    eyebrow: { color: palette.accent, fontFamily: body, fontSize: 11 },
    title: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 20,
      fontWeight: typography.displayWeight,
      textTransform: typography.displayTransform,
      letterSpacing: typography.displayLetterSpacing,
    },
    iconButton: {
      width: 36,
      height: 36,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
    },
    pressed: { opacity: 0.55 },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing(1.5), padding: spacing(3) },
    errorText: { color: palette.danger, fontFamily: body, fontSize: 14, textAlign: 'center' },
    primaryButton: {
      backgroundColor: palette.primary,
      borderRadius: radii.md,
      paddingHorizontal: spacing(2),
      paddingVertical: spacing(1.25),
    },
    primaryButtonText: { color: palette.primaryContrast, fontFamily: body, fontWeight: '700' },
    mutedText: { color: palette.textMuted, fontFamily: body, fontSize: 12 },
    centerText: { textAlign: 'center', marginTop: 6 },
    textRight: { textAlign: 'right' },
    content: { padding: spacing(2), gap: spacing(1.5) },
    hud: { flexDirection: 'row', gap: spacing(2) },
    hudSide: { flex: 1 },
    hudSideRight: { alignItems: 'flex-end' },
    hudName: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 15,
      fontWeight: typography.displayWeight,
      textTransform: typography.displayTransform,
      alignSelf: 'stretch',
    },
    clockRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
    clockText: { color: palette.textMuted, fontFamily: typography.numericFontFamily, fontSize: 13, fontVariant: ['tabular-nums'] },
    arena: {
      borderRadius: radii.lg,
      overflow: 'hidden',
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
    },
    sprite: { position: 'absolute' },
    impact: { position: 'absolute' },
    shadow: { position: 'absolute', height: 8, borderRadius: 4, backgroundColor: '#000', opacity: 0.35 },
    damage: {
      position: 'absolute',
      color: palette.danger,
      fontFamily: typography.numericFontFamily,
      fontSize: 18,
      fontWeight: '800',
    },
    banner: {
      position: 'absolute',
      top: spacing(1.5),
      alignSelf: 'center',
      backgroundColor: palette.overlay,
      borderRadius: radii.pill,
      paddingHorizontal: spacing(2),
      paddingVertical: spacing(0.75),
    },
    bannerText: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 14,
      fontWeight: typography.displayWeight,
      textTransform: typography.displayTransform,
    },
    result: {
      position: 'absolute',
      top: spacing(1),
      left: spacing(1),
      right: spacing(1),
      alignItems: 'center',
      gap: 2,
      backgroundColor: palette.overlay,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: palette.border,
      paddingVertical: spacing(0.75),
      paddingHorizontal: spacing(1.5),
    },
    resultTitle: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 16,
      fontWeight: typography.displayWeight,
      textTransform: typography.displayTransform,
      textAlign: 'center',
    },
    resultDetail: { color: palette.accent, fontFamily: body, fontSize: 13, fontWeight: '600' },
    controls: { flexDirection: 'row', gap: spacing(1) },
    control: {
      flex: 1,
      alignItems: 'center',
      gap: 3,
      paddingVertical: spacing(1),
      borderRadius: radii.md,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
    },
    controlHighlighted: { backgroundColor: palette.primary, borderColor: palette.primary },
    controlText: { fontFamily: body, fontSize: 11, fontWeight: '600' },
    panel: {
      backgroundColor: palette.surface,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: palette.border,
      padding: spacing(2),
      gap: 6,
    },
    panelHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing(0.75) },
    panelTitle: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 16,
      fontWeight: typography.displayWeight,
      textTransform: typography.displayTransform,
      letterSpacing: typography.displayLetterSpacing,
    },
    narrationRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing(1) },
    narrationDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
    narrationText: { flex: 1, color: palette.textMuted, fontFamily: body, fontSize: 13, lineHeight: 18 },
    narrationLatest: { color: palette.text, fontWeight: '600' },
    probabilityRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing(1), gap: spacing(2) },
    probabilitySide: { flex: 1 },
    probabilityValue: {
      fontFamily: typography.numericFontFamily,
      fontSize: 32,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    probabilityTrack: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2, marginTop: 4 },
    methodsGrid: { flexDirection: 'row', gap: spacing(2), marginTop: spacing(1.5) },
    methodsColumn: { flex: 1, gap: 6 },
    methodRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    methodLabel: { width: 74, color: palette.textMuted, fontFamily: body, fontSize: 11 },
    methodTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: palette.surfaceAlt, overflow: 'hidden' },
    methodValue: {
      width: 32,
      textAlign: 'right',
      color: palette.text,
      fontFamily: typography.numericFontFamily,
      fontSize: 11,
      fontVariant: ['tabular-nums'],
    },
    subheading: {
      color: palette.text,
      fontFamily: body,
      fontSize: 12,
      fontWeight: '700',
      marginTop: spacing(1.5),
    },
    roundRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    roundLabel: { width: 74, color: palette.textMuted, fontFamily: body, fontSize: 11 },
    roundTrack: {
      flex: 1,
      flexDirection: 'row',
      height: 8,
      borderRadius: 4,
      backgroundColor: palette.surfaceAlt,
      overflow: 'hidden',
    },
    oddsTable: {
      flexDirection: 'row',
      gap: spacing(1.5),
      marginTop: spacing(1.5),
      paddingTop: spacing(1.5),
      borderTopWidth: 1,
      borderTopColor: palette.border,
    },
    oddsColumn: { flex: 1, gap: 2 },
    oddsCaption: { color: palette.textMuted, fontFamily: body, fontSize: 11 },
    oddsValue: {
      color: palette.text,
      fontFamily: typography.numericFontFamily,
      fontSize: 20,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
      marginBottom: 4,
    },
    valueTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    valueTagText: { color: palette.success, fontFamily: body, fontSize: 11, fontWeight: '700' },
    footnote: { color: palette.textMuted, fontFamily: body, fontSize: 11, lineHeight: 15, marginTop: spacing(1) },
    badge: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 6,
      marginTop: 4,
      padding: spacing(1),
      borderRadius: radii.md,
      backgroundColor: palette.surfaceAlt,
    },
    badgeText: { flex: 1, color: palette.text, fontFamily: body, fontSize: 12, lineHeight: 17 },
    versus: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing(1),
      marginTop: spacing(1),
      padding: spacing(1.25),
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: palette.border,
    },
    versusSide: { width: 58 },
    versusCaption: { color: palette.textMuted, fontFamily: body, fontSize: 11 },
    versusValue: {
      color: palette.text,
      fontFamily: typography.numericFontFamily,
      fontSize: 20,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    versusText: { flex: 1, color: palette.text, fontFamily: body, fontSize: 12, lineHeight: 17, textAlign: 'center' },
    factorRow: { flexDirection: 'row', gap: spacing(1), marginTop: 6 },
    factorBody: { flex: 1, gap: 2 },
    factorTitle: { color: palette.text, fontFamily: body, fontSize: 13, fontWeight: '600' },
    attributeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
    attributeValue: {
      width: 24,
      fontFamily: typography.numericFontFamily,
      fontSize: 12,
      fontWeight: '700',
      textAlign: 'center',
      fontVariant: ['tabular-nums'],
    },
    attributeTrack: {
      flex: 1,
      height: 6,
      borderRadius: 3,
      backgroundColor: palette.surfaceAlt,
      overflow: 'hidden',
      flexDirection: 'row',
    },
    attributeTrackLeft: { flexDirection: 'row-reverse' },
    attributeLabel: { width: 84, textAlign: 'center', color: palette.textMuted, fontFamily: body, fontSize: 11 },
  })
}
