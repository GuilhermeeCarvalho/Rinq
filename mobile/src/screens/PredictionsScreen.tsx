import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api, ApiError } from '../api/client'
import type { BacktestDTO, LeaderboardEntryDTO, PredictionDTO, PredictionSummaryDTO } from '../api/client'
import { Icon } from '../components/Icon'
import type { IconName } from '../components/Icon'
import { useBacktest } from '../hooks/useBacktest'
import { useSeasonTheme } from '../theme'
import type { AppTheme, SimulationDictionary } from '../theme/types'

function percent(value: number | null): string {
  return value === null ? '—' : `${Math.round(value * 100)}%`
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}

/**
 * Retorno de cada palpite: foca no que a pessoa fez bem (competência) e,
 * no erro, aponta o que olhar na próxima em vez de só punir.
 */
function feedback(prediction: PredictionDTO, sim: SimulationDictionary): { icon: IconName; text: string; tone: 'good' | 'neutral' | 'bad' } {
  const { result, pick } = prediction
  if (prediction.status === 'VOID') return { icon: 'close', text: 'Luta sem resultado esportivo: palpite anulado.', tone: 'neutral' }
  if (!result) {
    return {
      icon: 'timer',
      text: `Aguardando a luta · você ${pick.confidence}% × máquina ${percent(prediction.modelProbability)} em ${pick.winnerName}`,
      tone: 'neutral',
    }
  }
  const extras = [result.methodHit ? 'o método' : null, result.roundHit ? `o ${sim.round.toLowerCase()}` : null].filter(Boolean)
  if (result.winnerHit) {
    const detail = extras.length > 0 ? ` e ${extras.join(' e ')}` : ''
    return result.versusMachine === 'YOU'
      ? { icon: 'trophy', text: `Você venceu a máquina! Acertou ${pick.winnerName}${detail}. +${result.points} pts`, tone: 'good' }
      : { icon: 'target', text: `Acertou ${pick.winnerName}${detail}. A máquina estava mais confiante e chegou mais perto. +${result.points} pts`, tone: 'good' }
  }
  const winner = result.winnerName ?? sim.methods.DRAW
  return result.versusMachine === 'YOU'
    ? { icon: 'shield', text: `Deu ${winner}, mas sua cautela perdeu menos precisão que a máquina.`, tone: 'neutral' }
    : { icon: 'activity', text: `Deu ${winner}${result.method ? ` por ${sim.methods[result.method].toLowerCase()}` : ''}. Abra a simulação e veja o que pesou.`, tone: 'bad' }
}

export function PredictionsScreen() {
  const { theme, dictionary } = useSeasonTheme()
  const sim = dictionary.simulation
  const styles = useMemo(() => createStyles(theme), [theme])
  const insets = useSafeAreaInsets()
  const backtest = useBacktest(theme.key)

  const [summary, setSummary] = useState<PredictionSummaryDTO | null>(null)
  const [predictions, setPredictions] = useState<PredictionDTO[]>([])
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntryDTO[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const [mine, board] = await Promise.all([api.getMyPredictions(theme.key), api.getLeaderboard(theme.key)])
      setSummary(mine.summary)
      setPredictions(mine.predictions)
      setLeaderboard(board.entries)
      setError(null)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Falha ao carregar os palpites.')
    }
  }, [theme.key])

  useEffect(() => {
    setIsLoading(true)
    void load().finally(() => setIsLoading(false))
  }, [load])

  async function refresh() {
    setIsRefreshing(true)
    await load()
    setIsRefreshing(false)
  }

  if (isLoading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={theme.palette.primary} size="large" />
      </View>
    )
  }

  return (
    <ScrollView
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + theme.spacing(4) }]}
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void refresh()} tintColor={theme.palette.primary} />}
    >
      <View>
        <Text style={styles.eyebrow}>Você vs máquina</Text>
        <Text style={styles.title}>Seus palpites</Text>
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {summary ? <SummaryCard summary={summary} styles={styles} theme={theme} /> : null}

      <Section title="Palpites" icon="target" styles={styles} theme={theme}>
        {predictions.length === 0 ? (
          <Text style={styles.muted}>
            Nenhum palpite ainda. Em Confrontos, toque em "Palpitar e simular" numa luta: você palpita antes de ver a máquina e,
            quando a luta real acontecer, descobre quem chegou mais perto.
          </Text>
        ) : (
          predictions.map((prediction) => {
            const message = feedback(prediction, sim)
            const toneColor = message.tone === 'good' ? theme.palette.success : message.tone === 'bad' ? theme.palette.danger : theme.palette.textMuted
            return (
              <View key={prediction.id} style={styles.prediction}>
                <View style={styles.predictionHeader}>
                  <Text style={styles.predictionTitle} numberOfLines={1}>
                    {prediction.competitorA.name} × {prediction.competitorB.name}
                  </Text>
                  <Text style={styles.muted}>{formatDate(prediction.scheduledAt)}</Text>
                </View>
                <Text style={styles.muted}>
                  Seu palpite: {prediction.pick.winnerName}
                  {prediction.pick.method ? ` por ${sim.methods[prediction.pick.method].toLowerCase()}` : ''}
                  {prediction.pick.round ? ` no ${sim.round.toLowerCase()} ${prediction.pick.round}` : ''} · {prediction.pick.confidence}%
                </Text>
                <View style={styles.feedback}>
                  <Icon name={message.icon} size={14} color={toneColor} />
                  <Text style={[styles.feedbackText, { color: message.tone === 'neutral' ? theme.palette.text : toneColor }]}>
                    {message.text}
                  </Text>
                </View>
              </View>
            )
          })
        )}
      </Section>

      <Section title="Ranking de precisão" icon="trophy" styles={styles} theme={theme}>
        <Text style={styles.muted}>
          Quem analisa melhor, não quem arrisca mais. Precisão 50 = chutar sempre 50%; 100 = perfeito.
        </Text>
        {leaderboard.length === 0 ? (
          <Text style={styles.muted}>O ranking aparece quando os primeiros palpites forem pontuados.</Text>
        ) : (
          leaderboard.map((entry) => (
            <View key={entry.userId} style={[styles.rankRow, entry.isMe && styles.rankRowMe]}>
              <Text style={styles.rankNumber}>{entry.rank}º</Text>
              <View style={styles.rankBody}>
                <Text style={styles.rankName} numberOfLines={1}>
                  {entry.name}
                  {entry.isMe ? ' (você)' : ''}
                </Text>
                <Text style={styles.muted}>
                  {entry.hits}/{entry.predictions} acertos · venceu a máquina {entry.beatMachine}x · {entry.points} pts
                </Text>
              </View>
              <Text style={styles.rankScore}>{entry.precision}</Text>
            </View>
          ))
        )}
      </Section>

      {backtest ? <BacktestCard backtest={backtest} styles={styles} theme={theme} /> : null}
    </ScrollView>
  )
}

/* ------------------------------------------------------------------ peças */

type Styles = ReturnType<typeof createStyles>

function Section(props: { title: string; icon: IconName; styles: Styles; theme: AppTheme; children: React.ReactNode }) {
  const { title, icon, styles, theme, children } = props
  return (
    <View style={styles.panel}>
      <View style={styles.panelHeader}>
        <Icon name={icon} size={16} color={theme.palette.accent} />
        <Text style={styles.panelTitle}>{title}</Text>
      </View>
      {children}
    </View>
  )
}

function SummaryCard({ summary, styles, theme }: { summary: PredictionSummaryDTO; styles: Styles; theme: AppTheme }) {
  const stats: { label: string; value: string; hint: string }[] = [
    {
      label: 'Precisão',
      value: summary.precision === null ? '—' : String(summary.precision),
      hint: summary.machinePrecision === null ? 'sem lutas pontuadas' : `máquina: ${summary.machinePrecision}`,
    },
    { label: 'Acertos', value: `${summary.hits}/${summary.scored}`, hint: percent(summary.accuracy) },
    { label: 'Sequência', value: String(summary.streak), hint: `melhor: ${summary.bestStreak}` },
    { label: 'Pontos', value: String(summary.points), hint: `${summary.pending} aguardando` },
  ]
  return (
    <View style={styles.panel}>
      <View style={styles.statsGrid}>
        {stats.map((stat) => (
          <View key={stat.label} style={styles.stat}>
            <Text style={styles.statValue}>{stat.value}</Text>
            <Text style={styles.statLabel}>{stat.label}</Text>
            <Text style={styles.muted}>{stat.hint}</Text>
          </View>
        ))}
      </View>
      {summary.scored > 0 ? (
        <View style={styles.feedback}>
          <Icon name="trophy" size={14} color={summary.beatMachine > 0 ? theme.palette.success : theme.palette.textMuted} />
          <Text style={styles.feedbackText}>
            Você chegou mais perto que a máquina em {summary.beatMachine} de {summary.scored}{' '}
            {summary.scored === 1 ? 'luta' : 'lutas'}.
          </Text>
        </View>
      ) : null}
    </View>
  )
}

function Bar({ label, value, color, styles }: { label: string; value: number; color: string; styles: Styles }) {
  return (
    <View style={styles.barRow}>
      <Text style={styles.barLabel}>{label}</Text>
      <View style={styles.barTrack}>
        <View style={{ width: `${Math.round(value * 100)}%`, backgroundColor: color }} />
      </View>
      <Text style={styles.barValue}>{percent(value)}</Text>
    </View>
  )
}

function BacktestCard({ backtest, styles, theme }: { backtest: BacktestDTO; styles: Styles; theme: AppTheme }) {
  const { palette } = theme
  if (backtest.sample === 0) {
    return (
      <Section title="O simulador é confiável?" icon="shield" styles={styles} theme={theme}>
        <Text style={styles.muted}>Ainda não há lutas encerradas nesta temporada para testar o simulador.</Text>
      </Section>
    )
  }
  return (
    <Section title="O simulador é confiável?" icon="shield" styles={styles} theme={theme}>
      <Text style={styles.muted}>
        Rodamos o simulador em {backtest.sample} {backtest.isFictional ? 'rinhas encerradas do circuito' : 'lutas reais dos últimos ' + backtest.windowDays + ' dias'}
        {' '}e comparamos com o que aconteceu.
      </Text>

      <Text style={styles.subheading}>Acertou o vencedor</Text>
      <Bar label="Simulador" value={backtest.model.accuracy} color={palette.primary} styles={styles} />
      <Bar label="Só o cartel" value={backtest.odds.accuracy} color={palette.info} styles={styles} />
      <Bar label="Cara ou coroa" value={0.5} color={palette.textMuted} styles={styles} />

      <Text style={styles.subheading}>Quando diz X%, acontece X%?</Text>
      {backtest.calibration.filter((bucket) => bucket.count > 0).map((bucket) => (
        <View key={bucket.label} style={styles.calibrationRow}>
          <Text style={styles.barLabel}>{bucket.label}</Text>
          <Text style={styles.calibrationText}>
            previu {percent(bucket.predicted)} · aconteceu {percent(bucket.actual)} ({bucket.count} lutas)
          </Text>
        </View>
      ))}

      {backtest.finishRate ? (
        <Text style={styles.muted}>
          Lutas que acabam antes do gongo: o simulador previu {percent(backtest.finishRate.predicted)}, foram {percent(backtest.finishRate.actual)}.
        </Text>
      ) : null}

      <Text style={styles.muted}>
        Erro de probabilidade (Brier, menor é melhor): simulador {backtest.model.brier.toFixed(3)} · cartel {backtest.odds.brier.toFixed(3)} · chute 0.250
      </Text>

      <Text style={styles.subheading}>Últimas lutas testadas</Text>
      {backtest.recent.slice(0, 5).map((fight) => (
        <View key={fight.fightId} style={styles.recentRow}>
          <Icon name={fight.hit ? 'target' : 'close'} size={14} color={fight.hit ? palette.success : palette.danger} />
          <Text style={styles.recentText} numberOfLines={2}>
            {fight.competitorA} × {fight.competitorB}: máquina {percent(fight.modelProbability)} em {fight.modelPick}, venceu {fight.winner}
          </Text>
        </View>
      ))}

      <Text style={styles.subheading}>Limitações</Text>
      {backtest.caveats.map((caveat) => (
        <Text key={caveat} style={styles.muted}>
          • {caveat}
        </Text>
      ))}
    </Section>
  )
}

/* ------------------------------------------------------------------ estilos */

function createStyles(theme: AppTheme) {
  const { palette, typography, radii, spacing } = theme
  const body = typography.bodyFontFamily

  return StyleSheet.create({
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    content: { padding: spacing(2), gap: spacing(2) },
    eyebrow: { color: palette.accent, fontFamily: body, fontSize: 13 },
    title: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 28,
      fontWeight: typography.displayWeight,
      textTransform: typography.displayTransform,
      letterSpacing: typography.displayLetterSpacing,
    },
    error: { color: palette.danger, fontFamily: body, fontSize: 13 },
    muted: { color: palette.textMuted, fontFamily: body, fontSize: 12, lineHeight: 17 },
    panel: {
      backgroundColor: palette.surface,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: palette.border,
      padding: spacing(2),
      gap: spacing(1),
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
    subheading: { color: palette.text, fontFamily: body, fontSize: 12, fontWeight: '700', marginTop: spacing(1) },
    statsGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing(1.5) },
    stat: { width: '50%' },
    statValue: {
      color: palette.text,
      fontFamily: typography.numericFontFamily,
      fontSize: 26,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    statLabel: { color: palette.accent, fontFamily: body, fontSize: 12, fontWeight: '700' },
    feedback: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
    feedbackText: { flex: 1, color: palette.text, fontFamily: body, fontSize: 12, lineHeight: 17 },
    prediction: {
      gap: 4,
      paddingTop: spacing(1),
      borderTopWidth: 1,
      borderTopColor: palette.border,
    },
    predictionHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing(1) },
    predictionTitle: { flex: 1, color: palette.text, fontFamily: body, fontSize: 14, fontWeight: '700' },
    rankRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing(1.25),
      padding: spacing(1),
      borderRadius: radii.md,
    },
    rankRowMe: { backgroundColor: palette.surfaceAlt },
    rankNumber: { width: 30, color: palette.textMuted, fontFamily: typography.numericFontFamily, fontSize: 15, fontWeight: '700' },
    rankBody: { flex: 1 },
    rankName: { color: palette.text, fontFamily: body, fontSize: 14, fontWeight: '600' },
    rankScore: {
      color: palette.primary,
      fontFamily: typography.numericFontFamily,
      fontSize: 22,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    barRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(1) },
    barLabel: { width: 86, color: palette.textMuted, fontFamily: body, fontSize: 12 },
    barTrack: {
      flex: 1,
      flexDirection: 'row',
      height: 8,
      borderRadius: 4,
      backgroundColor: palette.surfaceAlt,
      overflow: 'hidden',
    },
    barValue: {
      width: 40,
      textAlign: 'right',
      color: palette.text,
      fontFamily: typography.numericFontFamily,
      fontSize: 12,
      fontVariant: ['tabular-nums'],
    },
    calibrationRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(1) },
    calibrationText: { flex: 1, color: palette.text, fontFamily: body, fontSize: 12 },
    recentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
    recentText: { flex: 1, color: palette.textMuted, fontFamily: body, fontSize: 12, lineHeight: 17 },
  })
}
