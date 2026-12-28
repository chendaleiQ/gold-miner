export const DEFAULT_SHARE_URL = 'https://gold-miner.opentunnel.asia/'

export interface ShareCardInput {
  mode: 'classic' | 'daily'
  day?: string | null
  level: number
  score: number
  rank?: number | null
  minerName?: string
  synergyNames?: string[]
  topPerks?: Array<{ name: string; count: number }>
  relicNames?: string[]
  bossesDefeated?: number
  url?: string
}

export function sanitizeShareText(raw: string): string {
  // Match contiguous numbers first so adjacent digits separated by spaces can't consume part of one.
  return raw.replace(/(?<!\d)(?:\+?86[ \t-]*)?1[3-9]\d{9}(?!\d)/g, '***')
    .replace(/(?<!\d)(?:\+?86[ \t-]*)?1[ \t-]*[3-9](?:[ \t-]*\d){9}(?!\d)/g, '***')
}

function clean(value?: string | null): string {
  return sanitizeShareText((value ?? '').trim().replace(/\s+/g, ' '))
}

function positive(value?: number | null): value is number {
  return Number.isSafeInteger(value) && (value ?? 0) > 0
}

export function formatShareText(input: ShareCardInput): string {
  const daily = input.mode === 'daily'
  const day = clean(input.day)
  const miner = clean(input.minerName)
  const score = positive(input.score) ? input.score.toLocaleString('en-US') : '0'
  const lines = [
    daily ? '⛏️ 黄金矿工 · 每日同种子无尽挑战' + (day ? `（北京时间 ${day}）` : '')
      : '⛏️ 黄金矿工 · 经典无尽',
    `挖到第 ${positive(input.level) ? input.level : 1} 关，赚了 $${score}！`,
  ]
  if (positive(input.rank)) lines.push(`${daily ? '今日榜' : '全服总榜'}第 ${input.rank} 名`)
  if (miner) lines.push(`矿工：${miner}`)
  const synergies = input.synergyNames?.map(clean).filter(Boolean).join('、')
  const relics = input.relicNames?.map(clean).filter(Boolean).join('、')
  const perks = input.topPerks?.flatMap(({ name, count }) => {
    const label = clean(name)
    return label && positive(count) ? [`${label} ×${count}`] : []
  }).join('、')
  if (synergies) lines.push(`已觉醒：${synergies}`)
  if (relics) lines.push(`遗物：${relics}`)
  if (positive(input.bossesDefeated)) lines.push(`击败 ${input.bossesDefeated} 个 Boss`)
  if (perks) lines.push(`强化：${perks}`)
  lines.push('谁能挖得更深？', clean(input.url) || DEFAULT_SHARE_URL)
  return sanitizeShareText(lines.join('\n'))
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // A browser may expose the clipboard API but deny access.
  }

  try {
    const field = document.createElement('textarea')
    field.value = text
    field.readOnly = true
    field.style.cssText = 'position:fixed;left:-9999px;opacity:0'
    document.body.appendChild(field)
    try {
      field.select()
      return document.execCommand('copy') === true
    } finally {
      field.remove()
    }
  } catch {
    return false
  }
}
