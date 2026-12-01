import { commitWorld } from '@/engine/engineBridge'
import { runCatchUpIfDue } from '@/engine/simulation/catchup'
import type { EngineWorld } from '@/engine/world'
import { recordReport } from '@/services/awayFlow'
import { appStore } from '@/store/appStore'
import { lastSimulatedAtAtom } from '@/store/studio'

/**
 * Catches `world` up on the time since it was last simulated: logs the report, opens the away card and
 * commits the caught-up world. The engine hook runs it on load and on each return to the tab.
 */
export function catchUpWorld(world: EngineWorld): void {
  try {
    const r = runCatchUpIfDue(world, appStore, Date.now())
    if (r) {
      recordReport(r)
      // Commit the caught-up world alongside the already-advanced lastSimulatedAt.
      commitWorld('engine')
    }
  } catch (e) {
    // Never block the engine: skip this gap instead of retrying it on every reload.
    console.error('Catch-up failed', e)
    appStore.set(lastSimulatedAtAtom, Date.now())
  }
}
