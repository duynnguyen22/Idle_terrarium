import type { AwayReport } from '@/data/events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerWorld, unregisterWorld } from '@/engine/engineBridge'
import { createWorld, type EngineWorld } from '@/engine/world'
import { plusOneDay, recordReport } from '@/services/awayFlow'
import { appStore } from '@/store/appStore'
import { awayIndexAtom, resetOverlayAtom } from '@/store/overlay'
import {
  awayLogAtom,
  createDefaultState,
  dayCountAtom,
  patchStudioAtom,
  studioStateAtom,
} from '@/store/studio'

const report = (over: Partial<AwayReport> = {}): AwayReport => ({
  from: 1000,
  to: 2000,
  hours: 5,
  tankHours: 5,
  capped: false,
  mode: 'away',
  reason: 'return',
  items: [],
  more: 0,
  rest: [],
  hints: [],
  ...over,
})

let world: EngineWorld

beforeEach(() => {
  appStore.set(patchStudioAtom, createDefaultState())
  appStore.set(resetOverlayAtom)
  world = createWorld()
  registerWorld(world)
})

afterEach(() => {
  unregisterWorld()
  vi.restoreAllMocks()
})

describe('recordReport', () => {
  it('opens the card and logs once per key', () => {
    const r = report()
    recordReport(r)
    expect(appStore.get(awayLogAtom)).toHaveLength(1)
    expect(appStore.get(awayIndexAtom)).toBe(0)

    appStore.set(awayIndexAtom, null)
    recordReport({ ...r })
    expect(appStore.get(awayLogAtom)).toHaveLength(1)
    expect(appStore.get(awayIndexAtom)).toBe(0)

    recordReport(report({ to: 3000 }))
    expect(appStore.get(awayLogAtom)).toHaveLength(2)
  })

  it('flushes the caught-up world to the stores, so the log carries its day', () => {
    appStore.set(patchStudioAtom, { dayCount: 1 })
    // The catch-up moved the world three days on; nothing has pushed it to the stores yet.
    world.ecoTime = 3.2
    world.env.nutrients = 12
    const staleIssues = world.careIssues
    recordReport(report({ to: 9000 }))
    // The care report is recomputed for the caught-up world.
    expect(world.careIssues).not.toBe(staleIssues)
    expect(appStore.get(dayCountAtom)).toBe(4)
  })
})

describe('plusOneDay', () => {
  it('runs a tank day, logs a day report and opens the card', () => {
    const now = Date.UTC(2026, 10, 8, 12)
    const toast = plusOneDay(() => 0.99, now)
    expect(toast).toMatch(/^Day 2: plants grew/)
    const s = appStore.get(studioStateAtom)
    expect(s.dayCount).toBe(2)
    expect(s.awayLog).toHaveLength(1)
    expect(s.awayLog[0]).toMatchObject({ mode: 'day', reason: '+1 day', tankHours: 24, to: now })
    expect(appStore.get(awayIndexAtom)).toBe(0)
    expect(world.moldPatches).toHaveLength(0)
  })

  it('adds a mold patch within the first three days when the roll is under 60 %', () => {
    plusOneDay(() => 0.1, 5_000_000)
    expect(world.moldPatches).toHaveLength(1)
    expect(world.moldPatches[0].size).toBeCloseTo(9 + 0.1 * 5, 9)
  })

  it('adds no mold after the first three days', () => {
    appStore.set(patchStudioAtom, { dayCount: 10, setupDay: 1 })
    world.ecoTime = 9
    plusOneDay(() => 0.1, 5_000_000)
    expect(world.moldPatches).toHaveLength(0)
  })

  it('says the pool has cycled when the day finishes the cycle', () => {
    world.env.cycleProgress = 0.99
    expect(plusOneDay(() => 0.99, 5_000_000)).toBe('Day 2: plants grew. The pool has cycled.')
  })
})
