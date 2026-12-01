import { useAtom, useAtomValue } from 'jotai'
import { cn } from 'cn'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { saveStudio } from '@/services/studioSave'
import { layoutModeAtom } from '@/store/layout'
import { lastSavedAtAtom, saveFailedAtom, saveModeAtom, unsavedAtom } from '@/store/save'
import { relaxModeAtom } from '@/store/studio'

/** How often the "saved … ago" text refreshes. */
const AGO_REFRESH_MS = 30_000

/** "just now", "1 min ago", "14 min ago", "2 h ago". */
function savedAgo(ms: number): string {
  if (ms < 45_000) return 'just now'
  const min = Math.max(1, Math.round(ms / 60_000))
  return min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`
}

interface SaveStatus {
  auto: boolean
  unsaved: boolean
  failed: boolean
  lastSavedAt: number | null
  now: number
}

/** The one line of status beside the switch. */
function saveStatusText({ auto, unsaved, failed, lastSavedAt, now }: SaveStatus): string {
  if (failed) return 'Not saved'
  if (unsaved && !auto) return 'Unsaved changes'
  if (lastSavedAt !== null) return `Saved ${savedAgo(now - lastSavedAt)}`
  return auto ? 'Saves every 2 min' : 'All saved'
}

/** Current time, refreshed every `ms`, for relative labels. */
function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

/**
 * The mode switch: knob right is auto-save (the default), knob left is saving by hand. The words on
 * each side name the side, the one in force in full ink.
 */
function SaveSwitch({
  auto,
  compact,
  onToggle,
}: {
  auto: boolean
  compact: boolean
  onToggle: () => void
}) {
  const side = (on: boolean) =>
    cn(
      'transition-colors duration-200 motion-reduce:transition-none',
      on ? 'text-ink-deep' : 'text-stone-light',
    )
  return (
    <button
      type="button"
      role="switch"
      aria-checked={auto}
      aria-label="Auto-save"
      title={
        auto ? 'Auto-save is on. Switch to save by hand' : 'Saving by hand. Switch to auto-save'
      }
      onClick={onToggle}
      className={cn(
        'flex items-center gap-2 rounded-lg px-2 text-[11.5px] font-semibold transition-colors duration-150 hover:bg-sand-pale focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-forest-mid motion-reduce:transition-none',
        compact ? 'h-10 px-2.5' : 'h-[30px]',
      )}
    >
      {!compact && (
        <span aria-hidden="true" className={side(!auto)}>
          Manual
        </span>
      )}
      <span
        aria-hidden="true"
        data-testid="save-switch-track"
        className={cn(
          'relative h-[18px] w-8 shrink-0 rounded-full transition-colors duration-200 motion-reduce:transition-none',
          auto
            ? 'bg-forest-deep'
            : 'bg-sand-track shadow-[inset_0_0_0_1px_var(--color-sand-border)]',
        )}
      >
        <span
          className={cn(
            'absolute top-[2px] left-[2px] size-[14px] rounded-full bg-white shadow-[0_1px_2px_rgba(20,40,28,0.35)] transition-transform duration-200 ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none',
            auto && 'translate-x-[14px]',
          )}
        />
      </span>
      {compact ? (
        // No room for both words on a phone: name the side in force.
        <span aria-hidden="true" className="text-ink-deep">
          {auto ? 'Auto' : 'Manual'}
        </span>
      ) : (
        <span aria-hidden="true" className={side(auto)}>
          Auto
        </span>
      )}
    </button>
  )
}

/**
 * Position: top left of the stage, mirroring the lighting controls on the right. A portrait phone
 * has no room beside the lighting bar, so the dock sits just under it.
 */
function dockClass(layout: string): string {
  return cn(
    'absolute top-3 left-3 z-20 flex items-center gap-1 rounded-xl border border-sand-border bg-paper/95 p-[3px] shadow-[0_6px_16px_-10px_rgba(20,40,28,0.5)]',
    layout === 'land' && 'top-2 left-2',
    layout === 'phone' && 'top-[64px] left-2',
  )
}

/**
 * The floating save control (top left of the stage). The switch picks auto-save or saving by
 * hand; in manual mode a Save button sits beside it. Hidden in relax mode.
 */
export function SaveDock() {
  const [mode, setMode] = useAtom(saveModeAtom)
  const unsaved = useAtomValue(unsavedAtom)
  const failed = useAtomValue(saveFailedAtom)
  const lastSavedAt = useAtomValue(lastSavedAtAtom)
  const layout = useAtomValue(layoutModeAtom)
  const relax = useAtomValue(relaxModeAtom)
  const now = useNow(AGO_REFRESH_MS)
  if (relax) return null

  const auto = mode === 'auto'
  const handheld = layout !== 'desktop'
  const status = saveStatusText({
    auto,
    unsaved,
    failed,
    lastSavedAt,
    now: Math.max(now, lastSavedAt ?? 0),
  })
  const alert = failed || (unsaved && !auto)

  return (
    <section id="save-dock" aria-label="Saving" className={dockClass(layout)}>
      <SaveSwitch
        auto={auto}
        compact={handheld}
        onToggle={() => setMode(auto ? 'manual' : 'auto')}
      />
      <p
        role="status"
        className={cn(
          'flex items-center gap-1.5 pr-2 text-[11.5px] tabular-nums',
          alert ? 'font-semibold text-ink-deep' : 'text-stone',
          handheld && 'sr-only',
        )}
      >
        {alert && (
          <span
            aria-hidden="true"
            className={cn('size-1.5 rounded-full', failed ? 'bg-blood' : 'bg-amber-glow')}
          />
        )}
        {status}
      </p>
      {!auto && (
        <Button
          type="button"
          variant="forest"
          onClick={() => saveStudio('manual')}
          className={cn(
            'rounded-lg bg-forest-deep px-3 text-[11.5px] font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-forest-dark active:scale-95 motion-reduce:transition-none',
            handheld ? 'h-10' : 'h-[26px]',
          )}
        >
          Save
        </Button>
      )}
    </section>
  )
}
