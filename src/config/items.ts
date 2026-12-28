import type { MineItem, MineItemKind, ShopItem } from '../types/game'

interface Material {
  radius: number
  weight: number
  value: number
  color: string
  highlight: string
  speed?: number
}

export const ITEMS: Record<MineItemKind, Material> = {
  gold_small: { radius: 14, weight: 0.7, value: 90, color: '#ffb516', highlight: '#fff693' },
  gold_medium: { radius: 24, weight: 2, value: 250, color: '#ffae11', highlight: '#fff693' },
  gold_large: { radius: 36, weight: 4.6, value: 550, color: '#ffab0c', highlight: '#fff798' },
  rock_small: { radius: 19, weight: 2.6, value: 40, color: '#82778a', highlight: '#c3b5b3' },
  rock_large: { radius: 33, weight: 6, value: 85, color: '#6f677a', highlight: '#b2a8aa' },
  cursed_rock: { radius: 20, weight: 3.4, value: 0, color: '#221631', highlight: '#e28aff' },
  jammer_ore: { radius: 18, weight: 2, value: 260, color: '#16e0f1', highlight: '#ff405b' },
  diamond: { radius: 14, weight: 0.4, value: 720, color: '#2ad7ef', highlight: '#e4ffff' },
  mystery_bag: { radius: 19, weight: 1.1, value: 0, color: '#e88739', highlight: '#ffce72' },
  tnt: { radius: 21, weight: 0, value: 0, color: '#ea3b32', highlight: '#ff9463' },
  frozen_chest: { radius: 23, weight: 3, value: 750, color: '#2888cf', highlight: '#a8f6ff' },
  mimic_chest: { radius: 24, weight: 4, value: 900, color: '#aa3058', highlight: '#ffdc61' },
  mythril: { radius: 24, weight: 4.8, value: 850, color: '#9380eb', highlight: '#f1f6ff' },
  mole: { radius: 18, weight: 0.6, value: 65, color: '#915043', highlight: '#ffc187', speed: 53 },
  mole_diamond: {
    radius: 20,
    weight: 0.8,
    value: 800,
    color: '#84404a',
    highlight: '#ffb98a',
    speed: 73,
  },
}

export function makeItem(kind: MineItemKind, x: number, y: number): MineItem {
  const { radius, weight, value, speed = 0 } = ITEMS[kind]
  const item: MineItem = { kind, radius, weight, value, x, y, homeX: x, active: true, vx: speed }
  if (kind === 'frozen_chest') item.iceIntact = true
  return item
}

export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'dynamite',
    name: '炸药',
    price: 105,
    description: '炸掉钩上的物品，快速空钩返回。可囤积。',
  },
  { id: 'strength', name: '大力药水', price: 245, description: '加快回收，越重的矿石提升越大。' },
  { id: 'clover', name: '幸运草', price: 95, description: '福袋更容易开出大力效果，奖金更丰厚。' },
  { id: 'rock_book', name: '石头收藏书', price: 125, description: '大小石头的售价都变为 3 倍。' },
  {
    id: 'diamond_polish',
    name: '优质钻石水',
    price: 290,
    description: '钻石和带钻地鼠的售价提高 50%。',
  },
  {
    id: 'combo_shield',
    name: '连击护盾',
    price: 260,
    description: '下关抵消 2 次断连、空钩或诅咒。',
  },
  {
    id: 'bounty_voucher',
    name: '赏金倍增券',
    price: 360,
    description: '下关所有矿物收益提高 35%。',
  },
]
