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
  const label = kind === 'shop' ? '🔄 刷新商店' : '🎲 刷新天赋'
  const count = rerollCount > 0 ? `<small>已刷 ${escapeHtml(rerollCount)} 次</small>` : ''
  return `<button type="button" class="${kind}-reroll-btn" data-action="${action}"${money < cost ? ' disabled' : ''}>${label} ($${escapeHtml(cost)})${count}</button>`
}

export function renderShopRerollHtml(cost: number, money: number, rerollCount: number): string {
  return rerollButton('shop', cost, money, rerollCount)
}

export function renderShopPerkOfferHtml(offer: ShopPerkOfferView, money: number): string {
  const names = !offer.bought && offer.awakens?.join('、')
  const state = offer.bought ? ' bought' : names ? ' will-awaken' : ''
  const disabled = offer.bought || money < offer.price
  return `<div class="shop-perk-card${state}">
    <strong class="shop-perk-head">${escapeHtml(offer.icon)} ${escapeHtml(offer.name)}</strong>
    <small>${escapeHtml(offer.desc)}</small>
    ${names ? `<span class="awaken-tag">⚡ 即将觉醒：${escapeHtml(names)}</span>` : ''}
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
    opts.jammerActive ? '<span class="jammer-pill">⚡ 磁力干扰中</span>' : '',
    opts.comboShieldCharges > 0 ? `<span class="shield-pill">🛡️ 护盾 ×${escapeHtml(opts.comboShieldCharges)}</span>` : '',
    opts.bountyVoucherActive ? '<span class="voucher-pill">🎟️ 赏金 +35%</span>' : '',
  ].join('')
  return pills ? `<div class="status-pills-26">${pills}</div>` : ''
}
