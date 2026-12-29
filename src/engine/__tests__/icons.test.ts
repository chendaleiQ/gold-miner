// @vitest-environment happy-dom
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { LEVEL_EVENTS } from '../../config/biomes'
import { BOSSES, RELICS } from '../../config/bosses'
import { CONTRACTS } from '../../config/contracts'
import { SHOP_ITEMS } from '../../config/items'
import { MINERS, ULTIMATES } from '../../config/miners'
import { PERKS } from '../../config/perks'
import { SYNERGIES } from '../../config/synergies'
import { GAME_ICON_PATHS, ICON_NAME_SLUGS, type GameIconSlug } from '../../ui/gameIconsData'
import {
  bossIcon, contractIcon, eventIcon, minerIcon, perkIcon, relicIcon, shopItemIcon,
  svgIcon, synergyIcon, ultimateIcon, type IconName,
} from '../../ui/icons'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../../..')
const GAME_ICONS_JSON_PATH = path.join(ROOT, 'node_modules/@iconify-json/game-icons/icons.json')
const gameIconsCatalogue = JSON.parse(fs.readFileSync(GAME_ICONS_JSON_PATH, 'utf8')) as {
  width?: number
  height?: number
  icons: Record<string, { body: string; width?: number; height?: number }>
}

const names = [
  'pickaxe', 'gold', 'diamond', 'mythril', 'dynamite', 'ultimate', 'timeFreeze', 'magnet',
  'seismic', 'shield', 'voucher', 'reroll', 'dice', 'curse', 'jammer', 'boss', 'crown',
  'trophy', 'medal1', 'medal2', 'medal3', 'lock', 'unlock', 'contract', 'flame', 'bolt',
  'pause', 'play', 'soundOn', 'soundOff', 'music', 'user', 'save', 'trash', 'share',
  'check', 'close', 'chevron', 'sparkle', 'star', 'clock', 'target', 'backpack', 'relic',
  'rock', 'mole', 'chest', 'bag', 'clover', 'potion', 'book', 'polish', 'laser', 'hourglass',
  'vip', 'crit', 'vault', 'gear', 'restart', 'home',
] as const satisfies readonly IconName[]

const knownBodies = new Set<string>(Object.values(GAME_ICON_PATHS).map(entry => entry.body))
const bgRectPattern = /M0\s+0h512v512|<rect[^>]*width="512"[^>]*height="512"/i

function validate(markup: string) {
  expect(markup).toMatch(/^<svg .*viewBox="0 0 \d+ \d+".*fill="currentColor".*aria-hidden="true".+<\/svg>$/)
  expect(markup).not.toMatch(/[\p{Extended_Pictographic}\p{Emoji_Presentation}\uFE0F\u20E3]/u)
  expect(markup).not.toMatch(bgRectPattern)
  const wrapper = document.createElement('div')
  wrapper.innerHTML = markup
  expect(wrapper.childElementCount).toBe(1)
  const svg = wrapper.querySelector('svg.ui-icon[focusable="false"]')!
  expect(svg).toBeTruthy()
  expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg')
  expect(svg.getAttribute('aria-hidden')).toBe('true')
  expect(svg.getAttribute('fill')).toBe('currentColor')
  expect(svg.getAttribute('viewBox')).toBe('0 0 512 512')
  expect(svg.childElementCount).toBeGreaterThan(0)
  const rawBody = markup.slice(markup.indexOf('>') + 1, -'</svg>'.length)
  expect(knownBodies.has(rawBody)).toBe(true)
}

function collectSourceFiles(dir: string): string[] {
  const results: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full))
    } else if (/\.(?:ts|tsx|js|mjs)$/.test(entry.name)) {
      results.push(full)
    }
  }
  return results
}

describe('game-icons extracted dataset', () => {
  it('matches actual keys and bodies in @iconify-json/game-icons with no hand-drawn drift', () => {
    const defaultW = gameIconsCatalogue.width ?? 512
    const defaultH = gameIconsCatalogue.height ?? 512

    for (const [slug, entry] of Object.entries(GAME_ICON_PATHS)) {
      const upstream = gameIconsCatalogue.icons[slug]
      expect(upstream, `missing upstream slug: ${slug}`).toBeDefined()
      expect(entry.body).toBe(upstream.body)
      expect(entry.width).toBe(upstream.width ?? defaultW)
      expect(entry.height).toBe(upstream.height ?? defaultH)
      expect(entry.body).not.toMatch(bgRectPattern)
    }
  })

  it('maps every IconName to an extracted slug in GAME_ICON_PATHS and upstream icons.json', () => {
    for (const name of names) {
      const slug: GameIconSlug = ICON_NAME_SLUGS[name]
      expect(Object.hasOwn(GAME_ICON_PATHS, slug)).toBe(true)
      expect(Object.hasOwn(gameIconsCatalogue.icons, slug)).toBe(true)
    }
  })

  it('leaves no lucide imports or full game-icons JSON imports anywhere in src/', () => {
    const srcFiles = collectSourceFiles(path.join(ROOT, 'src'))
    for (const file of srcFiles) {
      if (file === fileURLToPath(import.meta.url)) continue
      const content = fs.readFileSync(file, 'utf8')
      expect(content, `unexpected lucide import in ${path.relative(ROOT, file)}`).not.toMatch(
        /\bfrom\s+['"]lucide['"]|\bimport\s+['"]lucide['"]/,
      )
      expect(content, `unexpected full icons.json import in ${path.relative(ROOT, file)}`).not.toMatch(
        /@iconify-json\/game-icons\/icons\.json/,
      )
    }
  })
})

describe('inline UI icons', () => {
  it('covers the full icon union', () => {
    const missing: Record<Exclude<IconName, typeof names[number]>, never> = {}
    expect(missing).toEqual({})
    expect(new Set(names.map(name => svgIcon(name))).size).toBe(60)
  })
  it.each(names)('%s renders an accessible decorative SVG', name => validate(svgIcon(name)))
  it('only accepts plain class tokens', () => {
    const markup = svgIcon('gold', 'ui-icon-sm a" onclick="bad() <script> _test-2')
    expect(markup).toContain('class="ui-icon ui-icon-sm _test-2"')
    expect(markup).not.toMatch(/onclick|script/)
  })
})

const allDomainIcons: string[] = []

function domain<T extends string>(label: string, ids: T[], count: number, icon: (id: T) => string) {
  allDomainIcons.push(...ids.map(icon))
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

it('distinguishes all 56 game choices across the nine groups', () => {
  expect(new Set(allDomainIcons).size).toBe(56)
})
