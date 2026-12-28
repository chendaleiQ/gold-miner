// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { LEVEL_EVENTS } from '../../config/biomes'
import { BOSSES, RELICS } from '../../config/bosses'
import { CONTRACTS } from '../../config/contracts'
import { SHOP_ITEMS } from '../../config/items'
import { MINERS, ULTIMATES } from '../../config/miners'
import { PERKS } from '../../config/perks'
import { SYNERGIES } from '../../config/synergies'
import {
  bossIcon, contractIcon, eventIcon, minerIcon, perkIcon, relicIcon, shopItemIcon,
  svgIcon, synergyIcon, ultimateIcon, type IconName,
} from '../../ui/icons'

const names = [
  'pickaxe', 'gold', 'diamond', 'mythril', 'dynamite', 'ultimate', 'timeFreeze', 'magnet',
  'seismic', 'shield', 'voucher', 'reroll', 'dice', 'curse', 'jammer', 'boss', 'crown',
  'trophy', 'medal1', 'medal2', 'medal3', 'lock', 'unlock', 'contract', 'flame', 'bolt',
  'pause', 'play', 'soundOn', 'soundOff', 'music', 'user', 'save', 'trash', 'share',
  'check', 'close', 'chevron', 'sparkle', 'star', 'clock', 'target', 'backpack', 'relic',
  'rock', 'mole', 'chest', 'bag', 'clover', 'potion', 'book', 'polish', 'laser', 'hourglass',
  'vip', 'crit', 'vault', 'gear', 'restart', 'home',
] as const satisfies readonly IconName[]

function validate(markup: string) {
  expect(markup).toMatch(/^<svg .*viewBox="0 0 24 24".*aria-hidden="true".+<\/svg>$/)
  expect(markup).not.toMatch(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u20E3]/u)
  const wrapper = document.createElement('div')
  wrapper.innerHTML = markup
  expect(wrapper.childElementCount).toBe(1)
  const svg = wrapper.querySelector('svg.ui-icon[focusable="false"]')!
  expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg')
  expect(svg.querySelector('path')?.getAttribute('d')).toMatch(/^M/i)
}

describe('inline UI icons', () => {
  it('covers the full icon union', () => {
    const missing: Record<Exclude<IconName, typeof names[number]>, never> = {}
    expect(missing).toEqual({})
    expect(new Set(names).size).toBe(60)
  })
  it.each(names)('%s renders an accessible decorative SVG', name => validate(svgIcon(name)))
  it('only accepts plain class tokens', () => {
    const markup = svgIcon('gold', 'ui-icon-sm a" onclick="bad() <script> _test-2')
    expect(markup).toContain('class="ui-icon ui-icon-sm _test-2"')
    expect(markup).not.toMatch(/onclick|script/)
  })
})

function domain<T extends string>(label: string, ids: T[], count: number, icon: (id: T) => string) {
  describe(label, () => {
    it('covers every configured ID', () => expect(new Set(ids).size).toBe(count))
    for (const id of ids) it(id, () => validate(icon(id)))
  })
}

function keys<T extends string>(entries: Record<T, unknown>) {
  return Object.keys(entries) as T[]
}

domain('perks', keys(PERKS), 18, perkIcon)
domain('events', keys(LEVEL_EVENTS), 11, eventIcon)
domain('miners', keys(MINERS), 4, minerIcon)
domain('ultimates', keys(ULTIMATES), 3, ultimateIcon)
domain('shop', SHOP_ITEMS.map(item => item.id), 7, shopItemIcon)
domain('relics', keys(RELICS), 3, relicIcon)
domain('contracts', keys(CONTRACTS), 4, contractIcon)
domain('synergies', keys(SYNERGIES), 4, synergyIcon)
domain('bosses', keys(BOSSES), 2, bossIcon)
