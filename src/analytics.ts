type GameEvent =
  | 'game_start'
  | 'daily_start'
  | 'daily_complete'
  | 'daily_submit'
  | 'game_continue'
  | 'level_clear'
  | 'game_over'
  | 'cloud_login'
  | 'save_sync'
  | 'leaderboard_open'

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
