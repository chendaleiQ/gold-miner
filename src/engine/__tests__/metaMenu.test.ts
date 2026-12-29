// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as analytics from '../../analytics'
import { MINERS, MINER_ORDER, ULTIMATES } from '../../config/miners'
import { ACHIEVEMENTS, ACHIEVEMENT_ORDER, defaultMeta } from '../achievements'
import { svgIcon } from '../../ui/icons'
import * as share from '../shareCard'
import {
  escapeHtml, renderAchievementsModalHtml, renderMinerPickerHtml, renderSelectedMinerBarHtml, showAchievementToast, triggerShareCopy,
} from '../../metaMenu'

afterEach(() => {
  document.body.replaceChildren()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function render(html: string) {
  const root = document.createElement('div')
  root.innerHTML = html
  return root
}

it('配置文案在标题属性和正文中均按纯文本显示', () => {
  const label = '" data-injected="1"><img src=x>&'
  const root = render(`<span title="${escapeHtml(label)}">${escapeHtml(label)}</span>`)
  expect(root.querySelector('img, [data-injected]')).toBeNull()
  expect(root.querySelector('span')?.title).toBe(label)
  expect(root.textContent).toBe(label)
})

describe('miner picker', () => {
  it('shows the selected miner and falls back to the veteran for locked selections', () => {
    const meta = defaultMeta()
    expect(renderSelectedMinerBarHtml('flash_miner', meta)).toContain(MINERS.veteran.name)
    meta.unlockedMiners.push('flash_miner')
    const root = render(renderSelectedMinerBarHtml('flash_miner', meta))
    expect(root.querySelector('.miner-bar > svg.ui-icon')).toBeTruthy()
    expect(root.querySelector('strong')?.textContent).toBe(MINERS.flash_miner.name)
    expect(root.querySelector('.miner-tag')?.textContent).toBe(MINERS.flash_miner.perkTag)
    expect(root.querySelector('button[data-action="open-miners"]')?.textContent).toBe('切换')
  })

  it('selects only available miners and explains locked ones', () => {
    const meta = defaultMeta()
    meta.unlockedMiners.push('flash_miner')
    const root = render(renderMinerPickerHtml('flash_miner', meta))
    const cards = [...root.querySelectorAll<HTMLButtonElement>('.miner-card')]
    expect(cards.map(card => card.dataset.miner)).toEqual(MINER_ORDER)
    expect(root.querySelectorAll('.selected[aria-pressed="true"]')).toHaveLength(1)
    expect(cards[3].classList.contains('selected')).toBe(true)
    expect(cards[3].textContent).toContain(MINERS.flash_miner.perkTag)
    expect(cards[3].textContent).toContain(ULTIMATES.time_freeze.name)
    expect(cards[1].matches('.locked:disabled')).toBe(true)
    expect(cards[1].querySelector('.unlock-hint svg.lock-badge')).toBeTruthy()
    expect(cards[3].querySelectorAll('svg.ui-icon')).toHaveLength(2)
    expect(cards[1].textContent).toContain(MINERS.demolitionist.unlockHint)
    expect(render(renderMinerPickerHtml('demolitionist', meta)).querySelector('[aria-pressed="true"]')).toBeNull()
  })

  it('renders unsafe configuration strings as literal text', () => {
    const unsafe = `<img src="x" onerror='run()'> &`
    vi.spyOn(MINERS, 'veteran', 'get').mockReturnValue({ ...MINERS.veteran, name: unsafe })
    const root = render(renderMinerPickerHtml('veteran', defaultMeta()) + renderSelectedMinerBarHtml('veteran', defaultMeta()))
    expect(root.querySelector('.miner-bar strong')?.textContent).toBe(unsafe)
    expect(root.querySelector('img')).toBeNull()
    expect(root.textContent).toContain(unsafe)
  })
})

it('renders five lifetime stats, four miners and eight ordered achievement rows', () => {
  const meta = defaultMeta()
  Object.assign(meta, { totalBlasts: 15, totalChests: 2, bestCombo: 3, bossesDefeated: 0, bestLevel: 4 })
  meta.unlockedAchievements.push('blast_pro')
  const root = render(renderAchievementsModalHtml(meta))
  expect([...root.querySelectorAll('.achievements-stats span')].map(el => el.textContent))
    .toEqual(['引爆次数15', '开箱数2', '最高连击3', '击败 Boss0', '最高关4'])
  expect(root.querySelectorAll('.miner-chip')).toHaveLength(4)
  expect(root.querySelectorAll('.miner-chip.unlocked')).toHaveLength(1)
  const rows = root.querySelectorAll('.achievement-row')
  expect(rows).toHaveLength(8)
  expect(root.querySelectorAll('.achievement-row svg.ui-icon')).toHaveLength(8)
  expect(root.querySelectorAll('.miner-chip svg.ui-icon')).toHaveLength(4)
  ACHIEVEMENT_ORDER.forEach((id, i) => {
    expect(rows[i].textContent).toContain(ACHIEVEMENTS[id].name)
    expect(rows[i].textContent).toContain(i === 0 ? '已解锁' : '未解锁')
  })
})

it('replaces toasts safely and removes each on its own deadline', () => {
  vi.useFakeTimers()
  const root = document.createElement('div')
  showAchievementToast(root, '<img>', '<script>', 200)
  expect(root.querySelector('.meta-toast svg.ui-icon')).toBeTruthy()
  expect(root.querySelector('.meta-toast')?.textContent).toBe('<img><script>')
  expect(root.querySelector('img, script')).toBeNull()
  showAchievementToast(root, '成就', '爆破专家')
  expect(root.children).toHaveLength(1)
  vi.advanceTimersByTime(2999)
  expect(root.textContent).toContain('爆破专家')
  vi.advanceTimersByTime(1)
  expect(root.children).toHaveLength(0)
})

describe('share feedback', () => {
  const input = { mode: 'classic', level: 5, score: 500 } as const
  function setup() {
    vi.useFakeTimers()
    const button = document.createElement('button')
    button.innerHTML = svgIcon('share') + '分享战绩'
    document.body.append(button)
    const copy = vi.spyOn(share, 'copyTextToClipboard')
    const track = vi.spyOn(analytics, 'track')
    return { button, copy, track }
  }

  it.each([true, false])('shows the result and restores the label (%s)', async result => {
    const { button, copy, track } = setup()
    const originalIcon = button.firstChild
    copy.mockResolvedValue(result)
    expect(await triggerShareCopy(input, button)).toBe(result)
    expect(copy).toHaveBeenCalledWith(share.formatShareText(input))
    expect(track.mock.calls).toEqual(result ? [['share_copy']] : [])
    expect(button.textContent).toBe(result ? '已复制！发群约战' : '复制失败，请手动截图')
    expect(button.querySelector('svg.ui-icon')).toBeTruthy()
    vi.advanceTimersByTime(2000)
    expect(button.firstChild).toBe(originalIcon)
    expect(button.textContent).toBe('分享战绩')
  })

  it('restarts the feedback timer on a second click', async () => {
    const { button, copy } = setup()
    copy.mockResolvedValue(true)
    await triggerShareCopy(input, button)
    vi.advanceTimersByTime(500)
    await triggerShareCopy(input, button)
    vi.advanceTimersByTime(1500)
    expect(button.textContent).toBe('已复制！发群约战')
    vi.advanceTimersByTime(500)
    expect(button.textContent).toBe('分享战绩')
  })

  it('counts a completed copy without mutating a detached button', async () => {
    const { button, copy, track } = setup()
    copy.mockResolvedValue(true)
    const pending = triggerShareCopy(input, button)
    button.remove()
    await pending
    expect(track.mock.calls).toEqual([['share_copy']])
    expect(button.textContent).toBe('分享战绩')
  })

  it.each([true, false])('only counts the latest copy across a panel rebuild (%s)', async result => {
    const { button, copy, track } = setup()
    let finish!: (value: boolean) => void
    copy.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce(result)
    const first = triggerShareCopy(input, button)
    const replacement = button.cloneNode(true) as HTMLButtonElement
    button.replaceWith(replacement)
    await triggerShareCopy({ ...input, rank: 2 }, replacement)
    finish(true)
    await first
    expect(track.mock.calls).toEqual(result ? [['share_copy']] : [])
    expect(button.textContent).toBe('分享战绩')
    expect(replacement.textContent).toBe(result ? '已复制！发群约战' : '复制失败，请手动截图')
    vi.advanceTimersByTime(2000)
    expect(replacement.textContent).toBe('分享战绩')
  })

  it('ignores an older request that resolves after the newest one', async () => {
    const { button, copy, track } = setup()
    let finish!: (value: boolean) => void
    copy.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockRejectedValueOnce(new Error('denied'))
    const first = triggerShareCopy(input, button)
    await triggerShareCopy(input, button)
    finish(true)
    expect(await first).toBe(true)
    expect(track).not.toHaveBeenCalled()
    expect(button.textContent).toBe('复制失败，请手动截图')
    vi.advanceTimersByTime(2000)
    expect(button.textContent).toBe('分享战绩')
  })
})
