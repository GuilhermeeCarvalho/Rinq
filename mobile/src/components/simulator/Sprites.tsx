import React from 'react'
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Polyline, Rect } from 'react-native-svg'
import type { SeasonKey } from '../../theme/types'

/**
 * Quadros-chave dos personagens. O simulador encadeia poses (preparação →
 * golpe → guarda) e move o corpo inteiro com Animated, então cada pose só
 * precisa descrever braços, pernas, asas e cabeça.
 */
export type SpritePose =
  | 'guard'
  | 'windup'
  | 'jab'
  | 'cross'
  | 'hook'
  | 'uppercut'
  | 'lowKick'
  | 'headKick'
  | 'groundPunch'
  | 'hurt'
  | 'flap'
  | 'spurKick'

export interface SpriteProps {
  season: SeasonKey
  /** Cor do canto (calção e luvas do lutador / asa do galo). */
  color: string
  pose: SpritePose
  /** Desenhos olham para a direita; o canto 2 é espelhado. */
  mirrored?: boolean
  size: number
}

/** Proporção dos desenhos (viewBox 100 × 140). */
export const SPRITE_RATIO = 1.4

export function FighterSprite(props: SpriteProps) {
  const { season, mirrored, size } = props
  return (
    <Svg width={size} height={size * SPRITE_RATIO} viewBox="0 0 100 140">
      <G transform={mirrored ? 'translate(100 0) scale(-1 1)' : undefined}>
        {season === 'ROBOT_ROOSTER' ? <Rooster {...props} /> : <Mma {...props} />}
      </G>
    </Svg>
  )
}

/* ------------------------------------------------------------------ MMA */

const SKIN = '#C98E6B'
const SKIN_SHADE = '#A8714F'
const HAIR = '#1E1A18'

type Point = [number, number]
interface Limb {
  /** Ombro/quadril → cotovelo/joelho → luva/pé. */
  points: [Point, Point, Point]
}

interface MmaFrame {
  head: Point
  front: Limb
  rear: Limb
  /** O braço de trás passa na frente do tronco (direto). */
  rearInFront?: boolean
  frontLeg: Limb
  rearLeg: Limb
}

const STANCE = {
  frontLeg: { points: [[56, 92], [64, 112], [72, 131]] },
  rearLeg: { points: [[46, 92], [38, 112], [32, 131]] },
} satisfies Pick<MmaFrame, 'frontLeg' | 'rearLeg'>

const GUARD_FRONT: Limb = { points: [[60, 52], [70, 61], [66, 38]] }
const GUARD_REAR: Limb = { points: [[44, 52], [38, 62], [49, 38]] }
const CHIN_FRONT: Limb = { points: [[60, 52], [67, 58], [63, 40]] }

const MMA_FRAMES: Record<SpritePose, MmaFrame> = {
  guard: { head: [52, 30], front: GUARD_FRONT, rear: GUARD_REAR, ...STANCE },
  windup: {
    head: [50, 31],
    front: CHIN_FRONT,
    rear: { points: [[44, 52], [32, 58], [38, 42]] },
    ...STANCE,
  },
  jab: {
    head: [54, 30],
    front: { points: [[60, 51], [79, 46], [96, 43]] },
    rear: GUARD_REAR,
    ...STANCE,
  },
  cross: {
    head: [56, 30],
    front: CHIN_FRONT,
    rear: { points: [[50, 50], [72, 46], [95, 41]] },
    rearInFront: true,
    frontLeg: STANCE.frontLeg,
    rearLeg: { points: [[48, 92], [44, 112], [40, 131]] },
  },
  hook: {
    head: [54, 31],
    front: { points: [[60, 51], [80, 40], [93, 47]] },
    rear: GUARD_REAR,
    ...STANCE,
  },
  uppercut: {
    head: [53, 34],
    front: { points: [[60, 54], [74, 68], [90, 38]] },
    rear: GUARD_REAR,
    frontLeg: { points: [[56, 94], [66, 112], [72, 131]] },
    rearLeg: { points: [[46, 94], [38, 114], [32, 131]] },
  },
  lowKick: {
    head: [48, 30],
    front: GUARD_FRONT,
    rear: { points: [[44, 52], [34, 64], [30, 74]] },
    frontLeg: { points: [[54, 92], [58, 112], [58, 131]] },
    rearLeg: { points: [[48, 92], [72, 102], [96, 108]] },
  },
  headKick: {
    head: [44, 32],
    front: { points: [[58, 52], [66, 60], [62, 40]] },
    rear: { points: [[42, 53], [32, 66], [26, 76]] },
    frontLeg: { points: [[52, 92], [54, 112], [54, 131]] },
    rearLeg: { points: [[50, 88], [72, 64], [97, 42]] },
  },
  groundPunch: {
    head: [56, 34],
    front: { points: [[60, 54], [76, 66], [84, 86]] },
    rear: GUARD_REAR,
    ...STANCE,
  },
  hurt: {
    head: [44, 32],
    front: { points: [[58, 52], [62, 46], [58, 32]] },
    rear: { points: [[44, 52], [44, 46], [50, 32]] },
    ...STANCE,
  },
  // Poses de galo não existem no MMA: caem na guarda.
  flap: { head: [52, 30], front: GUARD_FRONT, rear: GUARD_REAR, ...STANCE },
  spurKick: { head: [52, 30], front: GUARD_FRONT, rear: GUARD_REAR, ...STANCE },
}

function limbPath({ points }: Limb): string {
  return points.map(([x, y]) => `${x},${y}`).join(' ')
}

function Arm({ limb, shade, color }: { limb: Limb; shade: boolean; color: string }) {
  const [gx, gy] = limb.points[2]
  return (
    <G>
      <Polyline
        points={limbPath(limb)}
        stroke={shade ? SKIN_SHADE : SKIN}
        strokeWidth={7.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Circle cx={gx} cy={gy} r={7} fill={color} />
      <Circle cx={gx - 2} cy={gy - 2} r={2.2} fill="#fff" opacity={0.35} />
    </G>
  )
}

function Leg({ limb, shade }: { limb: Limb; shade: boolean }) {
  const [fx, fy] = limb.points[2]
  const [kx, ky] = limb.points[1]
  // O pé aponta na direção da canela.
  const angle = (Math.atan2(fy - ky, fx - kx) * 180) / Math.PI - 90
  return (
    <G>
      <Polyline
        points={limbPath(limb)}
        stroke={shade ? SKIN_SHADE : SKIN}
        strokeWidth={9}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Rect x={fx - 2} y={fy - 2} width={11} height={5} rx={2.5} fill={shade ? SKIN_SHADE : SKIN} transform={`rotate(${angle} ${fx} ${fy})`} />
    </G>
  )
}

function Mma({ color, pose }: SpriteProps) {
  const frame = MMA_FRAMES[pose]
  const [hx, hy] = frame.head
  return (
    <G>
      <Leg limb={frame.rearLeg} shade />
      {!frame.rearInFront ? <Arm limb={frame.rear} shade color={color} /> : null}
      <Leg limb={frame.frontLeg} shade={false} />
      {/* calção */}
      <Path d="M40 80 L64 80 L66 98 L54 98 L52 90 L50 98 L38 98 Z" fill={color} />
      <Rect x={40} y={79} width={24} height={4} fill="#000" opacity={0.25} />
      {/* tronco */}
      <Path d="M40 48 Q52 42 64 48 L63 81 L41 81 Z" fill={SKIN} />
      <Path d="M45 60 Q52 63 59 60" stroke={SKIN_SHADE} strokeWidth={1.4} fill="none" />
      <Line x1={52} y1={64} x2={52} y2={78} stroke={SKIN_SHADE} strokeWidth={1} />
      {/* cabeça */}
      <Rect x={hx - 4} y={hy + 7} width={8} height={9} fill={SKIN} />
      <Circle cx={hx} cy={hy} r={11} fill={SKIN} />
      <Path d={`M${hx - 11} ${hy - 1} Q${hx} ${hy - 16} ${hx + 11} ${hy - 3} L${hx + 6} ${hy - 6} Q${hx} ${hy - 10} ${hx - 8} ${hy - 4} Z`} fill={HAIR} />
      {pose === 'hurt' ? (
        <Path d={`M${hx + 4} ${hy - 3} l4 3 m0 -3 l-4 3`} stroke="#111" strokeWidth={1.4} strokeLinecap="round" />
      ) : (
        <Circle cx={hx + 6} cy={hy - 1} r={1.4} fill="#111" />
      )}
      <Path d={`M${hx + 4} ${hy + 6} L${hx + 9} ${hy + 5}`} stroke="#6B3E2A" strokeWidth={1.4} strokeLinecap="round" />
      {frame.rearInFront ? <Arm limb={frame.rear} shade={false} color={color} /> : null}
      <Arm limb={frame.front} shade={false} color={color} />
    </G>
  )
}

/* ------------------------------------------------------------------ Galo-Robô */

const METAL = '#B9B4AC'
const METAL_DARK = '#6F6A63'
const COMB = '#D9453B'
const BEAK = '#F2B53A'

type WingState = 'folded' | 'up' | 'half'

interface RoosterFrame {
  head: Point
  wing: WingState
  /** Pernas: quadril → joelho → pé (com esporão no pé). */
  legs: [Limb, Limb]
}

const ROOSTER_STAND: [Limb, Limb] = [
  { points: [[44, 100], [40, 118], [36, 131]] },
  { points: [[56, 100], [60, 118], [66, 131]] },
]
const ROOSTER_TUCKED: [Limb, Limb] = [
  { points: [[46, 100], [50, 112], [42, 120]] },
  { points: [[56, 100], [62, 112], [56, 122]] },
]

const ROOSTER_FRAMES: Partial<Record<SpritePose, RoosterFrame>> & { guard: RoosterFrame } = {
  guard: { head: [70, 46], wing: 'folded', legs: ROOSTER_STAND },
  windup: { head: [66, 52], wing: 'half', legs: [
    { points: [[44, 102], [36, 116], [36, 131]] },
    { points: [[56, 102], [52, 118], [64, 131]] },
  ] },
  flap: { head: [70, 44], wing: 'up', legs: ROOSTER_TUCKED },
  spurKick: { head: [62, 42], wing: 'up', legs: [
    { points: [[48, 100], [66, 108], [86, 102]] },
    { points: [[56, 98], [72, 100], [92, 92]] },
  ] },
  hurt: { head: [60, 40], wing: 'half', legs: ROOSTER_STAND },
}

function wingPath(state: WingState): string {
  if (state === 'up') return 'M38 78 Q30 40 46 18 Q50 40 66 32 Q58 58 66 76 Q52 86 38 78 Z'
  if (state === 'half') return 'M36 76 Q34 54 50 46 Q56 62 70 64 Q60 90 36 86 Z'
  return 'M36 76 Q52 66 66 80 Q54 96 36 90 Z'
}

function Rooster({ color, pose }: SpriteProps) {
  const frame = ROOSTER_FRAMES[pose] ?? ROOSTER_FRAMES.spurKick ?? ROOSTER_FRAMES.guard
  const [hx, hy] = frame.head
  return (
    <G>
      {/* asa do lado de lá */}
      {frame.wing !== 'folded' ? (
        <Path d={wingPath(frame.wing)} fill={METAL_DARK} transform="translate(-6 -4)" opacity={0.9} />
      ) : null}
      {/* pernas com esporão de metal */}
      {frame.legs.map((leg, index) => {
        const [fx, fy] = leg.points[2]
        const [kx, ky] = leg.points[1]
        const forward = fx > kx + 8
        return (
          <G key={index}>
            <Polyline
              points={limbPath(leg)}
              stroke={index === 0 ? METAL_DARK : METAL}
              strokeWidth={4}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            {forward ? (
              <Polygon points={`${fx},${fy - 3} ${fx + 12},${fy - 1} ${fx},${fy + 3}`} fill={BEAK} />
            ) : (
              <>
                <Path d={`M${fx - 6} ${fy} L${fx + 8} ${fy}`} stroke={METAL} strokeWidth={3} strokeLinecap="round" />
                <Polygon points={`${kx},${ky + 2} ${kx - 9},${ky - 2} ${kx},${ky + 6}`} fill={BEAK} />
              </>
            )}
          </G>
        )
      })}
      {/* cauda em placas */}
      <Path d="M28 80 Q6 60 14 30 Q22 58 34 70 Z" fill={color} opacity={0.75} />
      <Path d="M30 84 Q4 76 4 48 Q16 70 34 76 Z" fill={color} />
      <Path d="M32 88 Q12 92 8 70 Q20 84 36 84 Z" fill={METAL_DARK} />
      {/* corpo blindado */}
      <Ellipse cx={50} cy={84} rx={24} ry={20} fill={METAL} />
      <Path d="M30 84 Q50 108 72 86" stroke={METAL_DARK} strokeWidth={1.5} fill="none" />
      <Circle cx={36} cy={78} r={1.6} fill={METAL_DARK} />
      <Circle cx={64} cy={96} r={1.6} fill={METAL_DARK} />
      {/* pescoço + cabeça */}
      <Path d={`M58 74 Q${hx - 6} ${hy + 14} ${hx - 2} ${hy + 6}`} stroke={METAL} strokeWidth={12} strokeLinecap="round" fill="none" />
      <Circle cx={hx} cy={hy} r={10} fill={METAL} />
      <Path d={`M${hx - 8} ${hy - 7} l3 -9 l3 7 l3 -9 l3 7 l3 -8 l2 9 Z`} fill={COMB} />
      <Polygon points={`${hx + 8},${hy - 3} ${hx + 20},${hy + 1} ${hx + 8},${hy + 4}`} fill={BEAK} />
      <Path d={`M${hx + 4} ${hy + 6} q3 8 -2 10 q-4 -4 2 -10`} fill={COMB} />
      {/* olho de LED */}
      <Circle cx={hx + 3} cy={hy - 2} r={3} fill="#111" />
      <Circle cx={hx + 3.5} cy={hy - 2.5} r={1.6} fill={pose === 'hurt' ? COMB : color} />
      {/* asa na cor do canto, por cima do corpo */}
      <Path d={wingPath(frame.wing)} fill={color} />
      <Path
        d={frame.wing === 'up' ? 'M44 40 L52 70 M54 34 L58 66' : 'M42 80 L60 82 M42 86 L56 88'}
        stroke="#000"
        strokeOpacity={0.25}
        strokeWidth={1.5}
      />
    </G>
  )
}

/* ------------------------------------------------------------------ arena */

export interface ArenaFloorProps {
  season: SeasonKey
  width: number
  height: number
  primary: string
  border: string
}

/** Chão da arena: octógono no MMA, terreiro de terra batida nos Galos. */
export function ArenaFloor({ season, width, height, primary, border }: ArenaFloorProps) {
  const cx = width / 2
  const cy = height * 0.72
  const rx = width * 0.47
  const ry = height * 0.24

  if (season === 'ROBOT_ROOSTER') {
    const straws = Array.from({ length: 26 }, (_, index) => {
      const angle = (index * 137.5 * Math.PI) / 180
      const distance = 0.25 + ((index * 37) % 70) / 100
      return {
        x: cx + Math.cos(angle) * rx * distance * 0.9,
        y: cy + Math.sin(angle) * ry * distance * 0.9,
        tilt: (index * 53) % 30 - 15,
      }
    })
    return (
      <Svg width={width} height={height} style={{ position: 'absolute' }}>
        <Ellipse cx={cx} cy={cy} rx={rx + 8} ry={ry + 6} fill="#3B2A1C" />
        <Ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#6E4D31" />
        <Ellipse cx={cx} cy={cy} rx={rx * 0.6} ry={ry * 0.6} fill="#7B5738" />
        {straws.map((straw, index) => (
          <Line
            key={index}
            x1={straw.x}
            y1={straw.y}
            x2={straw.x + 8}
            y2={straw.y + straw.tilt / 6}
            stroke="#C9A66B"
            strokeWidth={1.5}
            strokeLinecap="round"
            opacity={0.6}
          />
        ))}
        <Ellipse cx={cx} cy={cy} rx={rx + 8} ry={ry + 6} fill="none" stroke={primary} strokeWidth={2} opacity={0.6} />
      </Svg>
    )
  }

  const octagon = Array.from({ length: 8 }, (_, index) => {
    const angle = ((index * 45 + 22.5) * Math.PI) / 180
    return `${cx + Math.cos(angle) * rx},${cy + Math.sin(angle) * ry}`
  }).join(' ')
  const inner = Array.from({ length: 8 }, (_, index) => {
    const angle = ((index * 45 + 22.5) * Math.PI) / 180
    return `${cx + Math.cos(angle) * rx * 0.55},${cy + Math.sin(angle) * ry * 0.55}`
  }).join(' ')

  return (
    <Svg width={width} height={height} style={{ position: 'absolute' }}>
      <Polygon points={octagon} fill="#202020" stroke={border} strokeWidth={6} />
      <Polygon points={octagon} fill="none" stroke="#000" strokeWidth={1} />
      <Polygon points={inner} fill="none" stroke={primary} strokeWidth={1.5} opacity={0.5} />
      {/* grade da jaula no fundo */}
      {Array.from({ length: 14 }, (_, index) => {
        const x = cx - rx + (index * (rx * 2)) / 13
        return <Line key={index} x1={x} y1={cy - ry - height * 0.42} x2={x} y2={cy - ry * 0.75} stroke={border} strokeWidth={1} opacity={0.6} />
      })}
      <Line x1={cx - rx} y1={cy - ry - height * 0.42} x2={cx + rx} y2={cy - ry - height * 0.42} stroke={border} strokeWidth={3} />
    </Svg>
  )
}
