import { useAtom, useAtomValue } from 'jotai'
import { cn } from 'cn'
import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { LightingControls } from '@/components/nav/LightingControls'
import { CareToolbar } from '@/components/stage/CareToolbar'
import { ItemInspector } from '@/components/stage/ItemInspector'
import { ViewControls } from '@/components/stage/ViewControls'
import { RelaxDock } from '@/components/stage/RelaxDock'
import { Toaster } from '@/components/ui/sonner'
import { useAudio } from '@/hooks/useAudio'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { useLayoutMode } from '@/hooks/useLayoutMode'
import { usePhoneReframe } from '@/hooks/usePhoneReframe'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { useRelaxMode } from '@/hooks/useRelaxMode'
import { useSaveLifecycle } from '@/hooks/useSaveLifecycle'
import { useTour } from '@/hooks/useTour'
import { isHandheldAtom, layoutModeAtom } from '@/store/layout'
import { drawerAtom, type DrawerSide } from '@/store/overlay'
import { relaxModeAtom } from '@/store/studio'
import { LeftSidebar } from './LeftSidebar'
import { PhoneSheetVars } from './phone/PhoneSheetVars'
import { PhoneTabBar } from './phone/PhoneTabBar'
import { RightTelemetry } from './RightTelemetry'
import { TopNav } from './TopNav'
import { useDrawerA11y } from './useDrawerA11y'

// Overlays are not needed for first paint, so they load as separate chunks.
const GrowthBoard = lazy(() =>
  import('@/components/growth/GrowthBoard').then((m) => ({ default: m.GrowthBoard })),
)
const AwayCard = lazy(() =>
  import('@/components/stage/AwayCard').then((m) => ({ default: m.AwayCard })),
)
const PerfHud = lazy(() =>
  import('@/components/stage/PerfHud').then((m) => ({ default: m.PerfHud })),
)
const SaveDock = lazy(() =>
  import('@/components/stage/SaveDock').then((m) => ({ default: m.SaveDock })),
)
const TourCaption = lazy(() =>
  import('@/components/stage/TourCaption').then((m) => ({ default: m.TourCaption })),
)

/** Room the stage leaves for the tab bar (and the open sheet) on a phone, or for the rail in landscape. */
const STAGE_MARGIN = {
  desktop: '',
  phone: 'mb-[calc(58px+env(safe-area-inset-bottom)+var(--stage-pad))]',
  land: 'ml-[60px]',
} as const

export function StudioLayout({ children }: { children: ReactNode }) {
  useKeyboardShortcuts()
  useRelaxMode()
  useTour()
  useAudio()
  useSaveLifecycle()
  useReducedMotion()
  useLayoutMode()
  usePhoneReframe()
  const mode = useAtomValue(layoutModeAtom)
  const handheld = useAtomValue(isHandheldAtom)
  const relax = useAtomValue(relaxModeAtom)
  // Below the lg breakpoint the sidebars are slide-over drawers; only one is open at a time.
  const [drawer, setDrawer] = useAtom(drawerAtom)
  const toggleDrawer = (side: DrawerSide) => setDrawer((d) => (d === side ? null : side))
  // The drawer lives in the store, so reset it on unmount like the old per-mount state.
  useEffect(() => () => setDrawer(null), [setDrawer])

  useDrawerA11y(drawer, setDrawer)

  return (
    <div
      id="studio-root"
      data-layout={mode}
      className="flex h-screen w-screen select-none flex-col bg-cream text-ink-deep"
    >
      <TopNav drawer={drawer} onToggleDrawer={toggleDrawer} />
      <div className="relative flex flex-1 overflow-hidden">
        <LeftSidebar drawerOpen={drawer === 'left'} />
        {drawer && !handheld && (
          <button
            type="button"
            aria-label="Close panel"
            data-testid="drawer-scrim"
            onClick={() => setDrawer(null)}
            className="absolute inset-0 z-[35] bg-forest-night/40 lg:hidden"
          />
        )}
        <main
          id="canvas-stage"
          className={cn(
            '@container relative flex-1 overflow-hidden bg-stage',
            !relax && STAGE_MARGIN[mode],
          )}
        >
          {children}
          <LightingControls />
          <CareToolbar />
          <ViewControls />
          <Suspense fallback={null}>
            <SaveDock />
          </Suspense>
          <ItemInspector />
          <RelaxDock />
          <Suspense fallback={null}>
            <AwayCard />
            {!handheld && <GrowthBoard />}
            <TourCaption />
            <PerfHud />
          </Suspense>
        </main>
        <RightTelemetry drawerOpen={drawer === 'right'} />
        {/* Handheld: a fixed sheet, so it sits outside the stage's @container (which would contain it). */}
        {handheld && (
          <Suspense fallback={null}>
            <GrowthBoard />
          </Suspense>
        )}
        <Toaster position="top-center" offset={64} />
      </div>
      <PhoneTabBar />
      <PhoneSheetVars />
    </div>
  )
}
