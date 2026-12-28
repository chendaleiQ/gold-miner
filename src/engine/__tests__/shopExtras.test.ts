import { describe, expect, it } from 'vitest'
import { perkIcon, relicIcon, svgIcon, synergyIcon } from '../../ui/icons'
import {
  renderBuildDrawerHtml,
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
    ['shop-reroll-btn', 'reroll-shop', `${svgIcon('reroll')} 刷新商店`, renderShopRerollHtml],
    ['perk-reroll-btn', 'reroll-perks', `${svgIcon('dice')} 刷新天赋`, renderPerkRerollHtml],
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
    id: 'heavy_lifter', name: '大力士', icon: '<svg onload="bad()">', desc: '拉得更快', price: 150, bought: false,
  }

  it('allows exact payment and disables unaffordable purchases', () => {
    const html = renderShopPerkOfferHtml({ ...offer, awakens: [] }, 150)
    expect(html).toContain('class="shop-perk-card"')
    expect(html).toContain(`${perkIcon('heavy_lifter')} 大力士`)
    expect(html).not.toContain('onload')
    expect(html).toContain('拉得更快')
    expect(html).toContain('data-action="buy-shop-perk" data-shop-perk="heavy_lifter">$150</button>')
    expect(html).not.toContain('awaken-tag')
    expect(renderShopPerkOfferHtml(offer, 149)).toContain(' disabled>$150</button>')
  })

  it('shows all upcoming synergies until bought, then prevents repurchase', () => {
    const special = { ...offer, awakens: ['巨力', '快手'] }
    const html = renderShopPerkOfferHtml(special, 200)
    expect(html).toContain('shop-perk-card will-awaken')
    expect(html).toContain(`class="awaken-tag">${svgIcon('bolt')} 即将觉醒：巨力、快手`)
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
      `<div class="status-pills"><span class="shield-pill">${svgIcon('shield')} 护盾 ×2</span></div>`,
    )
  })

  it('shows warnings and bonuses together', () => {
    const html = renderStatusPillsHtml({ jammerActive: true, comboShieldCharges: 1, bountyVoucherActive: true })
    expect(html).toContain(`class="jammer-pill">${svgIcon('jammer')} 磁力干扰中`)
    expect(html).toContain(`class="shield-pill">${svgIcon('shield')} 护盾 ×1`)
    expect(html).toContain(`class="voucher-pill">${svgIcon('voucher')} 赏金 +35%`)
  })
})

describe('build drawer', () => {
  const items = {
    synergies: [{ icon: synergyIcon('electro_storm'), name: '风暴', desc: '增益' }],
    relics: [{ icon: relicIcon('dragon_drill'), name: '钻头', count: 1 }],
    perks: [{ icon: perkIcon('heavy_lifter'), name: '大力士', count: 3 }],
  }

  it.each([true, false])('keeps the toggle and drawer visibility in sync (%s)', open => {
    const html = renderBuildDrawerHtml({ ...items, open })
    expect(html).toContain(`class="build-drawer-toggle" data-action="toggle-build" aria-expanded="${open}">当前构筑 (3) ${svgIcon('chevron')}`)
    expect(html).toContain(open ? '<div class="build-drawer open">' : '<div class="build-drawer" hidden>')
    expect(html).toContain(`class="synergy-tags"><span>${items.synergies[0].icon} 风暴 · 增益`)
    expect(html).toContain(`class="relic-tags"><span>${items.relics[0].icon} 钻头 ×1`)
    expect(html).toContain(`class="perk-tags"><span>${items.perks[0].icon} 大力士 ×3`)
  })

  it('escapes forged SVG, names and descriptions', () => {
    const payload = '<svg onload="bad()">'
    const html = renderBuildDrawerHtml({
      open: true, synergies: [{ icon: payload, name: payload, desc: payload }], relics: [], perks: [],
    })
    expect(html).not.toContain(payload)
    expect(html.split('&lt;svg onload=&quot;bad()&quot;&gt;')).toHaveLength(4)
  })
})
