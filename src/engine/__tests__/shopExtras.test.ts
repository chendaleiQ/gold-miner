import { describe, expect, it } from 'vitest'
import {
  renderPerkRerollHtml,
  renderShopPerkOfferHtml,
  renderShopRerollHtml,
  renderStatusPillsHtml,
  type ShopPerkOfferView,
} from '../../shopExtras'

describe('rerolls', () => {
  it('disables perk refresh when all remaining choices are shown', () => {
    expect(renderPerkRerollHtml(70, 100, 0, false)).toContain('disabled>无可替换天赋')
  })

  it.each([
    ['shop-reroll-btn', 'reroll-shop', '🔄 刷新商店', renderShopRerollHtml],
    ['perk-reroll-btn', 'reroll-perks', '🎲 刷新天赋', renderPerkRerollHtml],
  ] as const)('%s shows cost and previous rolls and checks the balance', (css, action, label, render) => {
    const enough = render(70, 70, 0)
    expect(enough).toContain(`<button type="button" class="${css}" data-action="${action}">${label} ($70)`)
    expect(enough).not.toContain('<small>')
    const short = render(70, 69, 2)
    expect(short).toContain(' disabled>')
    expect(short).toContain('<small>已刷 2 次</small>')
  })
})

describe('shop perk', () => {
  const offer: ShopPerkOfferView = {
    id: 'power', name: '大力士', icon: '💪', desc: '拉得更快', price: 150, bought: false,
  }

  it('allows exact payment and disables unaffordable purchases', () => {
    const html = renderShopPerkOfferHtml({ ...offer, awakens: [] }, 150)
    expect(html).toContain('class="shop-perk-card"')
    expect(html).toContain('💪 大力士')
    expect(html).toContain('拉得更快')
    expect(html).toContain('data-action="buy-shop-perk" data-shop-perk="power">$150</button>')
    expect(html).not.toContain('awaken-tag')
    expect(renderShopPerkOfferHtml(offer, 149)).toContain(' disabled>$150</button>')
  })

  it('shows all upcoming synergies until bought, then prevents repurchase', () => {
    const special = { ...offer, awakens: ['巨力', '快手'] }
    const html = renderShopPerkOfferHtml(special, 200)
    expect(html).toContain('shop-perk-card will-awaken')
    expect(html).toContain('class="awaken-tag">⚡ 即将觉醒：巨力、快手')
    const bought = renderShopPerkOfferHtml({ ...special, bought: true }, 200)
    expect(bought).toContain('class="shop-perk-card bought"')
    expect(bought).toContain(' disabled>已购入</button>')
    expect(bought).not.toContain('awaken')
  })

  it('escapes both attribute and text values', () => {
    const payload = `"><img src=x onerror='x'>&`
    const html = renderShopPerkOfferHtml({
      ...offer, id: payload, name: payload, icon: payload, desc: payload, awakens: [payload],
    }, 200)
    expect(html).not.toContain('<img')
    expect(html.split('&quot;&gt;&lt;img src=x onerror=&#39;x&#39;&gt;&amp;')).toHaveLength(6)
  })
})

describe('status pills', () => {
  const inactive = { jammerActive: false, comboShieldCharges: 0, bountyVoucherActive: false }

  it('omits the wrapper when inactive and only shows active effects', () => {
    expect(renderStatusPillsHtml(inactive)).toBe('')
    expect(renderStatusPillsHtml({ ...inactive, comboShieldCharges: 2 })).toBe(
      '<div class="status-pills-26"><span class="shield-pill">🛡️ 护盾 ×2</span></div>',
    )
  })

  it('shows warnings and bonuses together', () => {
    const html = renderStatusPillsHtml({ jammerActive: true, comboShieldCharges: 1, bountyVoucherActive: true })
    expect(html).toContain('class="jammer-pill">⚡ 磁力干扰中')
    expect(html).toContain('class="shield-pill">🛡️ 护盾 ×1')
    expect(html).toContain('class="voucher-pill">🎟️ 赏金 +35%')
  })
})
