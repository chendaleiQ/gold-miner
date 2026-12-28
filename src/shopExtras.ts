import { RELIC_ORDER } from './config/bosses'
import { PERKS } from './config/perks'
import { SYNERGY_ORDER } from './config/synergies'
import type { PerkId } from './types/game'
import { perkIcon, relicIcon, svgIcon, synergyIcon } from './ui/icons'
import { escapeHtml } from './metaMenu'

export interface ShopPerkOfferView {
  id: string
  name: string
  icon: string
  desc: string
  price: number
  bought: boolean
  awakens?: string[]
}

function rerollButton(kind: 'shop' | 'perk', cost: number, money: number, rerollCount: number): string {
  const action = kind === 'shop' ? 'reroll-shop' : 'reroll-perks'
  const label = kind === 'shop' ? `${svgIcon('reroll')} 刷新商店` : `${svgIcon('dice')} 刷新天赋`
  const count = rerollCount > 0 ? `<small>已刷 ${escapeHtml(rerollCount)} 次</small>` : ''
  return `<button type="button" class="${kind}-reroll-btn" data-action="${action}"${money < cost ? ' disabled' : ''}>${label} ($${escapeHtml(cost)})${count}</button>`
}

export function renderShopRerollHtml(cost: number, money: number, rerollCount: number): string {
  return rerollButton('shop', cost, money, rerollCount)
}

export function renderShopPerkOfferHtml(offer: ShopPerkOfferView, money: number): string {
  const icon = Object.hasOwn(PERKS, offer.id) ? perkIcon(offer.id as PerkId) : escapeHtml(offer.icon)
  const names = !offer.bought && offer.awakens?.join('、')
  const state = offer.bought ? ' bought' : names ? ' will-awaken' : ''
  const disabled = offer.bought || money < offer.price
  return `<div class="shop-perk-card${state}">
    <strong class="shop-perk-head">${icon} ${escapeHtml(offer.name)}</strong>
    <small>${escapeHtml(offer.desc)}</small>
    ${names ? `<span class="awaken-tag">${svgIcon('bolt')} 即将觉醒：${escapeHtml(names)}</span>` : ''}
    <button type="button" class="shop-perk-buy" data-action="buy-shop-perk" data-shop-perk="${escapeHtml(offer.id)}"${disabled ? ' disabled' : ''}>${offer.bought ? '已购入' : `$${escapeHtml(offer.price)}`}</button>
  </div>`
}

export function renderPerkRerollHtml(cost: number, money: number, rerollCount: number, canReroll = true): string {
  if (!canReroll)
    return '<button type="button" class="perk-reroll-btn" data-action="reroll-perks" disabled>无可替换天赋</button>'
  return rerollButton('perk', cost, money, rerollCount)
}

export function renderStatusPillsHtml(opts: {
  jammerActive: boolean
  comboShieldCharges: number
  bountyVoucherActive: boolean
}): string {
  const pills = [
    opts.jammerActive ? `<span class="jammer-pill">${svgIcon('jammer')} 磁力干扰中</span>` : '',
    opts.comboShieldCharges > 0 ? `<span class="shield-pill">${svgIcon('shield')} 护盾 ×${escapeHtml(opts.comboShieldCharges)}</span>` : '',
    opts.bountyVoucherActive ? `<span class="voucher-pill">${svgIcon('voucher')} 赏金 +35%</span>` : '',
  ].join('')
  return pills ? `<div class="status-pills">${pills}</div>` : ''
}

// Only exact matches from our icon library can be inserted as markup.
const buildIcons = new Set([
  ...SYNERGY_ORDER.map(synergyIcon),
  ...RELIC_ORDER.map(relicIcon),
  ...(Object.keys(PERKS) as PerkId[]).map(perkIcon),
])

export function renderBuildDrawerHtml(opts: {
  open: boolean
  synergies: Array<{ icon: string; name: string; desc: string }>
  relics: Array<{ icon: string; name: string; count: number }>
  perks: Array<{ icon: string; name: string; count: number }>
}): string {
  const totalCount = opts.synergies.length + opts.relics.length + opts.perks.length
  const groups = (['synergies', 'relics', 'perks'] as const).map(kind => {
    const items = opts[kind]
    if (!items.length) return ''
    const css = { synergies: 'synergy-tags', relics: 'relic-tags', perks: 'perk-tags' }[kind]
    const chips = items.map(item => {
      const icon = buildIcons.has(item.icon) ? item.icon : escapeHtml(item.icon)
      const detail = 'desc' in item ? ` · ${escapeHtml(item.desc)}` : ` ×${escapeHtml(item.count)}`
      return `<span>${icon} ${escapeHtml(item.name)}${detail}</span>`
    })
    return `<div class="${css}">${chips.join('')}</div>`
  })
  return `<button type="button" class="build-drawer-toggle" data-action="toggle-build" aria-expanded="${opts.open}">当前构筑 (${totalCount}) ${svgIcon('chevron')}</button>
    <div class="build-drawer${opts.open ? ' open' : ''}"${opts.open ? '' : ' hidden'}>${groups.join('') || '<small>暂无构筑</small>'}</div>`
}
