import { svgIcon, type IconName } from './ui/icons'
import {
  SLOT_IDS,
  getMostRecentSlot,
  type SaveSlotSnapshot,
  type SaveStore,
} from './engine/saveSlots'
import type { PlayerUpgrades } from './types/game'

const boostLabels = {
  strength: '大力',
  clover: '幸运草',
  rock_book: '石头书',
  diamond_polish: '钻石水',
} as const

export function boostTags(upgrades: PlayerUpgrades) {
  return (Object.keys(boostLabels) as (keyof PlayerUpgrades)[])
    .filter((id) => upgrades[id])
    .map((id) => `<i>${boostLabels[id]}</i>`)
    .join('')
}

const money = (n: number) => '$' + n.toLocaleString('en-US')

export function preferredSlot(store: SaveStore) {
  return (store.activeSlotId && store.slots[store.activeSlotId]) || getMostRecentSlot(store)
}

export function titleActions(store: SaveStore) {
  const slot = preferredSlot(store)
  if (!slot) return `<button class="primary start" data-action="start">${svgIcon('play')}开始挖矿</button>`
  const count = SLOT_IDS.filter((id) => store.slots[id]).length
  return `<div class="title-actions">
    <button class="primary" data-action="continue">${svgIcon('play')}继续游戏
      <small>存档 ${slot.slotId}（第 ${slot.level} 关 · ${money(slot.score)}）</small>
    </button>
    <button data-action="saves">存档管理 (${count}/3)</button>
    <button data-action="start">开始新游戏</button>
  </div>`
}

function saveTime(timestamp: number) {
  const minutes = Math.floor((Date.now() - timestamp) / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return minutes + ' 分钟前'
  const date = new Date(timestamp)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function status(slot: SaveSlotSnapshot) {
  if (slot.phase === 'perkPick') return '选择天赋'
  if (slot.phase === 'shop') return '矿工商店'
  if (slot.phase === 'levelClear') return '过关结算'
  if (slot.resumePhase === 'levelIntro') return '准备开场'
  return `矿井中 · 剩 ${Math.ceil(slot.timeRemaining)}s`
}

export type MenuMode = 'manage' | 'checkpoint' | 'overwrite'
export function slotCards(store: SaveStore, mode: MenuMode, pending: string) {
  return SLOT_IDS.map((id) => {
    const slot = store.slots[id]
    const current = id === store.activeSlotId
    const action = (op: string, icon: IconName, label: string, confirm = '') => {
      const armed = pending === op + id
      const style = armed ? 'confirm btn-danger' : op === 'delete' ? 'btn-ghost' : 'btn-secondary'
      return `<button data-slot="${id}" data-op="${op}" class="${style}">${svgIcon(armed ? 'check' : icon, 'ui-icon-sm')}${armed ? confirm : label}</button>`
    }
    const details = slot
      ? `
      <div class="slot-score num">第 ${slot.level} 关 · ${money(slot.score)} / ${money(slot.targetScore)} <span>${svgIcon('dynamite', 'ui-icon-sm')} ×${slot.dynamiteCount}</span></div>
      <div class="slot-stats"><span class="num">${status(slot)}</span> ${boostTags(slot.upgrades)}</div>`
      : ''
    const actions =
      mode === 'overwrite'
        ? action('new', 'restart', '在此开始新游戏', '确认覆盖？')
        : [
            slot ? action('load', 'play', '读取') : '',
            mode === 'checkpoint'
              ? action('save', slot ? 'restart' : 'save', slot ? '覆盖保存' : '存入此位', '确认覆盖？')
              : '',
            slot ? action('delete', 'trash', '删除', '确认删除？') : '',
          ].join('')
    const confirming = ['new', 'save', 'delete'].some(op => pending === op + id)
    const warning = confirming ? '<span role="alert">再次点击确认，操作不可撤销</span>' : ''
    return `<article class="slot-card${slot ? '' : ' empty'}${current ? ' current' : ''}" data-id="${id}">
      <div class="slot-heading">存档 ${id} ${current ? '<span>当前</span>' : ''}
        <small class="num">${slot ? saveTime(slot.savedAt) : '空存档位'}</small></div>
      ${details}${actions ? `<div class="slot-actions${confirming ? ' slot-confirm' : ''}">${warning}${actions}</div>` : ''}
    </article>`
  }).join('')
}

// The same button must be tapped twice while the same pause menu stays open.
export function restartConfirmation(onChange: (armed: boolean) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  function cancel() {
    if (timer === undefined) return
    clearTimeout(timer)
    timer = undefined
    onChange(false)
  }
  return {
    cancel,
    confirm() {
      if (timer !== undefined) {
        cancel()
        return true
      }
      timer = setTimeout(cancel, 3000)
      onChange(true)
      return false
    },
  }
}
