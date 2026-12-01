import type { WorldSnapshot } from '@/data/world'
import { snapshotWorld } from '@/engine/persistence'
import type { EngineWorld } from '@/engine/world'
import { appStore } from '@/store/appStore'
import { worldSnapshotAtom } from '@/store/studio'

let current: EngineWorld | null = null
let lastCommitted: WorldSnapshot | null = null
/** Snapshots the engine committed on its own (its clock, a catch-up, a save), not after a player edit. */
const engineSnapshots = new WeakSet<WorldSnapshot>()

/** Who caused a commit: a player edit, or the engine keeping the store current. */
export type CommitOrigin = 'player' | 'engine'

/** Called by the engine hook once it has created its world. */
export function registerWorld(world: EngineWorld): void {
  current = world
  lastCommitted = null
}

export function unregisterWorld(): void {
  current = null
  lastCommitted = null
}

export function getWorld(): EngineWorld {
  if (!current) {
    throw new Error(
      'engineBridge: no world registered. The terrarium engine must be mounted first.',
    )
  }
  return current
}

/** Like getWorld but returns null instead of throwing; safe to call during render. */
export function tryGetWorld(): EngineWorld | null {
  return current
}

/** True when `snap` is the exact object this bridge last wrote to the store (the engine skips re-reading it). */
export function isOwnSnapshot(snap: WorldSnapshot | null): boolean {
  return snap !== null && snap === lastCommitted
}

/** True when `snap` came from an engine commit, so it holds no player edit. */
export function isEngineSnapshot(snap: WorldSnapshot | null): boolean {
  return snap !== null && engineSnapshots.has(snap)
}

/** Snapshots the world into the store and remembers the snapshot as ours. */
export function commitWorld(origin: CommitOrigin = 'player'): void {
  const snap = snapshotWorld(getWorld())
  lastCommitted = snap
  if (origin === 'engine') engineSnapshots.add(snap)
  appStore.set(worldSnapshotAtom, snap)
}

/** Runs a UI-driven mutation against the live world, then publishes a snapshot to the store. */
export function mutateWorld(fn: (world: EngineWorld) => void): void {
  fn(getWorld())
  commitWorld()
}
