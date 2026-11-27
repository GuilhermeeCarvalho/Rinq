import React, { useEffect, useState } from 'react'
import { Alert, Image, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { HomeScreen } from './HomeScreen'
import { MyBetsScreen } from './MyBetsScreen'
import { ProfileScreen } from './ProfileScreen'
import { PredictionsScreen } from './PredictionsScreen'
import { Icon } from '../components/Icon'
import type { IconName } from '../components/Icon'
import { THEMES, useSeasonTheme } from '../theme'
import type { AppTheme, SeasonKey } from '../theme/types'

interface MainNavigatorProps {
  onLogout: () => void
}

type TabType = 'fights' | 'predictions' | 'bets' | 'profile'

const LOGO_HEIGHT = 32
const SEASONS: SeasonKey[] = ['HUMAN_MMA', 'ROBOT_ROOSTER']

export function MainNavigator({ onLogout }: MainNavigatorProps) {
  const { theme, dictionary, selectSeason } = useSeasonTheme()
  const insets = useSafeAreaInsets()
  const [activeTab, setActiveTab] = useState<TabType>('fights')
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false)
  const styles = React.useMemo(() => createStyles(theme), [theme])

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', () => setIsKeyboardVisible(true))
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => setIsKeyboardVisible(false))
    return () => {
      showSubscription.remove()
      hideSubscription.remove()
    }
  }, [])

  function confirmLogout() {
    Alert.alert('Sair da Conta', 'Deseja encerrar sua sessão no Rinq?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: onLogout },
    ])
  }

  function renderTab(tab: TabType, icon: IconName, label: string) {
    const isActive = activeTab === tab
    return (
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected: isActive }}
        onPress={() => setActiveTab(tab)}
        style={styles.tabItem}
      >
        {isActive && <View style={styles.activeMarker} />}
        <Icon name={icon} size={22} color={isActive ? theme.palette.primary : theme.palette.textMuted} />
        <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>{label}</Text>
      </Pressable>
    )
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Image
          source={theme.logo}
          accessibilityLabel={`${dictionary.brandMain} ${dictionary.brandSub}`}
          resizeMode="contain"
          style={{ height: LOGO_HEIGHT, width: LOGO_HEIGHT * theme.logoAspectRatio }}
        />

        <View style={styles.topActions}>
          <View style={styles.seasonSwitch} accessibilityRole="tablist">
            {SEASONS.map((key) => {
              const isActive = key === theme.key
              const { dictionary: seasonDictionary } = THEMES[key]
              return (
                <Pressable
                  key={key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                  accessibilityLabel={`Temporada ${seasonDictionary.seasonSwitchLabel}`}
                  onPress={() => {
                    Keyboard.dismiss()
                    if (!isActive) selectSeason(key)
                  }}
                  style={[styles.seasonOption, isActive && styles.seasonOptionActive]}
                >
                  <Icon
                    name={seasonDictionary.tabFightsIcon}
                    size={14}
                    color={isActive ? theme.palette.primaryContrast : theme.palette.textMuted}
                  />
                  <Text style={[styles.seasonOptionText, isActive && styles.seasonOptionTextActive]}>
                    {seasonDictionary.seasonSwitchLabel}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sair da conta"
            onPress={confirmLogout}
            hitSlop={8}
            style={({ pressed }) => [styles.logoutButton, pressed && styles.buttonPressed]}
          >
            <Icon name="logOut" size={18} color={theme.palette.danger} />
          </Pressable>
        </View>
      </View>

      <View key={theme.key} style={styles.content}>
        {activeTab === 'fights' ? (
          <HomeScreen onNavigateToBets={() => setActiveTab('bets')} />
        ) : activeTab === 'predictions' ? (
          <PredictionsScreen />
        ) : activeTab === 'bets' ? (
          <MyBetsScreen />
        ) : (
          <ProfileScreen />
        )}
      </View>

      {!isKeyboardVisible ? (
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {renderTab('fights', dictionary.tabFightsIcon, dictionary.tabFights)}
          {renderTab('predictions', 'target', dictionary.tabPredictions)}
          {renderTab('bets', 'ticket', dictionary.tabBets)}
          {renderTab('profile', 'user', dictionary.tabProfile)}
        </View>
      ) : null}
    </View>
  )
}

function createStyles(theme: AppTheme) {
  const { palette, typography, radii, spacing } = theme

  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: palette.background,
    },
    topBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: spacing(2),
      paddingVertical: spacing(1.25),
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      backgroundColor: palette.surface,
    },
    topActions: { flexDirection: 'row', alignItems: 'center', gap: spacing(1) },
    seasonSwitch: {
      flexDirection: 'row',
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: radii.pill,
      padding: 3,
    },
    seasonOption: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      borderRadius: radii.pill,
      paddingHorizontal: spacing(1.25),
      paddingVertical: 6,
    },
    seasonOptionActive: { backgroundColor: palette.primary },
    seasonOptionText: {
      color: palette.textMuted,
      fontFamily: typography.bodyFontFamily,
      fontSize: 12,
      fontWeight: '600',
    },
    seasonOptionTextActive: { color: palette.primaryContrast },
    logoutButton: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: radii.pill,
      backgroundColor: palette.surfaceAlt,
    },
    buttonPressed: {
      opacity: 0.6,
    },
    content: {
      flex: 1,
    },
    bottomBar: {
      flexDirection: 'row',
      backgroundColor: palette.surface,
      borderTopWidth: 1,
      borderTopColor: palette.border,
    },
    tabItem: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: spacing(1.25),
      paddingBottom: spacing(0.5),
      position: 'relative',
    },
    activeMarker: {
      position: 'absolute',
      top: 0,
      left: spacing(2),
      right: spacing(2),
      height: 2,
      backgroundColor: palette.primary,
    },
    tabLabel: {
      marginTop: 3,
      color: palette.textMuted,
      fontFamily: typography.bodyFontFamily,
      fontSize: 12,
    },
    tabLabelActive: {
      color: palette.primary,
      fontWeight: '700',
    },
  })
}
