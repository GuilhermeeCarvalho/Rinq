import React, { useMemo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { CompetitorDTO, FightDTO, PredictionDTO } from '../api/client'
import { useSeasonTheme } from '../theme'
import type { AppTheme } from '../theme/types'
import { Icon } from './Icon'

export interface FightCardProps {
  fight: FightDTO
  onViewFighter?: (fighter: CompetitorDTO) => void
  onPickWinner: (fight: FightDTO, competitor: CompetitorDTO, odd: number) => void
  onSimulate?: (fight: FightDTO) => void
  /** Palpite do usuário nesta luta, se houver. */
  prediction?: PredictionDTO | null
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}

/** A ESPN devolve '—' quando não conhece o dado; no card isso vira ausência. */
function known(value: string | undefined): value is string {
  return Boolean(value && value.trim() !== '—' && value.trim() !== '')
}

/** Cor de cada canto: a mesma no card, na barra de chance e no simulador. */
export function cornerColor(theme: AppTheme, corner: 'A' | 'B'): string {
  return corner === 'A' ? theme.palette.primary : theme.palette.info
}

export function FightCard({ fight, onPickWinner, onViewFighter, onSimulate, prediction = null }: FightCardProps) {
  const { theme, dictionary } = useSeasonTheme()
  const styles = useMemo(() => createStyles(theme), [theme])

  const bettingClosed = fight.isFinished || fight.bettingOpen === false
  const canPredict = !prediction && !bettingClosed && Date.parse(fight.scheduledAt) > Date.now()
  // Probabilidade implícita das odds, sem a margem da casa.
  const inverseA = 1 / fight.odds.a
  const inverseB = 1 / fight.odds.b
  const chanceA = Math.round((inverseA / (inverseA + inverseB)) * 100)

  const renderCorner = (competitor: CompetitorDTO, corner: 'A' | 'B') => {
    const align = corner === 'A' ? 'left' : 'right'
    const isWinner = fight.winnerId === competitor.id
    const details = [
      competitor.recordAvailable === false ? null : competitor.record.summary,
      known(competitor.spec.style) ? competitor.spec.style : null,
    ].filter(Boolean)

    return (
      <Pressable
        style={[styles.corner, align === 'right' && styles.cornerRight]}
        disabled={!onViewFighter}
        accessibilityRole={onViewFighter ? 'button' : undefined}
        accessibilityLabel={onViewFighter ? `Ver dados de ${competitor.name}` : undefined}
        onPress={onViewFighter ? () => onViewFighter(competitor) : undefined}
      >
        <View style={[styles.cornerTagRow, align === 'right' && styles.rowReverse]}>
          <View style={[styles.cornerDot, { backgroundColor: cornerColor(theme, corner) }]} />
          <Text style={styles.cornerTag}>{corner === 'A' ? 'Canto 1' : 'Canto 2'}</Text>
        </View>

        <Text
          style={[styles.name, isWinner && styles.nameWinner, align === 'right' && styles.textRight]}
          numberOfLines={3}
        >
          {competitor.name}
        </Text>

        <Text style={[styles.record, align === 'right' && styles.textRight]} numberOfLines={1}>
          {details.length > 0 ? details.join(' · ') : 'Cartel indisponível'}
        </Text>

        {known(competitor.team) ? (
          <Text style={[styles.team, align === 'right' && styles.textRight]} numberOfLines={1}>
            {competitor.team}
          </Text>
        ) : null}
      </Pressable>
    )
  }

  const renderOdd = (competitor: CompetitorDTO, odd: number) => {
    const isWinner = fight.winnerId === competitor.id
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${dictionary.betAction} em ${competitor.name}, odd ${odd.toFixed(2)}`}
        disabled={bettingClosed}
        onPress={() => onPickWinner(fight, competitor, odd)}
        style={({ pressed }) => [
          styles.oddTile,
          pressed && styles.oddTilePressed,
          bettingClosed && styles.oddTileDisabled,
          isWinner && styles.oddTileWinner,
        ]}
      >
        <Text
          style={[
            styles.oddValue,
            isWinner && { color: theme.palette.success },
            fight.isFinished && !isWinner && { color: theme.palette.textMuted },
          ]}
        >
          {fight.bettingOpen === false && !fight.isFinished ? '—' : odd.toFixed(2)}
        </Text>
        <Text style={styles.oddLabel}>
          {fight.isFinished ? (isWinner ? dictionary.winner : '—') : bettingClosed ? 'Fechadas' : dictionary.betAction}
        </Text>
      </Pressable>
    )
  }

  const winnerName =
    fight.winnerId === fight.competitorA.id ? fight.competitorA.name : fight.competitorB.name

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {known(fight.competitorA.spec.weight) ? (
          <View style={styles.weightChip}>
            <Text style={styles.weight}>{fight.competitorA.spec.weight}</Text>
          </View>
        ) : <View />}
        <Text style={[styles.date, fight.isFinished && styles.dateFinished]}>
          {fight.isFinished ? dictionary.finished : formatDate(fight.scheduledAt)}
        </Text>
      </View>

      <View style={styles.body}>
        {renderCorner(fight.competitorA, 'A')}
        <View style={styles.versusBadge}>
          <Text style={styles.versusText}>{dictionary.versus}</Text>
        </View>
        {renderCorner(fight.competitorB, 'B')}
      </View>

      {!fight.isFinished ? (
        <View style={styles.chance}>
          <View style={styles.chanceLabels}>
            <Text style={[styles.chanceValue, { color: cornerColor(theme, 'A') }]}>{chanceA}%</Text>
            <Text style={styles.chanceCaption}>chance pelas odds</Text>
            <Text style={[styles.chanceValue, { color: cornerColor(theme, 'B') }]}>{100 - chanceA}%</Text>
          </View>
          <View style={styles.chanceTrack}>
            <View style={{ flex: chanceA, backgroundColor: cornerColor(theme, 'A') }} />
            <View style={{ flex: 100 - chanceA, backgroundColor: cornerColor(theme, 'B') }} />
          </View>
        </View>
      ) : null}

      <View style={styles.oddRow}>
        {renderOdd(fight.competitorA, fight.odds.a)}
        {renderOdd(fight.competitorB, fight.odds.b)}
      </View>

      {fight.isFinished ? (
        <View style={styles.resultRow}>
          <Text style={[styles.resultText, fight.isDraw && styles.resultTextDraw]}>
            {fight.isDraw
              ? `${dictionary.draw} — todas as apostas foram estornadas`
              : fight.winnerId ? `${dictionary.winner}: ${winnerName}` : 'Sem vencedor confirmado'}
          </Text>
        </View>
      ) : null}

      {prediction ? (
        <View style={styles.predictionRow}>
          <Icon name="target" size={13} color={theme.palette.accent} />
          <Text style={styles.predictionText} numberOfLines={1}>
            Seu palpite: {prediction.pick.winnerName} · {prediction.pick.confidence}%
          </Text>
        </View>
      ) : null}

      {onSimulate ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${dictionary.simulation.action}: ${fight.competitorA.name} contra ${fight.competitorB.name}`}
          onPress={() => onSimulate(fight)}
          style={({ pressed }) => [styles.simulateButton, pressed && styles.simulateButtonPressed]}
        >
          <Icon name={canPredict ? 'target' : 'play'} size={15} color={theme.palette.accent} />
          <Text style={styles.simulateText}>{canPredict ? 'Palpitar e simular' : dictionary.simulation.action}</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

function createStyles(theme: AppTheme) {
  const { palette, typography, radii, spacing } = theme

  return StyleSheet.create({
    card: {
      backgroundColor: palette.surface,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: palette.border,
      padding: spacing(2),
      marginBottom: spacing(2),
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing(1.75),
    },
    weightChip: {
      backgroundColor: palette.surfaceAlt,
      borderRadius: radii.sm,
      paddingHorizontal: spacing(1),
      paddingVertical: 3,
    },
    weight: {
      color: palette.accent,
      fontFamily: typography.fontFamily,
      fontSize: 12,
      fontWeight: typography.displayWeight,
      letterSpacing: typography.displayLetterSpacing,
      textTransform: typography.displayTransform,
    },
    date: {
      color: palette.textMuted,
      fontFamily: typography.bodyFontFamily,
      fontSize: 12,
      fontVariant: ['tabular-nums'],
    },
    dateFinished: { color: palette.danger },
    body: {
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    corner: { flex: 1 },
    cornerRight: { alignItems: 'flex-end' },
    rowReverse: { flexDirection: 'row-reverse' },
    textRight: { textAlign: 'right' },
    cornerTagRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
    cornerDot: { width: 8, height: 8, borderRadius: 4 },
    cornerTag: {
      color: palette.textMuted,
      fontFamily: typography.bodyFontFamily,
      fontSize: 11,
    },
    name: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 19,
      fontWeight: typography.displayWeight,
      letterSpacing: typography.displayLetterSpacing,
      textTransform: typography.displayTransform,
      lineHeight: 23,
    },
    nameWinner: { color: palette.success },
    record: {
      color: palette.textMuted,
      fontFamily: typography.bodyFontFamily,
      fontSize: 12,
      marginTop: 4,
      fontVariant: ['tabular-nums'],
    },
    team: {
      color: palette.textMuted,
      fontFamily: typography.bodyFontFamily,
      fontSize: 11,
      marginTop: 2,
      opacity: 0.8,
    },
    versusBadge: {
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.background,
      alignItems: 'center',
      justifyContent: 'center',
      marginHorizontal: spacing(1),
      marginTop: spacing(2.5),
    },
    versusText: {
      color: palette.textMuted,
      fontFamily: typography.fontFamily,
      fontSize: 13,
      fontWeight: typography.displayWeight,
      textTransform: typography.displayTransform,
    },
    chance: { marginTop: spacing(2) },
    chanceLabels: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
      marginBottom: 6,
    },
    chanceValue: {
      fontFamily: typography.numericFontFamily,
      fontSize: 14,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
    chanceCaption: {
      color: palette.textMuted,
      fontFamily: typography.bodyFontFamily,
      fontSize: 11,
    },
    chanceTrack: {
      flexDirection: 'row',
      height: 4,
      borderRadius: 2,
      overflow: 'hidden',
      gap: 2,
    },
    oddRow: { flexDirection: 'row', gap: spacing(1.25), marginTop: spacing(1.75) },
    oddTile: {
      flex: 1,
      flexDirection: 'row',
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: radii.md,
      paddingVertical: 10,
      paddingHorizontal: spacing(1.5),
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    oddTilePressed: {
      borderColor: palette.primary,
      backgroundColor: palette.background,
    },
    oddTileDisabled: { opacity: 0.55 },
    oddTileWinner: { borderColor: palette.success },
    oddValue: {
      color: palette.text,
      fontFamily: typography.numericFontFamily,
      fontSize: 20,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
    oddLabel: {
      color: palette.textMuted,
      fontFamily: typography.bodyFontFamily,
      fontSize: 12,
    },
    resultRow: {
      marginTop: spacing(1.5),
      backgroundColor: palette.surfaceAlt,
      borderRadius: radii.md,
      paddingVertical: spacing(1),
      paddingHorizontal: spacing(1.5),
    },
    resultText: {
      color: palette.success,
      fontFamily: typography.bodyFontFamily,
      fontSize: 13,
      fontWeight: '600',
      textAlign: 'center',
    },
    resultTextDraw: { color: palette.info },
    predictionRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing(1.25) },
    predictionText: { flex: 1, color: palette.accent, fontFamily: typography.bodyFontFamily, fontSize: 12, fontWeight: '600' },
    simulateButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing(0.75),
      marginTop: spacing(1.25),
      paddingVertical: spacing(1.25),
      borderRadius: radii.md,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: palette.border,
    },
    simulateButtonPressed: { backgroundColor: palette.surfaceAlt },
    simulateText: {
      color: palette.accent,
      fontFamily: typography.bodyFontFamily,
      fontSize: 13,
      fontWeight: '700',
    },
  })
}
