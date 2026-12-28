import {
  type IconNode, Activity, Amphora, Archive, Atom, Award, Backpack, BadgeAlert, BadgeDollarSign,
  BadgePercent, BatteryCharging, BicepsFlexed, Bomb, BookOpen, Brush, Check, ChevronRight,
  CircleDollarSign, Clock, CloudLightning, Clover, Coins, Crosshair, Crown, Diamond,
  DiamondPlus, Dices, Drill, Flame, FlameKindling, FlaskConical, Gauge, Gem, Grab, Hammer,
  HandCoins, HardHat, Hourglass, House, Landmark, Lock, LockOpen, Magnet, Medal, Mountain,
  Music, Orbit, PartyPopper, Pause, Pickaxe, Play, Radiation, Rat, RefreshCw, Ribbon, Rocket,
  RotateCcw, Save, ScrollText, Search, Settings, Share2, ShieldCheck, ShoppingBag, Skull,
  Snowflake, Sparkles, Squirrel, Star, Sun, Target, Ticket, TicketPercent, TimerReset, Tornado,
  Trash2, Trophy, User, Vault, Volcano, Volume2, VolumeX, Wallet, WifiOff, X, Zap,
} from 'lucide'
import type {
  BossKind, ContractId, LevelEvent, MinerId, PerkId, RelicId, ShopItemId, SynergyId, UltimateId,
} from '../types/game'

const artwork = {
  pickaxe: Pickaxe, gold: Coins, diamond: Gem, mythril: DiamondPlus, dynamite: Bomb,
  ultimate: BatteryCharging, timeFreeze: Snowflake, magnet: Magnet, seismic: Activity,
  shield: ShieldCheck, voucher: Ticket, reroll: RefreshCw, dice: Dices, curse: Skull,
  jammer: WifiOff, boss: Volcano, crown: Crown, trophy: Trophy, medal1: Medal, medal2: Award,
  medal3: Ribbon, lock: Lock, unlock: LockOpen, contract: ScrollText, flame: Flame, bolt: Zap,
  pause: Pause, play: Play, soundOn: Volume2, soundOff: VolumeX, music: Music, user: User,
  save: Save, trash: Trash2, share: Share2, check: Check, close: X, chevron: ChevronRight,
  sparkle: Sparkles, star: Star, clock: Clock, target: Target, backpack: Backpack, relic: Amphora,
  rock: Mountain, mole: Rat, chest: Archive, bag: ShoppingBag, clover: Clover, potion: FlaskConical,
  book: BookOpen, polish: Brush, laser: Crosshair, hourglass: Hourglass, vip: BadgePercent,
  crit: BadgeAlert, vault: Vault, gear: Settings, restart: RotateCcw, home: House,
} satisfies Record<string, IconNode>

export type IconName = keyof typeof artwork

// Only Lucide geometry is allowed in the SVG body. Cache it for repeated HUD updates.
const bodies = new Map<IconNode, string>()
const shapes = new Set(['path', 'line', 'polyline', 'polygon', 'rect', 'circle', 'ellipse'])
const geometry = /^(?:d|points|x[12]?|y[12]?|cx|cy|r[xy]?|width|height|fill)$/

function renderBody(node: IconNode): string {
  const cached = bodies.get(node)
  if (cached) return cached
  const body = node.map(([tag, attrs]) => {
    if (!shapes.has(tag)) throw new Error('Unsupported Lucide shape')
    const attributes = Object.entries(attrs).map(([key, value]) => {
      if (!geometry.test(key) || value === undefined) throw new Error('Unsupported Lucide attribute')
      const escaped = String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      return `${key}="${escaped}"`
    })
    return `<${tag} ${attributes.join(' ')}/>`
  }).join('')
  bodies.set(node, body)
  return body
}

function renderIcon(node: IconNode, className = ''): string {
  const classes = className.split(/\s+/).filter(token => /^[a-zA-Z_][\w-]*$/.test(token))
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" class="${['ui-icon', ...classes].join(' ')}" aria-hidden="true" focusable="false">${renderBody(node)}</svg>`
}

export function svgIcon(name: IconName, className = ''): string {
  return renderIcon(Object.hasOwn(artwork, name) ? artwork[name] : Sparkles, className)
}

function mapper<T extends string>(icons: Record<T, IconNode>): (id: T) => string {
  return id => renderIcon(Object.hasOwn(icons, id) ? icons[id] : Sparkles)
}

export const perkIcon = mapper<PerkId>({
  laser_sight: Crosshair, combo_master: BatteryCharging, magnet_claw: Magnet, tnt_salvage: Radiation,
  turbo_winch: Settings, wide_claw: Grab, time_hourglass: Hourglass, golden_luck: BadgeDollarSign,
  heavy_lifter: BicepsFlexed, fever_extend: FlameKindling, midas_touch: HandCoins, frost_breaker: Hammer,
  bounty_hunter: Target, shop_vip: BadgePercent, crit_hook: BadgeAlert, interest_vault: Vault,
  gold_mastery: CircleDollarSign, clockwork_overdrive: TimerReset,
})
export const eventIcon = mapper<LevelEvent>({
  none: Pickaxe, diamond_rush: Gem, mole_frenzy: Rat, tnt_party: PartyPopper,
  golden_blitz: Coins, treasure_bonus: ShoppingBag, heavy_vein: Mountain, chest_vault: Archive,
  magnetic_storm: Tornado, fever_fiesta: Flame, black_market: TicketPercent,
})
export const minerIcon = mapper<MinerId>({
  veteran: HardHat, demolitionist: Rocket, treasure_hunter: Search, flash_miner: Zap,
})
export const ultimateIcon = mapper<UltimateId>({
  time_freeze: Snowflake, magnet_pulse: Orbit, seismic_blast: Activity,
})
export const shopItemIcon = mapper<ShopItemId>({
  dynamite: Bomb, strength: FlaskConical, clover: Clover, rock_book: BookOpen,
  diamond_polish: Brush, combo_shield: ShieldCheck, bounty_voucher: Ticket,
})
export const relicIcon = mapper<RelicId>({
  dragon_drill: Drill, chrono_prism: DiamondPlus, midas_crown: Crown,
})
export const contractIcon = mapper<ContractId>({
  greed_pact: Wallet, glass_hook: Diamond, hyper_swing: Gauge, all_in_vault: Landmark,
})
export const synergyIcon = mapper<SynergyId>({
  electro_storm: CloudLightning, eternal_fever: Sun, chain_nuke: Atom, midas_jackpot: Dices,
})
export const bossIcon = mapper<BossKind>({ mole_king: Squirrel, lava_core_boss: Volcano })
