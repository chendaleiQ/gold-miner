// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { copyTextToClipboard, DEFAULT_SHARE_URL, formatShareText, sanitizeShareText } from '../shareCard'

const classic = { mode: 'classic', level: 12, score: 1380000 } as const

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('每日战报包含北京日期、排名和完整搭配', () => {
  const text = formatShareText({
    mode: 'daily', day: '2026-12-28', level: 18, score: 15000000, rank: 3,
    minerName: '小金', synergyNames: ['金矿', '暴击'], relicNames: ['磁铁', '罗盘'],
    bossesDefeated: 2, topPerks: [{ name: '纯金提纯', count: 4 }],
  })
  for (const part of ['每日同种子无尽挑战', '北京时间 2026-12-28', '第 18 关', '$15,000,000',
    '今日榜第 3 名', '小金', '已觉醒：金矿、暴击', '遗物：磁铁、罗盘', '击败 2 个 Boss', '纯金提纯 ×4',
    'https://gold-miner.opentunnel.asia/']) expect(text).toContain(part)
  expect(text).not.toContain('全服总榜')
})

it('经典战报显示总榜和自定义链接', () => {
  const text = formatShareText({ ...classic, rank: 8, minerName: '小金', relicNames: ['磁铁'], url: 'https://example.com/' })
  for (const part of ['黄金矿工 · 经典无尽', '第 12 关', '$1,380,000', '全服总榜第 8 名', '小金', '磁铁', 'https://example.com/'])
    expect(text).toContain(part)
  expect(text).not.toContain(DEFAULT_SHARE_URL)
})

it.each(['classic', 'daily'] as const)('%s 缺少可选项时省略空行和标签', mode => {
  const text = formatShareText({ ...classic, mode, rank: null, day: null, minerName: ' ', url: '',
    synergyNames: ['\n'], relicNames: [], bossesDefeated: 0,
    topPerks: [{ name: '', count: 3 }, { name: '无效', count: NaN }] })
  expect(text).not.toMatch(/undefined|null|NaN|\n\s*\n|榜|北京|矿工：|觉醒|遗物|Boss|强化/)
  expect(text).toBe(formatShareText({ ...classic, mode }))
  expect(text).toContain(DEFAULT_SHARE_URL)
})

it('所有外部文本字段均遮盖手机号', () => {
  const text = formatShareText({ ...classic, mode: 'daily', day: '13800000001', minerName: '139 0000 0002',
    synergyNames: ['150-0000-0003'], relicNames: ['16600000004'],
    topPerks: [{ name: '17700000005', count: 4 }], url: 'https://example.com/18800000006' })
  expect(text.match(/\*\*\*/g)).toHaveLength(6)
  expect(text).not.toContain('0000')
  expect(text).toContain('*** ×4')
})

it('连同国家码遮盖手机号，保留相邻的金额和日期', () => {
  for (const phone of ['+8613800000000', '8613800000000', '+86 138 0000 0000',
    '138-0000-0000', '13800000000']) {
    const safe = '$15,000,000 $1,380,000 2026-12-28'
    expect(sanitizeShareText(`${safe} ${phone}`)).toBe(`${safe} ***`)
  }
})

it('保留日期、分数和长数字', () => {
  const safe = '2026-12-28 1380000 15000000 138000000000 913800000000'
  expect(sanitizeShareText(safe)).toBe(safe)
  expect(formatShareText({ ...classic, score: 13800000000 })).toContain('$13,800,000,000')
  expect(sanitizeShareText('联系13800000000或199-1234-5678')).toBe('联系***或***')
})

it('剪贴板写入成功时无需 DOM', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  vi.stubGlobal('document', undefined)
  expect(await copyTextToClipboard('战报')).toBe(true)
  expect(writeText).toHaveBeenCalledWith('战报')
})

it.each(['missing', 'rejected', 'throws', 'false'])('复制降级并清理文本框 %s', async state => {
  vi.stubGlobal('navigator', state === 'missing' ? {} : { clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) } })
  const dom = document
  const execCommand = vi.fn(() => {
    if (state === 'throws') throw new Error()
    return state !== 'false' && dom.querySelector('textarea')?.value === '战报'
  })
  vi.stubGlobal('document', { body: dom.body, createElement: dom.createElement.bind(dom), execCommand })
  expect(await copyTextToClipboard('战报')).toBe(['missing', 'rejected'].includes(state))
  expect(execCommand).toHaveBeenCalledWith('copy')
  expect(dom.querySelector('textarea')).toBeNull()
})

it('无浏览器环境时返回 false', async () => {
  vi.stubGlobal('navigator', undefined)
  vi.stubGlobal('document', undefined)
  expect(await copyTextToClipboard('战报')).toBe(false)
})
