import { track } from './analytics'
import { MINERS, MINER_ORDER, ULTIMATES, type MinerId } from './config/miners'
import { ACHIEVEMENTS, ACHIEVEMENT_ORDER, isMinerUnlocked, type MetaProgress } from './engine/achievements'
import { copyTextToClipboard, formatShareText, type ShareCardInput } from './engine/shareCard'
import { minerIcon, svgIcon, ultimateIcon, type IconName } from './ui/icons'

export function escapeHtml(value: string | number): string {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

export function renderSelectedMinerBarHtml(selected: MinerId, meta: MetaProgress): string {
  const id = isMinerUnlocked(meta, selected) ? selected : 'veteran'
  const miner = MINERS[id]
  return `<div class="miner-bar">${minerIcon(id)}<strong>${escapeHtml(miner.name)}</strong>
    <small class="miner-tag">${escapeHtml(miner.perkTag)}</small>
    <button type="button" data-action="open-miners">切换</button></div>`
}

export function renderMinerPickerHtml(selected: MinerId, meta: MetaProgress): string {
  const cards = MINER_ORDER.map(id => {
    const miner = MINERS[id]
    const unlocked = isMinerUnlocked(meta, id)
    const active = unlocked && id === selected
    const detail = unlocked
      ? `<small>${escapeHtml(miner.perkTag)} · ${ultimateIcon(miner.ultimate)} ${escapeHtml(ULTIMATES[miner.ultimate].name)}</small>`
      : `<small class="unlock-hint">${svgIcon('lock', 'lock-badge')} ${escapeHtml(miner.unlockHint)}</small>`
    return `<button type="button" class="miner-card${active ? ' selected' : unlocked ? '' : ' locked'}"
      data-miner="${escapeHtml(id)}" aria-pressed="${active}"${unlocked ? '' : ' disabled'}>
      <strong>${minerIcon(id)} ${escapeHtml(miner.name)}</strong>
      ${detail}</button>`
  })
  return `<div class="miner-picker" role="group" aria-label="选择矿工">${cards.join('')}</div>`
}

const achievementIcons: Record<typeof ACHIEVEMENT_ORDER[number], IconName> = {
  blast_pro: 'dynamite', chest_hunter: 'chest', combo_six: 'bolt', fever_triple: 'flame',
  level_five: 'star', boss_slayer: 'boss', synergy_awaken: 'sparkle', contract_clear: 'contract',
}

export function renderAchievementsModalHtml(meta: MetaProgress): string {
  const stats = [
    ['引爆次数', meta.totalBlasts], ['开箱数', meta.totalChests], ['最高连击', meta.bestCombo],
    ['击败 Boss', meta.bossesDefeated], ['最高关', meta.bestLevel],
  ].map(([label, value]) => `<span>${escapeHtml(label)}<b>${escapeHtml(value)}</b></span>`)
  const miners = MINER_ORDER.map(id => {
    const unlocked = isMinerUnlocked(meta, id)
    return `<span class="miner-chip${unlocked ? ' unlocked' : ''}">${unlocked ? minerIcon(id) : svgIcon('lock')} ${escapeHtml(MINERS[id].name)}</span>`
  })
  const rows = ACHIEVEMENT_ORDER.map(id => {
    const achievement = ACHIEVEMENTS[id]
    const unlocked = meta.unlockedAchievements.includes(id)
    return `<li class="achievement-row${unlocked ? ' unlocked' : ''}">
      <span>${svgIcon(achievementIcons[id])}</span>
      <div>${escapeHtml(achievement.name)}<small>${escapeHtml(achievement.description)}</small></div>
      <strong>${unlocked ? '已解锁' : '未解锁'}</strong></li>`
  })
  return `<div class="achievements-panel">
    <div class="achievements-stats">${stats.join('')}</div>
    <div class="miner-chips">${miners.join('')}</div>
    <ul class="achievements-list">${rows.join('')}</ul></div>`
}

export function showAchievementToast(container: HTMLElement, title: string, detail: string, durationMs = 3000): void {
  container.querySelector(':scope > .meta-toast')?.remove()
  const toast = document.createElement('div')
  toast.className = 'meta-toast'
  toast.setAttribute('role', 'status')
  const heading = document.createElement('b')
  heading.innerHTML = svgIcon('trophy')
  heading.append(title)
  toast.append(heading, detail)
  container.append(toast)
  setTimeout(() => toast.remove(), durationMs)
}

// A rank refresh can replace the entire panel while a copy is pending.
let shareCopySeq = 0
let restoreShareLabel: (() => void) | undefined

export async function triggerShareCopy(input: ShareCardInput, buttonEl: HTMLButtonElement): Promise<boolean> {
  restoreShareLabel?.()
  const seq = ++shareCopySeq
  let copied = false
  try {
    copied = await copyTextToClipboard(formatShareText(input))
  } catch {
    // Clipboard permissions may change while a request is pending.
  }
  if (seq !== shareCopySeq) return copied
  if (copied) track('share_copy')
  if (!buttonEl.isConnected) return copied
  const label = [...buttonEl.childNodes]
  buttonEl.innerHTML = svgIcon(copied ? 'check' : 'close')
  buttonEl.append(copied ? '已复制！发群约战' : '复制失败，请手动截图')
  const restore = () => {
    if (seq !== shareCopySeq) return
    clearTimeout(timer)
    if (buttonEl.isConnected) buttonEl.replaceChildren(...label)
    restoreShareLabel = undefined
  }
  const timer = setTimeout(restore, 2000)
  restoreShareLabel = restore
  return copied
}
