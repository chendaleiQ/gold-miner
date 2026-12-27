export type GamePhase =
  'title' | 'levelIntro' | 'playing' | 'paused' | 'levelClear' | 'shop' | 'gameOver'
export type HookState = 'swinging' | 'extending' | 'retracting'
export type MineItemKind =
  | 'gold_small'
  | 'gold_medium'
  | 'gold_large'
  | 'rock_small'
  | 'rock_large'
  | 'diamond'
  | 'mystery_bag'
  | 'tnt'
  | 'mole'
  | 'mole_diamond'
export type ShopItemId = 'dynamite' | 'strength' | 'clover' | 'rock_book' | 'diamond_polish'
export interface ShopItem {
  id: ShopItemId
  name: string
  description: string
  price: number
}
export interface Point {
  x: number
  y: number
}
export interface MineItem extends Point {
  kind: MineItemKind
  radius: number
  weight: number
  value: number
  active: boolean
  vx: number
  homeX: number
}
export interface LevelConfig {
  level: number
  name: string
  targetDelta: number
  seconds: number
  items: MineItem[]
}
export interface Hook {
  state: HookState
  origin: Point
  angle: number
  direction: number
  length: number
  grabbedItem: MineItem | null
}
export interface Particle extends Point {
  vx: number
  vy: number
  color: string
  size: number
  life: number
  duration: number
  type: 'spark' | 'fire' | 'smoke'
}
export interface FloatingText extends Point {
  text: string
  life: number
  color: string
}
export type PlayerUpgrades = Record<Exclude<ShopItemId, 'dynamite'>, boolean>
export interface HighScoreRecord {
  score: number
  level: number
}
export interface WorldBounds {
  left: number
  right: number
  bottom: number
}
export type SoundEvent =
  | 'launch'
  | 'gold_small'
  | 'gold_medium'
  | 'gold_large'
  | 'rock'
  | 'diamond'
  | 'boom'
  | 'purchase'
  | 'tick'
  | 'clear'
  | 'over'
  | 'grab'
  | 'bonus'
export interface GameState {
  phase: GamePhase
  level: number
  levelName: string
  money: number
  target: number
  earned: number
  collected: number
  survey: number
  timeLeft: number
  introLeft: number
  hook: Hook
  items: MineItem[]
  dynamiteCount: number
  upgrades: PlayerUpgrades
  offers: ShopItem[]
  particles: Particle[]
  popups: FloatingText[]
  shake: number
  throwing: number
  sounds: SoundEvent[]
  seed: number
  highScore: HighScoreRecord
}
