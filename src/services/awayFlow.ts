import type { AwayReport } from '@/data/events'
import { getWorld, mutateWorld, tryGetWorld } from '@/engine/engineBridge'
import { hasPool, randomLandX } from '@/engine/geometry'
import { catchUpSpan } from '@/engine/simulation/catchup'
import { paceMs } from '@/engine/simulation/pace'
import { flushTelemetry } from '@/engine/simulation/telemetry'
import { refreshCareReport } from '@/engine/simulation/tick'
import { play } from '@/services/audio'
import { appStore } from '@/store/appStore'
import { awayIndexAtom, openAwayAtom, startTourAtom } from '@/store/overlay'
import {
  awayLogAtom,
  dayCountAtom,
  pushAwayReportAtom,
  relaxModeAtom,
  studioStateAtom,
  waterSplitAtom,
} from '@/store/studio'

/** Days after setup in which "+1 day" may grow a mold patch. */
const MOLD_DAYS = 3
const MOLD_CHANCE = 0.6

/**
 * Pushes the simulated world's care report, gauges and day count to the store, logs the report (unless it is
 * already the newest one) and opens the card on it.
 */
export function recordReport(r: AwayReport): void {
  const world = tryGetWorld()
  if (world) {
    refreshCareReport(world, appStore.get(studioStateAtom))
    flushTelemetry(world, appStore)
  }
  const last = appStore.get(awayLogAtom)[0]
  if (!last || last.from !== r.from || last.to !== r.to || last.mode !== r.mode) {
    appStore.set(pushAwayReportAtom, r)
  }
  appStore.set(openAwayAtom, 0)
}

/**
 * The "+1 day" button: one whole tank day through the catch-up engine (with the early-days mold roll), the new
 * day's care report and counters flushed to the store, a day report logged and its card opened. Returns the toast.
 */
export function plusOneDay(rng: () => number = Math.random, now: number = Date.now()): string {
  play('chime')
  let msg = ''
  let report: AwayReport | null = null
  mutateWorld((w) => {
    const state = appStore.get(studioStateAtom)
    const before = w.env.cycleProgress
    report = catchUpSpan(w, state, now - paceMs(state.pace), now, {
      mode: 'day',
      reason: '+1 day',
      away: false,
      preview: true,
      tankHours: 24,
    })
    const day = Math.floor(w.ecoTime) + 1
    if (day - state.setupDay <= MOLD_DAYS && rng() < MOLD_CHANCE) {
      const terrain = { substrates: state.substrates, waterSplit: state.waterSplit }
      w.moldPatches.push({ x: randomLandX(terrain, rng), size: 9 + rng() * 5 })
    }
    // The new day's issues, gauges and day count reach the store now, not at the next throttled push.
    refreshCareReport(w, appStore.get(studioStateAtom))
    flushTelemetry(w, appStore)
    // Read after the flush: the toast shows the new day.
    const dayCount = appStore.get(dayCountAtom)
    const after = w.env.cycleProgress
    if (before < 1 && after >= 1) msg = `Day ${dayCount}: plants grew. The pool has cycled.`
    else {
      const cycling = hasPool(appStore.get(waterSplitAtom)) && after < 1
      msg = `Day ${dayCount}: plants grew${cycling ? ', pool still cycling' : ''}`
    }
  })
  if (report) recordReport(report)
  return msg
}

/** The ⋯ menu's "Preview a gap": simulates `hours` ending now, logs and opens the card. */
export function previewGap(hours: number): void {
  const to = Date.now()
  const from = to - hours * 36e5
  let r: AwayReport | null = null
  mutateWorld((w) => {
    r = catchUpSpan(w, appStore.get(studioStateAtom), from, to, {
      mode: 'preview',
      reason: 'preview',
      away: true,
      preview: true,
    })
  })
  if (r) recordReport(r)
}

/**
 * The card's "Start the evening visit": closes the card, enters relax mode and tours the report's items that
 * are still in the tank. With none left the tour is empty and shows the quiet caption.
 */
export function startEveningVisit(r: AwayReport): void {
  const here = new Set(getWorld().items.map((i) => i.uid))
  const steps = r.items.filter((i) => here.has(i.uid)).map(({ uid, text }) => ({ uid, text }))
  appStore.set(awayIndexAtom, null)
  appStore.set(relaxModeAtom, true)
  appStore.set(startTourAtom, steps)
}
