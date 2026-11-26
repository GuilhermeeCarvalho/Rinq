import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { api, type CompetitorDTO, type FighterDetailsDTO } from '../api/client'
import { useSeasonTheme } from '../theme'
import type { AppTheme } from '../theme/types'

function formatDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Data a confirmar'
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
}

export function FighterDetails({ fighter, onClose }: { fighter: CompetitorDTO; onClose: () => void }) {
  const { theme, dictionary } = useSeasonTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const [details, setDetails] = useState<FighterDetailsDTO>()
  const [error, setError] = useState<string>()
  const [isLoading, setIsLoading] = useState(true)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    setDetails(undefined)
    setError(undefined)
    setIsLoading(true)

    void api
      .getFighter(fighter.id)
      .then((response) => {
        if (active) setDetails(response)
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Falha ao carregar o perfil.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [fighter.id, refreshKey])

  const record = details?.recordAvailable === false ? null : details?.record

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>Dados do {dictionary.competitor.toLowerCase()}</Text>
            <Text style={styles.title} numberOfLines={2}>{fighter.name}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Fechar perfil do lutador"
            onPress={onClose}
            hitSlop={10}
            style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
          >
            <Text style={styles.closeButtonText}>Fechar</Text>
          </Pressable>
        </View>

        {isLoading ? (
          <View style={styles.stateContainer}>
            <ActivityIndicator color={theme.palette.primary} size="large" />
            <Text style={styles.mutedText}>Carregando perfil...</Text>
          </View>
        ) : error ? (
          <View style={styles.stateContainer}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setRefreshKey((key) => key + 1)}
              style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
            >
              <Text style={styles.retryButtonText}>Tentar novamente</Text>
            </Pressable>
          </View>
        ) : details ? (
          <ScrollView
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.identityCard}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{fighter.name.trim().charAt(0).toUpperCase()}</Text>
              </View>
              <View style={styles.identityCopy}>
                <Text style={styles.identityName} numberOfLines={2}>{details.name}</Text>
                <Text style={styles.identityTeam} numberOfLines={2}>{details.team || '—'}</Text>
              </View>
            </View>

            <View style={styles.infoGrid}>
              <InfoCell label={dictionary.weightSpec} value={details.spec?.weight || '—'} styles={styles} />
              <InfoCell label={dictionary.styleSpec} value={details.spec?.style || '—'} styles={styles} />
            </View>

            <SectionTitle title={dictionary.record} styles={styles} />
            <View style={styles.recordGrid}>
              <RecordCell label="Vitórias" value={record?.wins} color={theme.palette.success} styles={styles} />
              <RecordCell label="Derrotas" value={record?.losses} color={theme.palette.danger} styles={styles} />
              <RecordCell label="Empates" value={record?.draws} color={theme.palette.accent} styles={styles} />
            </View>

            <View style={styles.sourceBadge}>
              <Text style={styles.sourceText}>
                {details.seasonType === 'HUMAN_MMA' ? 'Dados da ESPN' : dictionary.seasonBadge}
              </Text>
            </View>

            <SectionTitle title="Estatísticas" styles={styles} />
            {details.statistics.summary.length > 0 ? (
              <View style={styles.statisticsGrid}>
                {details.statistics.summary.map((stat) => (
                  <InfoCell
                    key={stat.name}
                    label={stat.displayName}
                    value={stat.displayValue}
                    styles={styles}
                  />
                ))}
              </View>
            ) : null}
            {details.statistics.categories.map((category, index) => (
              <View style={styles.categoryCard} key={`${category.displayName}-${index}`}>
                <Text style={styles.categoryTitle}>{category.displayName}</Text>
                {category.stats.map((stat) => (
                  <View style={styles.statRow} key={stat.name}>
                    <Text style={styles.statLabel}>{stat.displayName}</Text>
                    <Text style={styles.statValue}>{stat.displayValue || '—'}</Text>
                  </View>
                ))}
              </View>
            ))}
            {details.statistics.summary.length === 0 && details.statistics.categories.length === 0 ? (
              <EmptyMessage text="Sem estatísticas publicadas." styles={styles} />
            ) : null}

            <SectionTitle title="Próximas lutas" styles={styles} />
            {details.upcomingFights.length === 0 ? (
              <EmptyMessage text="Sem luta anunciada no card." styles={styles} />
            ) : (
              details.upcomingFights.map((fight) => (
                <View style={styles.fightCard} key={fight.id}>
                  <Text style={styles.fightNames}>
                    {fight.competitorA.name}  {dictionary.versus}  {fight.competitorB.name}
                  </Text>
                  <Text style={styles.fightMeta}>
                    {formatDate(fight.scheduledAt)}{fight.eventName ? ` · ${fight.eventName}` : ''}
                  </Text>
                </View>
              ))
            )}

            <SectionTitle title="Histórico" styles={styles} />
            {details.history.length === 0 ? (
              <EmptyMessage text="Sem lutas no histórico publicado." styles={styles} />
            ) : (
              details.history.map((fight) => (
                <View style={styles.fightCard} key={fight.id}>
                  <View style={styles.historyTopRow}>
                    <Text style={styles.historyOpponent} numberOfLines={2}>
                      {fight.opponent?.name ?? fight.eventName}
                    </Text>
                    <Text style={styles.historyResult}>{fight.result ?? '—'}</Text>
                  </View>
                  <Text style={styles.fightMeta}>
                    {formatDate(fight.date)}{fight.eventName ? ` · ${fight.eventName}` : ''}
                  </Text>
                  {fight.method ? (
                    <Text style={styles.fightMeta}>
                      {fight.method}{fight.round ? ` · R${fight.round}` : ''}{fight.time ? ` · ${fight.time}` : ''}
                    </Text>
                  ) : null}
                </View>
              ))
            )}
          </ScrollView>
        ) : null}
      </SafeAreaView>
    </Modal>
  )
}

function InfoCell({
  label,
  value,
  styles,
}: {
  label: string
  value: string
  styles: ReturnType<typeof createStyles>
}) {
  return (
    <View style={styles.infoCell}>
      <Text style={styles.cellLabel}>{label}</Text>
      <Text style={styles.cellValue} numberOfLines={2}>{value}</Text>
    </View>
  )
}

function RecordCell({
  label,
  value,
  color,
  styles,
}: {
  label: string
  value: number | undefined
  color: string
  styles: ReturnType<typeof createStyles>
}) {
  return (
    <View style={styles.recordCell}>
      <Text style={[styles.recordValue, { color }]}>{value ?? '—'}</Text>
      <Text style={styles.cellLabel}>{label}</Text>
    </View>
  )
}

function SectionTitle({ title, styles }: { title: string; styles: ReturnType<typeof createStyles> }) {
  return <Text style={styles.sectionTitle}>{title}</Text>
}

function EmptyMessage({ text, styles }: { text: string; styles: ReturnType<typeof createStyles> }) {
  return (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  )
}

function createStyles(theme: AppTheme) {
  const { palette, typography, radii, spacing } = theme
  const body = typography.bodyFontFamily

  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: palette.background, paddingHorizontal: spacing(2) },
    header: {
      minHeight: 64,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing(1),
      paddingVertical: spacing(1),
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    headerCopy: { flex: 1, minWidth: 0 },
    eyebrow: {
      color: palette.primary,
      fontFamily: body,
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 1,
      textTransform: 'uppercase',
    },
    title: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 20,
      fontWeight: typography.displayWeight,
      letterSpacing: typography.displayLetterSpacing,
      textTransform: typography.displayTransform,
    },
    closeButton: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: spacing(1.5),
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    closeButtonText: { color: palette.text, fontFamily: body, fontSize: 13, fontWeight: '600' },
    content: { gap: spacing(1.25), paddingTop: spacing(2), paddingBottom: spacing(4) },
    stateContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing(1.5),
      padding: spacing(3),
    },
    mutedText: { color: palette.textMuted, fontFamily: body, fontSize: 13 },
    errorText: { color: palette.danger, fontFamily: body, fontSize: 14, textAlign: 'center' },
    retryButton: {
      borderRadius: radii.md,
      backgroundColor: palette.primary,
      paddingHorizontal: spacing(2),
      paddingVertical: spacing(1.25),
    },
    retryButtonText: {
      color: palette.primaryContrast,
      fontFamily: typography.fontFamily,
      fontSize: 14,
      fontWeight: typography.displayWeight,
    },
    identityCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing(1.5),
      padding: spacing(1.75),
      borderWidth: 1,
      borderTopWidth: 3,
      borderColor: palette.border,
      borderTopColor: palette.primary,
      borderRadius: radii.lg,
      backgroundColor: palette.surface,
    },
    avatar: {
      width: 52,
      height: 52,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: palette.primary,
      backgroundColor: palette.surfaceAlt,
    },
    avatarText: {
      color: palette.primary,
      fontFamily: typography.fontFamily,
      fontSize: 24,
      fontWeight: typography.displayWeight,
    },
    identityCopy: { flex: 1, minWidth: 0 },
    identityName: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 19,
      fontWeight: typography.displayWeight,
      letterSpacing: typography.displayLetterSpacing,
      textTransform: typography.displayTransform,
    },
    identityTeam: { color: palette.textMuted, fontFamily: body, fontSize: 13, marginTop: 3 },
    infoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1) },
    statisticsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1) },
    infoCell: {
      flexBasis: '48%',
      flexGrow: 1,
      minWidth: 0,
      minHeight: 68,
      justifyContent: 'center',
      paddingHorizontal: spacing(1.25),
      paddingVertical: spacing(1),
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: radii.md,
      backgroundColor: palette.surface,
    },
    cellLabel: {
      color: palette.textMuted,
      fontFamily: body,
      fontSize: 10,
      fontWeight: '600',
      letterSpacing: 0.5,
      textTransform: 'uppercase',
    },
    cellValue: {
      color: palette.text,
      fontFamily: body,
      fontSize: 13,
      fontWeight: '600',
      marginTop: 5,
    },
    sectionTitle: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 17,
      fontWeight: typography.displayWeight,
      letterSpacing: typography.displayLetterSpacing,
      textTransform: typography.displayTransform,
      marginTop: spacing(0.75),
    },
    recordGrid: { flexDirection: 'row', gap: spacing(1) },
    recordCell: {
      flex: 1,
      minWidth: 0,
      minHeight: 72,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingHorizontal: spacing(0.5),
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: radii.md,
      backgroundColor: palette.surface,
    },
    recordValue: {
      fontFamily: typography.numericFontFamily,
      fontSize: 24,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
    sourceBadge: {
      alignSelf: 'flex-start',
      paddingHorizontal: spacing(1),
      paddingVertical: spacing(0.5),
      borderRadius: radii.pill,
      backgroundColor: palette.surfaceAlt,
    },
    sourceText: { color: palette.textMuted, fontFamily: body, fontSize: 10, fontWeight: '600' },
    categoryCard: {
      padding: spacing(1.5),
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: radii.md,
      backgroundColor: palette.surface,
    },
    categoryTitle: {
      color: palette.accent,
      fontFamily: typography.fontFamily,
      fontSize: 14,
      fontWeight: typography.displayWeight,
      marginBottom: spacing(0.5),
    },
    statRow: {
      minHeight: 36,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing(1),
      borderTopWidth: 1,
      borderTopColor: palette.border,
    },
    statLabel: { flex: 1, color: palette.textMuted, fontFamily: body, fontSize: 12 },
    statValue: {
      color: palette.text,
      fontFamily: typography.numericFontFamily,
      fontSize: 13,
      fontWeight: '700',
      fontVariant: ['tabular-nums'],
    },
    fightCard: {
      gap: 5,
      padding: spacing(1.5),
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: radii.md,
      backgroundColor: palette.surface,
    },
    fightNames: {
      color: palette.text,
      fontFamily: typography.fontFamily,
      fontSize: 15,
      fontWeight: typography.displayWeight,
    },
    fightMeta: { color: palette.textMuted, fontFamily: body, fontSize: 12 },
    historyTopRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing(1) },
    historyOpponent: { flex: 1, color: palette.text, fontFamily: body, fontSize: 14, fontWeight: '600' },
    historyResult: { color: palette.primary, fontFamily: body, fontSize: 12, fontWeight: '700' },
    emptyCard: {
      padding: spacing(1.5),
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: radii.md,
      backgroundColor: palette.surface,
    },
    emptyText: { color: palette.textMuted, fontFamily: body, fontSize: 12 },
    pressed: { opacity: 0.72 },
  })
}
