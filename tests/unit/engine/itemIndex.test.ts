import { describe, expect, it } from 'vitest'
import { DEFAULT_SUBSTRATES } from '@/data/substrates'
import { itemIndex } from '@/engine/itemIndex'
import { addItem } from '@/engine/items'
import { syncChildren } from '@/engine/simulation/tick'
import { createWorld, type EngineWorld } from '@/engine/world'

const terrain = { substrates: DEFAULT_SUBSTRATES, waterSplit: 0.32 }

function place(world: EngineWorld, id: string, x: number, y: number) {
  return addItem(world, id, 'mature', { terrain, x, y })!
}

describe('itemIndex', () => {
  it('itemIndex maps every uid to its item', () => {
    const world = createWorld()
    const a = place(world, 'river_stones', 0.4, 0.6)
    const b = place(world, 'peacock_fern', 0.5, 0.5)
    const c = place(world, 'boston_fern', 0.6, 0.5)
    const index = itemIndex(world.items)
    expect(index.size).toBe(3)
    expect(index.get(a.uid)).toBe(a)
    expect(index.get(b.uid)).toBe(b)
    expect(index.get(c.uid)).toBe(c)
  })

  it('itemIndex keeps the first item for a repeated uid, as Array.find does', () => {
    const world = createWorld()
    const a = place(world, 'river_stones', 0.4, 0.6)
    const b = place(world, 'peacock_fern', 0.5, 0.5)
    b.uid = a.uid
    expect(itemIndex(world.items).get(a.uid)).toBe(a)
  })

  it('syncChildren detaches a child whose parent is gone', () => {
    const world = createWorld()
    const child = place(world, 'peacock_fern', 0.5, 0.5)
    child.parentUid = 'missing'
    syncChildren(world)
    expect(child.parentUid).toBeNull()
  })

  it('syncChildren follows the parent through the map', () => {
    const world = createWorld()
    const parent = place(world, 'river_stones', 0.4, 0.6)
    const child = place(world, 'peacock_fern', 0.7, 0.5)
    Object.assign(child, { parentUid: parent.uid, offsetX: 0.08, offsetY: -0.04 })
    const kx = 1.6
    syncChildren(world, kx)
    expect(child.x).toBeCloseTo(parent.x + 0.08 / kx)
    expect(child.y).toBeCloseTo(parent.y - 0.04)
  })
})
