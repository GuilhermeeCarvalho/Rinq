import React, { useMemo, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { api, ApiError } from '../../api/client'
import type { FightDTO, PredictionDTO, PredictionMethod } from '../../api/client'
import { useSeasonTheme } from '../../theme'
import type { AppTheme } from '../../theme/types'
import { cornerColor } from '../FightCard'
import { Icon } from '../Icon'

export interface PredictionFormProps {
  fight: FightDTO
  onPredicted: (prediction: PredictionDTO) => void
  onSkip: () => void
}

const CONFIDENCES = [55, 65, 75, 85, 95]
const METHODS: PredictionMethod[] = ['KO', 'SUBMISSION', 'DECISION']
const ROUNDS = [1, 2, 3]

/**
 * Palpite antes da simulação: o usuário se compromete sem ver os números da
 * máquina (evita ancoragem) e depois compara quem chegou mais perto.
 */
export function PredictionForm({ fight, onPredicted, onSkip }: PredictionFormProps) {
  const { theme, dictionary } = useSeasonTheme()
  const sim = dictionary.simulation
  const styles = useMemo(() => createStyles(theme), [theme])
  // Galos: o resultado oficial só traz o vencedor, então não perguntamos método/round.
  const asksMethod = theme.key === 'HUMAN_MMA'

  const [winnerId, setWinnerId] = useState<string | null>(null)
  const [method, setMethod] = useState<PredictionMethod | null>(null)
  const [round, setRound] = useState<number | null>(null)
  const [confidence, setConfidence] = useState(65)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    if (!winnerId) return
    setIsSubmitting(true)
    setError(null)
    try {
      const prediction = await api.createPrediction({
        fightId: fight.id,
        winnerId,
        method,
        round: method === 'KO' || method === 'SUBMISSION' ? round : null,
        confidence,
      })
      onPredicted(prediction)
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Não foi possível registrar o palpite.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const corners = [
    { corner: 'A' as const, competitor: fight.competitorA },
    { corner: 'B' as const, competitor: fight.competitorB },
  ]

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <Icon name="target" size={18} color={theme.palette.accent} />
        <Text style={styles.title}>Seu palpite primeiro</Text>
      </View>
      <Text style={styles.hint}>
        Palpite antes de ver a máquina. Quando a luta real acontecer, comparamos quem chegou mais perto.
      </Text>

      <Text style={styles.label}>Quem vence?</Text>
      <View style={styles.row}>
        {corners.map(({ corner, competitor }) => {
          const isActive = winnerId === competitor.id
          const color = cornerColor(theme, corner)
          return (
            <Pressable
              key={corner}
              accessibilityRole="radio"
              accessibilityState={{ selected: isActive }}
              onPress={() => setWinnerId(competitor.id)}
              style={[styles.winner, isActive && { borderColor: color, backgroundColor: theme.palette.surfaceAlt }]}
            >
              <View style={[styles.dot, { backgroundColor: color }]} />
              <Text style={[styles.winnerText, isActive && styles.textActive]} numberOfLines={2}>
                {competitor.name}
              </Text>
            </Pressable>
          )
        })}
      </View>

      {asksMethod ? (
        <>
          <Text style={styles.label}>Como? (opcional, +5 pontos)</Text>
          <View style={styles.row}>
            {METHODS.map((option) => (
              <Chip
                key={option}
                label={sim.methods[option]}
                isActive={method === option}
                onPress={() => setMethod(method === option ? null : option)}
                styles={styles}
              />
            ))}
          </View>
          {method === 'KO' || method === 'SUBMISSION' ? (
            <>
              <Text style={styles.label}>Em qual {sim.round.toLowerCase()}? (+5 pontos)</Text>
              <View style={styles.row}>
                {ROUNDS.map((option) => (
                  <Chip
                    key={option}
                    label={`${sim.round} ${option}`}
                    isActive={round === option}
                    onPress={() => setRound(round === option ? null : option)}
                    styles={styles}
                  />
                ))}
              </View>
            </>
          ) : null}
        </>
      ) : null}

      <Text style={styles.label}>Quanta certeza?</Text>
      <View style={styles.row}>
        {CONFIDENCES.map((option) => (
          <Chip
            key={option}
            label={`${option}%`}
            isActive={confidence === option}
            onPress={() => setConfidence(option)}
            styles={styles}
          />
        ))}
      </View>
      <Text style={styles.hint}>
        Certeza alta rende mais quando você acerta e custa mais quando erra. Seja honesto: o ranking premia quem é bem calibrado.
      </Text>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        disabled={!winnerId || isSubmitting}
        onPress={() => void submit()}
        style={({ pressed }) => [styles.primary, (!winnerId || pressed) && styles.dimmed]}
      >
        {isSubmitting ? (
          <ActivityIndicator color={theme.palette.primaryContrast} />
        ) : (
          <>
            <Icon name="play" size={16} color={theme.palette.primaryContrast} />
            <Text style={styles.primaryText}>Palpitar e ver a máquina</Text>
          </>
        )}
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onSkip} hitSlop={8} style={styles.secondary}>
        <Text style={styles.secondaryText}>Só simular, sem palpite</Text>
      </Pressable>
    </View>
  )
}

function Chip(props: { label: string; isActive: boolean; onPress: () => void; styles: ReturnType<typeof createStyles> }) {
  const { label, isActive, onPress, styles } = props
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: isActive }}
      onPress={onPress}
      style={[styles.chip, isActive && styles.chipActive]}
    >
      <Text style={[styles.chipText, isActive && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  )
}

function createStyles(theme: AppTheme) {
  const { palette, typography, radii, spacing } = theme
  const body = typography.bodyFontFamily

  return StyleSheet.create({
    panel: {
      backgroundColor: palette.surface,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: palette.border,
      padding: spacing(2),
      gap: spacing(1),
    },
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing(0.75) },
    title: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 18,
      fontWeight: typography.displayWeight,
      textTransform: typography.displayTransform,
      letterSpacing: typography.displayLetterSpacing,
    },
    hint: { color: palette.textMuted, fontFamily: body, fontSize: 12, lineHeight: 17 },
    label: { color: palette.text, fontFamily: body, fontSize: 13, fontWeight: '700', marginTop: spacing(1) },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1) },
    winner: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing(1),
      padding: spacing(1.5),
      borderRadius: radii.md,
      borderWidth: 1.5,
      borderColor: palette.border,
    },
    dot: { width: 10, height: 10, borderRadius: 5 },
    winnerText: { flex: 1, color: palette.textMuted, fontFamily: body, fontSize: 14, fontWeight: '600' },
    textActive: { color: palette.text },
    chip: {
      paddingHorizontal: spacing(1.5),
      paddingVertical: spacing(0.75),
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
    },
    chipActive: { backgroundColor: palette.primary, borderColor: palette.primary },
    chipText: { color: palette.textMuted, fontFamily: body, fontSize: 13, fontWeight: '600' },
    chipTextActive: { color: palette.primaryContrast },
    error: { color: palette.danger, fontFamily: body, fontSize: 13 },
    primary: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing(1),
      marginTop: spacing(1.5),
      backgroundColor: palette.primary,
      borderRadius: radii.md,
      paddingVertical: spacing(1.5),
    },
    dimmed: { opacity: 0.5 },
    primaryText: { color: palette.primaryContrast, fontFamily: body, fontSize: 15, fontWeight: '700' },
    secondary: { alignSelf: 'center', paddingVertical: spacing(1) },
    secondaryText: { color: palette.textMuted, fontFamily: body, fontSize: 13, textDecorationLine: 'underline' },
  })
}
