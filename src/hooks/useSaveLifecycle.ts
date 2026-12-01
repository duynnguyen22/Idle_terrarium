import { useAtomValue } from 'jotai'
import { useEffect } from 'react'
import { saveStudio, trackUnsaved } from '@/services/studioSave'
import { appStore } from '@/store/appStore'
import {
  AUTOSAVE_MS,
  lastSavedAtAtom,
  nextSaveAtAtom,
  saveModeAtom,
  unsavedAtom,
} from '@/store/save'
import { STUDIO_STORAGE_KEY } from '@/store/studio'

function hasStudioSave(): boolean {
  try {
    return globalThis.localStorage.getItem(STUDIO_STORAGE_KEY) !== null
  } catch {
    return false
  }
}

/**
 * Auto mode: saves every AUTOSAVE_MS, when the tab is hidden and when the page goes away. It saves
 * at once when it starts with unsaved changes (a first run, or a switch back from manual).
 */
function runAutoSave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const arm = () => {
    clearTimeout(timer)
    appStore.set(nextSaveAtAtom, Date.now() + AUTOSAVE_MS)
    // A refused save leaves lastSavedAt alone, so re-arm here; a good one re-arms through the sub.
    timer = setTimeout(() => {
      if (!saveStudio('auto')) arm()
    }, AUTOSAVE_MS)
  }
  const offSaved = appStore.sub(lastSavedAtAtom, arm)
  const onVisibility = () => {
    if (document.hidden) saveStudio('leave')
  }
  const onPageHide = () => saveStudio('leave')
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', onPageHide)
  if (!(appStore.get(unsavedAtom) && saveStudio('auto'))) arm()

  return () => {
    clearTimeout(timer)
    offSaved()
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', onPageHide)
    appStore.set(nextSaveAtAtom, null)
  }
}

/** Manual mode: the browser asks before leaving while changes are unsaved. */
function guardUnsaved(): () => void {
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (appStore.get(unsavedAtom)) e.preventDefault()
  }
  window.addEventListener('beforeunload', onBeforeUnload)
  return () => window.removeEventListener('beforeunload', onBeforeUnload)
}

/** Ctrl/Cmd+S saves in either mode instead of opening the browser's save-page dialog. */
function onSaveShortcut(e: KeyboardEvent): void {
  if (e.key.toLowerCase() !== 's' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
  e.preventDefault()
  saveStudio('manual')
}

/**
 * Owns when the studio is written to localStorage: on a timer in auto mode, only on request in
 * manual mode. Tracks player edits so the dock can show unsaved changes.
 */
export function useSaveLifecycle(): void {
  const mode = useAtomValue(saveModeAtom)

  useEffect(() => {
    // A first run has nothing stored yet, so the seeded scene counts as unsaved.
    if (!hasStudioSave()) appStore.set(unsavedAtom, true)
    const offTrack = trackUnsaved(appStore)
    window.addEventListener('keydown', onSaveShortcut)
    return () => {
      offTrack()
      window.removeEventListener('keydown', onSaveShortcut)
    }
  }, [])

  useEffect(() => (mode === 'auto' ? runAutoSave() : guardUnsaved()), [mode])
}
