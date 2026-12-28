import { MINERS, MINER_ORDER, ULTIMATES, type MinerId } from './config/miners'
import { ACHIEVEMENTS, ACHIEVEMENT_ORDER, isMinerUnlocked, type MetaProgress } from './engine/achievements'
import { copyTextToClipboard, formatShareText, type ShareCardInput } from './engine/shareCard'

export function escapeHtml(value: string | number): string {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

export function renderMinerPickerHtml(selected: MinerId, meta: MetaProgress): string {
  const cards = MINER_ORDER.map(id => {
    const miner = MINERS[id]
    const unlocked = isMinerUnlocked(meta, id)
    const active = unlocked && id === selected
    const detail = unlocked ? `${miner.perkTag} · ${ULTIMATES[miner.ultimate].name}` : miner.unlockHint
    return `<button type="button" class="miner-card${active ? ' selected' : unlocked ? '' : ' locked'}"
      data-miner="${escapeHtml(id)}" aria-pressed="${active}"${unlocked ? '' : ' disabled'}>
      <strong>${unlocked ? escapeHtml(miner.icon) : '🔒'} ${escapeHtml(miner.name)}</strong>
      <small>${escapeHtml(detail)}</small></button>`
  })
  return `<div class="miner-picker" role="group" aria-label="选择矿工">${cards.join('')}</div>`
}

export function renderAchievementsModalHtml(meta: MetaProgress): string {
  const stats = [
    ['引爆次数', meta.totalBlasts], ['开箱数', meta.totalChests], ['最高连击', meta.bestCombo],
    ['击败 Boss', meta.bossesDefeated], ['最高关', meta.bestLevel],
  ].map(([label, value]) => `<span>${escapeHtml(label)}<b>${escapeHtml(value)}</b></span>`)
  const miners = MINER_ORDER.map(id => {
    const unlocked = isMinerUnlocked(meta, id)
    return `<span class="miner-chip${unlocked ? ' unlocked' : ''}">${unlocked ? '✓' : '🔒'} ${escapeHtml(MINERS[id].name)}</span>`
  })
  const rows = ACHIEVEMENT_ORDER.map(id => {
    const achievement = ACHIEVEMENTS[id]
    const unlocked = meta.unlockedAchievements.includes(id)
    return `<li class="achievement-row${unlocked ? ' unlocked' : ''}">
      <span>${escapeHtml(achievement.icon)}</span>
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
  heading.textContent = title
  toast.append(heading, detail)
  container.append(toast)
  setTimeout(() => toast.remove(), durationMs)
}

interface ShareFeedback {
  label: string
  timer?: ReturnType<typeof setTimeout>
}

const pendingShares = new WeakMap<HTMLButtonElement, ShareFeedback>()

export async function triggerShareCopy(input: ShareCardInput, buttonEl: HTMLButtonElement): Promise<boolean> {
  const previous = pendingShares.get(buttonEl)
  clearTimeout(previous?.timer)
  const request: ShareFeedback = { label: previous?.label ?? buttonEl.textContent ?? '' }
  pendingShares.set(buttonEl, request)
  let copied = false
  try {
    copied = await copyTextToClipboard(formatShareText(input))
  } catch {
    // Clipboard permissions may change while a request is pending.
  }
  if (pendingShares.get(buttonEl) !== request) return copied
  buttonEl.textContent = copied ? '已复制！发群约战' : '复制失败，请手动截图'
  request.timer = setTimeout(() => {
    buttonEl.textContent = request.label
    pendingShares.delete(buttonEl)
  }, 2000)
  return copied
}
