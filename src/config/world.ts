import type { MineItem, WorldProfile } from '../types/game'
import { ITEMS } from './items.ts'

export const LANDSCAPE: WorldProfile = {
  orientation: 'landscape',
  width: 960,
  height: 640,
  surface: 132,
  left: 0,
  right: 960,
  bottom: 640,
  minAngle: Math.PI / 15,
  swingSpeed: 1.31,
  travelSpeed: 1,
  blast: 112,
  patrol: 95,
  moleSpeed: 1,
}
export const PORTRAIT: WorldProfile = {
  orientation: 'portrait',
  width: 540,
  height: 820,
  surface: 148,
  left: 0,
  right: 540,
  bottom: 820,
  minAngle: Math.PI / 8,
  swingSpeed: 0.95,
  travelSpeed: 1.16,
  blast: 94,
  patrol: 48,
  moleSpeed: 0.72,
}

export const viewportWorld = (width: number, height: number) =>
  width < height ? PORTRAIT : LANDSCAPE

export function patrolBounds(item: MineItem, world: WorldProfile) {
  // Leave space for the nose and feet beyond the collision circle.
  const inset = world.orientation === 'portrait' ? 9 : 0
  return {
    min: Math.max(world.left + item.radius + inset, item.homeX - world.patrol),
    max: Math.min(world.right - item.radius - inset, item.homeX + world.patrol),
  }
}

export function itemBounds(item: MineItem, world: WorldProfile) {
  const inset = item.radius + 9
  return {
    left: world.left + inset,
    right: world.right - inset,
    top: world.surface + inset,
    bottom: world.bottom - inset,
  }
}

export function remapItem(item: MineItem, from: WorldProfile, to: WorldProfile) {
  const base = ITEMS[item.kind].radius
  item.radius = to.orientation === 'portrait' ? Math.max(20, Math.min(36, base + 2)) : base
  const bounds = itemBounds(item, to)
  const offset = ((item.x - item.homeX) * to.patrol) / from.patrol
  item.homeX = Math.max(bounds.left, Math.min(bounds.right, (item.homeX * to.width) / from.width))
  const depth = (item.y - from.surface) / (from.height - from.surface)
  item.y = Math.max(
    bounds.top,
    Math.min(bounds.bottom, to.surface + depth * (to.height - to.surface)),
  )
  item.x = item.homeX
  if (item.vx) {
    const { min, max } = patrolBounds(item, to)
    // Keep a visible margin even when a patrol maps to the landscape edge.
    item.x = Math.max(min, bounds.left, Math.min(max, bounds.right, item.homeX + offset))
    item.vx = Math.sign(item.vx) * ITEMS[item.kind].speed! * to.moleSpeed
  }
}
