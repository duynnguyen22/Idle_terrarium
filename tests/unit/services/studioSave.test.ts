import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PlacedItem } from '@/data/types'
import { commitWorld, registerWorld, unregisterWorld } from '@/engine/engineBridge'
import { createWorld, type EngineWorld } from '@/engine/world'
import { saveStudio, trackUnsaved } from '@/services/studioSave'
import { appStore } from '@/store/appStore'
import { lastSavedAtAtom, saveFailedAtom, unsavedAtom } from '@/store/save'
import {
  STUDIO_STORAGE_KEY,
  STUDIO_VERSION,
  autoLightSyncAtom,
  createDefaultState,
  dayCountAtom,
  envSeedAtom,
  lastSimulatedAtAtom,
  lightingAtom,
  patchStudioAtom,
  pumpFlowAtom,
} from '@/store/studio'
import { toastAtom } from '@/store/toast'

const item = (uid: string): PlacedItem => ({
  uid,
  id: 'fern',
  category: 'flora',
  x: 0.5,
  y: 0.5,
  scale: 1,
  rotation: 0,
  flipX: false,
  zIndex: 1,
})

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  }
}

const full: Storage = {
  ...memoryStorage(),
  setItem: () => {
    throw new DOMException('full', 'QuotaExceededError')
  },
}

let world: EngineWorld

beforeEach(() => {
  appStore.set(patchStudioAtom, createDefaultState())
  appStore.set(lastSavedAtAtom, null)
  appStore.set(unsavedAtom, false)
  appStore.set(saveFailedAtom, false)
  appStore.set(toastAtom, { message: '', visible: false })
  world = createWorld()
  registerWorld(world)
})

afterEach(() => {
  unregisterWorld()
})

describe('saveStudio', () => {
  it('writes the live world in the {state, version} envelope and clears unsaved', () => {
    world.items = [item('a'), item('b')]
    appStore.set(unsavedAtom, true)
    const storage = memoryStorage()
    expect(saveStudio('manual', storage)).toBe(true)
    const saved = JSON.parse(storage.getItem(STUDIO_STORAGE_KEY) ?? '{}')
    expect(saved.version).toBe(STUDIO_VERSION)
    expect(saved.state.worldSnapshot.items.map((i: PlacedItem) => i.uid)).toEqual(['a', 'b'])
    expect(saved.state.lastSimulatedAt).toBe(appStore.get(lastSimulatedAtAtom))
    expect(appStore.get(unsavedAtom)).toBe(false)
    expect(appStore.get(lastSavedAtAtom)).not.toBeNull()
  })

  it('reports a refused write instead of swallowing it', () => {
    appStore.set(unsavedAtom, true)
    expect(saveStudio('auto', full)).toBe(false)
    expect(appStore.get(saveFailedAtom)).toBe(true)
    expect(appStore.get(unsavedAtom)).toBe(true)
    expect(appStore.get(lastSavedAtAtom)).toBeNull()
    expect(appStore.get(toastAtom).message).toMatch(/Could not save/)
  })

  it('toasts a repeated auto-save failure once, but every manual one', () => {
    saveStudio('auto', full)
    appStore.set(toastAtom, { message: '', visible: false })
    saveStudio('auto', full)
    expect(appStore.get(toastAtom).message).toBe('')
    saveStudio('manual', full)
    expect(appStore.get(toastAtom).message).toMatch(/Could not save/)
  })

  it('clears the failure once a write goes through', () => {
    saveStudio('auto', full)
    saveStudio('auto', memoryStorage())
    expect(appStore.get(saveFailedAtom)).toBe(false)
  })
})

describe('trackUnsaved', () => {
  it('marks a player edit unsaved', () => {
    const off = trackUnsaved(appStore)
    appStore.set(pumpFlowAtom, 'strong')
    expect(appStore.get(unsavedAtom)).toBe(true)
    off()
  })

  it('ignores the engine clock, telemetry and engine snapshots', () => {
    const off = trackUnsaved(appStore)
    appStore.set(dayCountAtom, 7)
    appStore.set(envSeedAtom, { humidity: 70, temperature: 24, soilMoisture: 50, nutrients: 50 })
    appStore.set(lastSimulatedAtAtom, Date.now())
    world.items = [item('grown')]
    commitWorld('engine')
    expect(appStore.get(unsavedAtom)).toBe(false)
    commitWorld()
    expect(appStore.get(unsavedAtom)).toBe(true)
    off()
  })

  it('counts a lighting change only when the clock is not driving it', () => {
    const off = trackUnsaved(appStore)
    appStore.set(autoLightSyncAtom, true)
    appStore.set(lightingAtom, 'night')
    expect(appStore.get(unsavedAtom)).toBe(false)
    appStore.set(autoLightSyncAtom, false)
    expect(appStore.get(unsavedAtom)).toBe(true)
    off()
  })

  it('stops after unsubscribe', () => {
    trackUnsaved(appStore)()
    appStore.set(pumpFlowAtom, 'strong')
    expect(appStore.get(unsavedAtom)).toBe(false)
  })
})
