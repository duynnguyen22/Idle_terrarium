import type { Store } from 'jotai'
import { commitWorld, isEngineSnapshot, tryGetWorld } from '@/engine/engineBridge'
import { flushEnvSeed, flushTelemetry } from '@/engine/simulation/telemetry'
import type { EngineWorld } from '@/engine/world'
import { appStore } from '@/store/appStore'
import { lastSavedAtAtom, saveFailedAtom, unsavedAtom } from '@/store/save'
import {
  lastSimulatedAtAtom,
  persistedStudioAtom,
  writeStudioSave,
  type PersistedStudio,
} from '@/store/studio'
import { showToast } from '@/store/toast'

/** Why a save ran: the auto-save timer, the player's Save button, or the page going away. */
export type SaveReason = 'auto' | 'manual' | 'leave'

/**
 * Saved fields the engine writes on its own (clock, telemetry, catch-up) or that only record where
 * the player was looking. A change to one is not an edit worth warning about: the next load
 * re-simulates the time since `lastSimulatedAt`.
 */
const ENGINE_KEYS = new Set<keyof PersistedStudio>([
  'envSeed',
  'cycleProgress',
  'dayCount',
  'mineralSpots',
  'lastSimulatedAt',
  'awayLog',
  'activeTab',
])

/** Hands the latest world to the store: telemetry, the env seed, a snapshot and the clock stamp. */
export function stashWorld(world: EngineWorld): void {
  // Push the latest day count and cycle progress now, not up to 250 ms late.
  flushTelemetry(world, appStore)
  flushEnvSeed(world, appStore)
  commitWorld('engine')
  appStore.set(lastSimulatedAtAtom, Date.now())
}

/**
 * Writes the studio to localStorage now. Returns false and tells the player when the browser
 * refuses it; an automatic save only tells them the first time in a row.
 */
export function saveStudio(
  reason: SaveReason,
  storage: Storage = globalThis.localStorage,
): boolean {
  const world = tryGetWorld()
  if (world) stashWorld(world)
  if (writeStudioSave(appStore, storage)) {
    appStore.set(lastSavedAtAtom, Date.now())
    appStore.set(unsavedAtom, false)
    appStore.set(saveFailedAtom, false)
    return true
  }
  const repeated = appStore.get(saveFailedAtom)
  appStore.set(saveFailedAtom, true)
  if (reason === 'manual' || !repeated)
    showToast('Could not save: browser storage is full or blocked', 5000)
  return false
}

/** True when `next` differs from `prev` in a field the player controls. */
function playerChanged(prev: PersistedStudio, next: PersistedStudio): boolean {
  for (const key of Object.keys(next) as (keyof PersistedStudio)[]) {
    if (ENGINE_KEYS.has(key) || Object.is(prev[key], next[key])) continue
    if (key === 'worldSnapshot' && isEngineSnapshot(next.worldSnapshot)) continue
    // With sync on, the clock moves the lighting; only a manual pick counts.
    if (key === 'lighting' && next.autoLightSync && prev.autoLightSync) continue
    return true
  }
  return false
}

/** Marks the studio unsaved whenever the player changes a saved field. Returns the unsubscribe. */
export function trackUnsaved(store: Store): () => void {
  let prev = store.get(persistedStudioAtom)
  return store.sub(persistedStudioAtom, () => {
    const next = store.get(persistedStudioAtom)
    if (playerChanged(prev, next)) store.set(unsavedAtom, true)
    prev = next
  })
}
