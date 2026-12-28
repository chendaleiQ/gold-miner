import type { PerkId, Perks } from '../types/game'

export const PERKS = {
  laser_sight: { name: '激光瞄准', max: 1, description: '摆钩时显示金色瞄准线' },
  combo_master: { name: '连击狂人', max: 3, description: '提高连击奖金和狂热充能速度' },
  magnet_claw: { name: '磁力抓爪', max: 3, description: '回收时吸取附近的小金块和钻石' },
  tnt_salvage: { name: '爆破大师', max: 2, description: '回收爆炸范围内的黄金和钻石' },
  turbo_winch: { name: '涡轮绞盘', max: 3, description: '加快出钩和收钩' },
  wide_claw: { name: '钨钢巨爪', max: 2, description: '扩大抓取范围' },
  time_hourglass: { name: '时间沙漏', max: 3, description: '每关额外增加 6 秒' },
  golden_luck: { name: '天降横财', max: 2, description: '提高福袋和冰封宝箱的奖励' },
  heavy_lifter: {
    name: '千斤之力',
    max: 3,
    description: '重物阻力降低 25% / 45% / 65%，可叠加大力药水',
  },
  fever_extend: {
    name: '狂热延燃',
    max: 3,
    description: '每级狂热延长 2.5 秒，期间每件再加 0.8 秒，单次最多 22 秒',
  },
  midas_touch: { name: '点石成金', max: 3, description: '石头售价 ×2.2 / 3.5 / 5，满级还能连击' },
  frost_breaker: {
    name: '破冰重锤',
    max: 2,
    description: '一钩破冰，宝箱怪拔河省一半力，满级两种宝箱多赚 40%',
  },
  bounty_hunter: {
    name: '赏金猎手',
    max: 3,
    description: '地鼠和宝箱怪赏金 ×1.5 / 2 / 2.6，额外充能 20 点',
  },
  shop_vip: {
    name: '黑市贵宾',
    max: 3,
    description: '商店降价 18% / 32% / 45%，2 级起每次进店送炸药',
  },
  crit_hook: { name: '黄金暴击', max: 3, description: '每件有 16% / 28% / 40% 概率获得双倍收益' },
  interest_vault: {
    name: '复利金库',
    max: 3,
    description: '过关超额部分奖励 10% / 18% / 26%，最多 $1500 / 3000 / 5000',
  },
  gold_mastery: { name: '纯金提纯', max: 99, description: '每级金块、钻石和秘银售价增加 12%' },
  clockwork_overdrive: {
    name: '发条超频',
    max: 99,
    description: '每级钩速 +6%（最多 ×2.4）、时间 +2 秒（最多 30 秒）、每件 +$35',
  },
} as const satisfies Record<PerkId, { name: string; max: number; description: string }>

export const MAX_FEVER_DURATION = 22

export function rollPerkChoices(currentPerks: Perks, rng = Math.random, count = 3): PerkId[] {
  // Randomize the same deck before skipping capped cards. Daily players thus
  // get the same order, with reserves only replacing their own maxed perks.
  const pool = Object.keys(PERKS) as PerkId[]
  const choices: PerkId[] = []
  // Prefer two distinct finite upgrades while they are available. The second
  // capstone remains a fallback when fewer than three choices are left.
  let capstoneDrawn = false
  let reserve: PerkId | undefined
  while (pool.length && choices.length < Math.floor(count)) {
    const [id] = pool.splice(Math.floor(rng() * pool.length), 1)
    if ((currentPerks[id] ?? 0) >= PERKS[id].max) continue
    if (id === 'gold_mastery' || id === 'clockwork_overdrive') {
      if (capstoneDrawn) {
        reserve = id
        continue
      }
      capstoneDrawn = true
    }
    choices.push(id)
  }
  if (reserve && choices.length < Math.floor(count)) choices.push(reserve)
  return choices
}
