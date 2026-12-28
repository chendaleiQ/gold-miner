import type { SynergyId } from '../config/synergies'
import type { MinerId } from '../config/miners'
import type { BossKind, RelicId, Relics } from '../config/bosses'
import type { ContractId } from '../config/contracts'

export type { SynergyId, MinerId, BossKind, RelicId, Relics, ContractId }
export type { UltimateId } from '../config/miners'

export type GamePhase =
  | 'title'
  | 'levelIntro'
  | 'playing'
  | 'paused'
  | 'levelClear'
  | 'relicPick'
  | 'perkPick'
  | 'shop'
  | 'gameOver'
  | 'dailyComplete'
export type GameMode = 'classic' | 'daily'
export type BiomeId = 'gold_valley' | 'crystal_cavern' | 'frost_tomb' | 'lava_core'
export type LevelEvent =
  | 'none'
  | 'diamond_rush'
  | 'mole_frenzy'
  | 'tnt_party'
  | 'golden_blitz'
  | 'treasure_bonus'
  | 'heavy_vein'
  | 'chest_vault'
  | 'magnetic_storm'
  | 'fever_fiesta'
  | 'black_market'
export type PerkId =
  | 'laser_sight'
  | 'combo_master'
  | 'magnet_claw'
  | 'tnt_salvage'
  | 'turbo_winch'
  | 'wide_claw'
  | 'time_hourglass'
  | 'golden_luck'
  | 'heavy_lifter'
  | 'fever_extend'
  | 'midas_touch'
  | 'frost_breaker'
  | 'bounty_hunter'
  | 'shop_vip'
  | 'crit_hook'
  | 'interest_vault'
  | 'gold_mastery'
  | 'clockwork_overdrive'
export type Perks = Partial<Record<PerkId, number>>
export type SlotId = 1 | 2 | 3
export type ResumePhase = 'playing' | 'levelIntro'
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
  | 'frozen_chest'
  | 'mimic_chest'
  | 'mythril'
  | 'cursed_rock'
  | 'jammer_ore'
export type ShopBoostId = 'strength' | 'clover' | 'rock_book' | 'diamond_polish'
export type ShopItemId = 'dynamite' | ShopBoostId | 'combo_shield' | 'bounty_voucher'
export interface ShopItem {
  id: ShopItemId
  name: string
  description: string
  price: number
  purchased?: boolean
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
  iceIntact?: boolean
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
  type: 'spark' | 'fire' | 'smoke' | 'shard' | 'shockwave'
}
export interface FloatingText extends Point {
  text: string
  life: number
  color: string
}
export type PlayerUpgrades = Record<ShopBoostId, boolean>
export interface HighScoreRecord {
  score: number
  level: number
}
export interface WorldBounds {
  left: number
  right: number
  bottom: number
}
export interface WorldProfile extends WorldBounds {
  orientation: 'portrait' | 'landscape'
  width: number
  height: number
  surface: number
  minAngle: number
  swingSpeed: number
  travelSpeed: number
  blast: number
  patrol: number
  moleSpeed: number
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
  | 'goal'
  | 'clear'
  | 'over'
  | 'grab'
  | 'bonus'
  | 'iceShatter'
  | 'magnetPull'
  | 'mimicTug'
  | 'perkPick'
  | 'feverStart'
  | 'synergyAwaken'
  | 'bossHit'
  | 'bossDefeat'
  | 'ultimateCast'
  | 'contractSign'
  | 'relicPick'
  | 'snipe'
  | 'curse'
  | 'shieldBlock'
  | 'reroll'

export interface BossState extends Point {
  simAccum?: number
  stepRemainder?: number
  kind: BossKind
  radius: number
  vx: number
  hp: number
  maxHp: number
  bounty: number
  stunTimer: number
  stealCooldown: number
  orbitAngle: number
  shieldAngles: number[]
  hitFlash: number
}

export interface RunAbilities {
  shopRerolls: number
  perkRerolls: number
  shopPerkOffer: { id: PerkId; price: number; bought: boolean } | null
  comboShieldCharges: number
  bountyVoucherActive: boolean
  jammerActive: boolean
  hookFlightTime: number
  minerId: MinerId
  relics: Relics
  relicChoices: RelicId[]
  activeContract: ContractId | null
  offeredContract: ContractId | null
  ultimateCharge: number
  ultimateRemaining: number
  ultimateDuration: number
  boss: BossState | null
  bossDefeated: boolean
  bossesDefeatedCount: number
  contractsClearedCount: number
  runFevers: number
  runBlasts: number
  runChests: number
}

export interface GameState extends RunAbilities {
  newlyAwakenedSynergies: SynergyId[]
  ultimateFlash: number
  mode: GameMode
  dailyDay: string | null
  dailyRunId: string | null
  biome: BiomeId
  levelEvent: LevelEvent
  perks: Perks
  perkChoices: PerkId[]
  combo: number
  maxCombo: number
  feverMeter: number
  feverRemaining: number
  feverDuration: number
  magnetArcs: (Point & { life: number })[]
  world: WorldProfile
  phase: GamePhase
  resumePhase: ResumePhase
  activeSlotId: SlotId | null
  hasLaunched: boolean
  levelStartScore: number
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
  hitStop: number
  goalCelebrated: boolean
  goalBannerLeft: number
  shake: number
  throwing: number
  sounds: SoundEvent[]
  seed: number
  highScore: HighScoreRecord
}
