import React from 'react'
import {
  Activity,
  ArrowRight,
  Bird,
  Coins,
  Dices,
  FastForward,
  Flame,
  Gauge,
  Gift,
  LogOut,
  Pause,
  Play,
  RotateCcw,
  Shield,
  SkipForward,
  Swords,
  Target,
  Ticket,
  Timer,
  Trophy,
  User,
  X,
  Zap,
} from 'lucide-react-native'
import type { LucideIcon } from 'lucide-react-native'

/**
 * Ícones do app. Registre aqui em vez de importar lucide direto nas telas,
 * assim o tema pode referenciar ícones por nome (ex.: `tabFightsIcon`).
 */
const ICONS = {
  activity: Activity,
  arrowRight: ArrowRight,
  bird: Bird,
  coins: Coins,
  dices: Dices,
  fastForward: FastForward,
  flame: Flame,
  gauge: Gauge,
  gift: Gift,
  logOut: LogOut,
  pause: Pause,
  play: Play,
  replay: RotateCcw,
  shield: Shield,
  skip: SkipForward,
  swords: Swords,
  target: Target,
  ticket: Ticket,
  timer: Timer,
  trophy: Trophy,
  user: User,
  close: X,
  zap: Zap,
} satisfies Record<string, LucideIcon>

export type IconName = keyof typeof ICONS

export interface IconProps {
  name: IconName
  size?: number
  color: string
  strokeWidth?: number
}

export function Icon({ name, size = 20, color, strokeWidth = 2 }: IconProps) {
  const Component = ICONS[name]
  return <Component size={size} color={color} strokeWidth={strokeWidth} />
}
