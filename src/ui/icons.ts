import type {
  BossKind, ContractId, LevelEvent, MinerId, PerkId, RelicId, ShopItemId, SynergyId, UltimateId,
} from '../types/game'

// Only the fixed artwork below supplies path data. Both tones inherit the surrounding text color.
function glyph(body: string, detail = ''): string {
  return `<path d="${body}" fill="currentColor" fill-opacity=".24"/>` +
    (detail ? `<path d="${detail}"/>` : '')
}

const medal = (digit: string) =>
  glyph('M5 2h5l5 8H9zM14 2h5l-5 8H9zM19 15a7 7 0 1 1-14 0 7 7 0 1 1 14 0Z', digit)

const artwork = {
  pickaxe: glyph('M3 4Q14 1 21 16L12 9Z M10 9l3 3-9 10-2-3Z', 'm12 6 3-3 2 2-3 3'),
  gold: glyph('M2 16 6 8l12-3 4 9-12 5Z', 'm6 8 5 2 7-5m-7 5-1 9'),
  diamond: glyph('M2 9 7 3h10l5 6-10 12Z', 'M2 9h20M12 3 8 9l4 12 4-12Z'),
  mythril: glyph('M3 17 2 8l6 3 4-9 5 8 5-3-2 11-8 4Z', 'm8 11 4 11 5-12M12 2v12'),
  dynamite: glyph('m3 16 10-12 7 6L10 22Z', 'm6 12 7 6m-3-10 7 6m0-7q0-5 4-4'),
  ultimate: glyph('m12 2 9 5v10l-9 5-9-5V7Z', 'm14 6-6 7h5l-2 5 6-8h-5Z'),
  timeFreeze: glyph('M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z', 'M12 5v14M6 9l12 6M6 15l12-6M10 6l2 2 2-2m-4 12 2-2 2 2'),
  magnet: glyph('M3 4h6v9a3 3 0 0 0 6 0V4h6v9a9 9 0 0 1-18 0Z', 'M3 9h6m6 0h6'),
  seismic: glyph('M2 15h6l3-10 3 13 3-7 2 4h3v5H2Z', 'M3 5l3 4m15-4-3 4'),
  shield: glyph('M12 2 21 6v5q0 7-9 11-9-4-9-11V6Z', 'm8 12 3 3 5-6'),
  voucher: glyph('M2 5h20v5a2 2 0 0 0 0 4v5H2v-5a2 2 0 0 0 0-4Z', 'M15 6v2m0 3v2m0 3v2M7 12h4'),
  reroll: glyph('M3 10a9 9 0 0 1 16-4l2-2v6h-6l2-2M21 14a9 9 0 0 1-16 4l-2 2v-6h6l-2 2'),
  dice: glyph('M6 3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3V6q0-3 3-3Z', 'M7 7h.5M16 7h.5M12 12h.5M7 17h.5M16 17h.5'),
  curse: glyph('M7 21v-4a8 8 0 1 1 10 0v4Z', 'm7 10 3 2-3 1Zm10 0-3 2 3 1ZM10 19v2m4-2v2'),
  jammer: glyph('M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z', 'M7 8q-3 4 0 8m10-8q3 4 0 8M4 5q-5 7 0 14M20 5q5 7 0 14M4 3l16 18'),
  boss: glyph('M2 3l6 5 4-3 4 3 6-5-2 10-2 6-6 3-6-3-2-6Z', 'm7 12 3 2m7-2-3 2m-4 4 2-1 2 1'),
  crown: glyph('M2 6l6 5 4-8 4 8 6-5-3 14H5Z', 'M5 16h14'),
  trophy: glyph('M6 3h12v5q0 7-6 7T6 8Z M7 21l2-3h6l2 3Z', 'M6 5H2q0 7 6 7M18 5h4q0 7-6 7m-4 3v3'),
  medal1: medal('m10 14 2-2v6'),
  medal2: medal('M10 14a2 2 0 0 1 4 0l-4 4h4'),
  medal3: medal('M10 12h2a1.5 1.5 0 0 1 0 3h-1 1a1.5 1.5 0 0 1 0 3h-2'),
  lock: glyph('M4 10h16v11H4Z', 'M7 10V7a5 5 0 0 1 10 0v3m-5 4v3'),
  unlock: glyph('M4 10h16v11H4Z', 'M7 10V7a5 5 0 0 1 10 0m-5 7v3'),
  contract: glyph('M5 2h10l4 4v16H5Z', 'M14 2v5h5M8 10h6m-6 4h3m0 4 2-2 1 2 2-1'),
  flame: glyph('M12 2q1 5-5 10l-1-5Q-4 23 12 22 27 21 17 7l-1 4Z', 'M9 21q-1-3 3-7 4 4 3 7'),
  bolt: glyph('M14 2 4 14h7l-1 8 10-13h-7Z'),
  pause: glyph('M5 4h5v16H5ZM14 4h5v16h-5Z'),
  play: glyph('M6 3v18l15-9Z'),
  soundOn: glyph('M2 9h4l6-5v16l-6-5H2Z', 'M16 8q4 4 0 8m3-11q6 7 0 14'),
  soundOff: glyph('M2 9h4l6-5v16l-6-5H2Z', 'm16 9 6 6m0-6-6 6'),
  music: glyph('M8 6l12-3v4L8 10ZM8 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm12-3a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z', 'M8 9v9M20 6v9'),
  user: glyph('M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21a8 7 0 0 1 16 0Z'),
  save: glyph('M3 3h14l4 4v14H3Z', 'M7 3v6h9V3M7 21v-8h10v8'),
  trash: glyph('M5 6h14l-1 15H6Z', 'M3 6h18M9 6V3h6v3m-5 4v7m4-7v7'),
  share: glyph('M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM21 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z', 'm8 11 7-5m-7 7 7 5'),
  check: glyph('m3 12 3-3 4 4 9-9 3 3-12 13Z'),
  close: glyph('m5 3 7 7 7-7 2 2-7 7 7 7-2 2-7-7-7 7-2-2 7-7-7-7Z'),
  chevron: glyph('m7 4 3-2 10 10-10 10-3-2 8-8Z'),
  sparkle: glyph('M10 3Q11 12 19 13 11 14 10 22 9 14 2 13 9 12 10 3Z', 'M19 2v6m-3-3h6'),
  star: glyph('m12 2 3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z'),
  clock: glyph('M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z', 'M12 6v6l4 2'),
  target: glyph('M20 13a9 9 0 1 1-9-9M16 13a5 5 0 1 1-5-5', 'M11 13 21 3m-5 5V4l3-2v3h3l-2 3Z'),
  backpack: glyph('M4 21V10a8 6 0 0 1 16 0v11Z', 'M9 5V2h6v3M7 21v-8h10v8M9 9h6'),
  relic: glyph('M12 2 5 10l7 8 7-8ZM4 22l2-4h12l2 4Z', 'm9 10 3-4 3 4-3 4Z'),
  rock: glyph('M2 15 6 6l9-3 7 9-4 8H7Z', 'm6 6 6 4 3-7m-3 7-5 10m5-10 6 10'),
  mole: glyph('M3 19Q2 4 12 4t9 15Z', 'M2 20h20M8 10v1m8-1v1m-7 3 3 2 3-2Z'),
  chest: glyph('M2 20V9q0-5 5-5h10q5 0 5 5v11Z', 'M2 11h8m4 0h8M10 9h4v6h-4ZM6 5v15M18 5v15'),
  bag: glyph('M9 7 6 2h12l-3 5Q30 22 12 22T9 7Z', 'M8 7h8m-4 5v6m-3-3h6'),
  clover: glyph('M12 11C1 14 1 3 7 6c-2-6 8-6 5 5C9 0 20 0 18 6c6-2 6 8-6 5 12-3 12 8 6 6 2 6-9 6-6-6 3 12-7 12-5 6-6 2-6-9 5-6Z', 'M12 11q0 8-7 11'),
  potion: glyph('M9 3h6v6q13 12-3 12T9 9Z', 'M7 3h10M6 14q4-2 6 0t6 0'),
  book: glyph('M2 4q5-2 10 1 5-3 10-1v16q-5-2-10 1-5-3-10-1Z', 'M12 5v16M5 9l4 1m6 0 4-1'),
  polish: glyph('M2 13 6 8h7l5 5-8 9Z', 'M2 13h16M18 2v7m-3-4h7'),
  laser: glyph('M2 16 8 10l6 6-6 6Z', 'M11 13 21 3m-6 0h6v6'),
  hourglass: glyph('M5 3h14q0 6-6 9 6 3 6 9H5q0-6 6-9-6-3-6-9Z', 'M8 8h8M8 20l4-4 4 4'),
  vip: glyph('M3 6h18v14H3Z', 'm7 10 5 7 5-7M9 3h6'),
  crit: glyph('M12 2 15 8 22 5 18 12 22 18 15 16 12 22 9 16 2 19 6 12 2 5 9 8Z', 'M12 8v4m0 3v.3'),
  vault: glyph('M3 3h18v18H3Z', 'M16 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM11 7v5l4 2m-4-2-4 2M19 9v6'),
  gear: glyph('M9 2h6l1 3 4 1 2 4-2 2 2 3-3 4-3-1-1 4H9l-1-4-3 1-3-4 2-3-2-2 2-4 4-1Z', 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z'),
  restart: glyph('M3 4v7h7L7 8a7 7 0 1 1-1 8H3A10 10 0 1 0 5 6Z'),
  home: glyph('M2 11 12 2l10 9h-3v10h-5v-7h-4v7H5V11Z'),
}

export type IconName = keyof typeof artwork

export function svgIcon(name: IconName, className = ''): string {
  const classes = className.split(/\s+/).filter(token => /^[a-zA-Z_][\w-]*$/.test(token))
  const paths = Object.hasOwn(artwork, name) ? artwork[name] : artwork.sparkle
  return `<svg xmlns="http://www.w3.org/2000/svg" class="${['ui-icon', ...classes].join(' ')}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`
}

function mapper<T extends string>(icons: Record<T, IconName>): (id: T) => string {
  return id => svgIcon(icons[id])
}

export const perkIcon = mapper<PerkId>({
  laser_sight: 'laser', combo_master: 'bolt', magnet_claw: 'magnet', tnt_salvage: 'dynamite',
  turbo_winch: 'gear', wide_claw: 'pickaxe', time_hourglass: 'hourglass', golden_luck: 'clover',
  heavy_lifter: 'potion', fever_extend: 'flame', midas_touch: 'gold', frost_breaker: 'timeFreeze',
  bounty_hunter: 'target', shop_vip: 'vip', crit_hook: 'crit', interest_vault: 'vault',
  gold_mastery: 'crown', clockwork_overdrive: 'clock',
})
export const eventIcon = mapper<LevelEvent>({
  none: 'pickaxe', diamond_rush: 'diamond', mole_frenzy: 'mole', tnt_party: 'dynamite',
  golden_blitz: 'gold', treasure_bonus: 'bag', heavy_vein: 'rock', chest_vault: 'chest',
  magnetic_storm: 'magnet', fever_fiesta: 'flame', black_market: 'voucher',
})
export const minerIcon = mapper<MinerId>({
  veteran: 'pickaxe', demolitionist: 'dynamite', treasure_hunter: 'chest', flash_miner: 'bolt',
})
export const ultimateIcon = mapper<UltimateId>({
  time_freeze: 'timeFreeze', magnet_pulse: 'magnet', seismic_blast: 'seismic',
})
export const shopItemIcon = mapper<ShopItemId>({
  dynamite: 'dynamite', strength: 'potion', clover: 'clover', rock_book: 'book',
  diamond_polish: 'polish', combo_shield: 'shield', bounty_voucher: 'voucher',
})
export const relicIcon = mapper<RelicId>({
  dragon_drill: 'pickaxe', chrono_prism: 'hourglass', midas_crown: 'crown',
})
export const contractIcon = mapper<ContractId>({
  greed_pact: 'gold', glass_hook: 'diamond', hyper_swing: 'bolt', all_in_vault: 'vault',
})
export const synergyIcon = mapper<SynergyId>({
  electro_storm: 'bolt', eternal_fever: 'flame', chain_nuke: 'dynamite', midas_jackpot: 'crown',
})
export const bossIcon = mapper<BossKind>({ mole_king: 'mole', lava_core_boss: 'boss' })
