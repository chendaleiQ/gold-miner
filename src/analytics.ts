export const GAME_EVENTS = [
  'game_start',
  'game_continue',
  'level_clear',
  'game_over',
  'cloud_login',
  'save_sync',
  'leaderboard_open',
  'daily_start',
  'daily_level_clear',
  'daily_checkpoint',
  'daily_complete',
  'daily_submit',
  'daily_leaderboard_open',
  'miner_select',
  'perk_pick',
  'shop_perk_buy',
  'relic_pick',
  'boss_defeat',
  'contract_sign',
  'contract_clear',
  'shop_reroll',
  'perk_reroll',
  'ultimate_cast',
  'share_copy',
] as const

export type GameEvent = (typeof GAME_EVENTS)[number]

// Only the shared, opt-out aware script can send these fixed names to the collector.
export function track(event: GameEvent) {
  try {
    window.dispatchEvent(new CustomEvent('site:metric', { detail: event }))
  } catch {
    // Tracking is optional, including offline and in embedded browsers.
  }
}

export function loadAnalytics() {
  if (typeof window === 'undefined' || window.location.hostname !== 'gold-miner.opentunnel.asia') return
  try {
    if (document.querySelector('script[src="/_visit.js"]')) return
    const script = document.createElement('script')
    script.src = '/_visit.js'
    script.onerror = () => {}
    document.head.appendChild(script)
  } catch {
    // The game can run even when script injection is blocked.
  }
}

loadAnalytics()
