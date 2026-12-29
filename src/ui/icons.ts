import type {
  BossKind, ContractId, LevelEvent, MinerId, PerkId, RelicId, ShopItemId, SynergyId, UltimateId,
} from '../types/game'
import { GAME_ICON_PATHS, ICON_NAME_SLUGS, type GameIconSlug } from './gameIconsData'

export type IconName = keyof typeof ICON_NAME_SLUGS

const FALLBACK_SLUG: GameIconSlug = 'sparkles'

function renderIcon(slug: GameIconSlug, className = ''): string {
  const data = Object.hasOwn(GAME_ICON_PATHS, slug)
    ? GAME_ICON_PATHS[slug]
    : GAME_ICON_PATHS[FALLBACK_SLUG]
  const classes = className.split(/\s+/).filter(token => /^[a-zA-Z_][\w-]*$/.test(token))
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${data.width} ${data.height}" fill="currentColor" aria-hidden="true" focusable="false" class="${['ui-icon', ...classes].join(' ')}">${data.body}</svg>`
}

export function svgIcon(name: IconName, className = ''): string {
  const slug = Object.hasOwn(ICON_NAME_SLUGS, name) ? ICON_NAME_SLUGS[name] : FALLBACK_SLUG
  return renderIcon(slug, className)
}

function mapper<T extends string>(icons: Record<T, GameIconSlug>): (id: T) => string {
  return id => renderIcon(Object.hasOwn(icons, id) ? icons[id] : FALLBACK_SLUG)
}

export const perkIcon = mapper<PerkId>({
  laser_sight: 'crosshair',
  combo_master: 'energy-tank',
  magnet_claw: 'magnet',
  tnt_salvage: 'radioactive',
  turbo_winch: 'cog',
  wide_claw: 'grasping-claws',
  time_hourglass: 'hourglass',
  golden_luck: 'two-coins',
  heavy_lifter: 'muscle-up',
  fever_extend: 'campfire',
  midas_touch: 'receive-money',
  frost_breaker: 'warhammer',
  bounty_hunter: 'archery-target',
  shop_vip: 'price-tag',
  crit_hook: 'deadly-strike',
  interest_vault: 'strongbox',
  gold_mastery: 'gold-stack',
  clockwork_overdrive: 'clockwork',
})

export const eventIcon = mapper<LevelEvent>({
  none: 'mining',
  diamond_rush: 'cut-diamond',
  mole_frenzy: 'mole',
  tnt_party: 'party-flags',
  golden_blitz: 'gold-nuggets',
  treasure_bonus: 'shiny-purse',
  heavy_vein: 'mountains',
  chest_vault: 'chest',
  magnetic_storm: 'tornado',
  fever_fiesta: 'flame',
  black_market: 'treasure-map',
})

export const minerIcon = mapper<MinerId>({
  veteran: 'mining-helmet',
  demolitionist: 'rocket',
  treasure_hunter: 'magnifying-glass',
  flash_miner: 'electric',
})

export const ultimateIcon = mapper<UltimateId>({
  time_freeze: 'snowflake-1',
  magnet_pulse: 'magnet-blast',
  seismic_blast: 'quake-stomp',
})

export const shopItemIcon = mapper<ShopItemId>({
  dynamite: 'dynamite',
  strength: 'health-potion',
  clover: 'clover',
  rock_book: 'open-book',
  diamond_polish: 'crystal-shine',
  combo_shield: 'checked-shield',
  bounty_voucher: 'ticket',
})

export const relicIcon = mapper<RelicId>({
  dragon_drill: 'needle-drill',
  chrono_prism: 'crystal-cluster',
  midas_crown: 'crown',
})

export const contractIcon = mapper<ContractId>({
  greed_pact: 'wallet',
  glass_hook: 'diamond-hard',
  hyper_swing: 'speedometer',
  all_in_vault: 'bank',
})

export const synergyIcon = mapper<SynergyId>({
  electro_storm: 'lightning-storm',
  eternal_fever: 'sun',
  chain_nuke: 'atom-core',
  midas_jackpot: 'dice-six-faces-five',
})

export const bossIcon = mapper<BossKind>({
  mole_king: 'badger',
  lava_core_boss: 'volcano',
})
