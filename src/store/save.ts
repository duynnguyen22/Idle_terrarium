import { atom, type Store } from 'jotai'

/**
 * How the studio reaches localStorage. `auto` writes every two minutes and when the tab is hidden;
 * `manual` writes only when the player presses Save. The mode is a device preference, so it lives
 * under its own key and never enters the studio save.
 */
export type SaveMode = 'auto' | 'manual'

export const SAVE_MODE_KEY = 'botanica_save_mode_v1'

/** Time between automatic saves. */
export const AUTOSAVE_MS = 120_000

export const saveModeAtom = atom<SaveMode>('auto')
/** When the studio was last written to the browser (ms since epoch), or null before the first save. */
export const lastSavedAtAtom = atom<number | null>(null)
/** True when the player changed something the last save does not hold. */
export const unsavedAtom = atom(false)
/** True when the last write was refused (storage full or blocked). */
export const saveFailedAtom = atom(false)
/** When the next automatic save is due, or null in manual mode. */
export const nextSaveAtAtom = atom<number | null>(null)

const isSaveMode = (v: unknown): v is SaveMode => v === 'auto' || v === 'manual'

/** Loads the saved mode into `store` and writes every later change back. Returns the unsubscribe. */
export function hydrateSaveMode(store: Store, storage: Storage): () => void {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(SAVE_MODE_KEY) ?? 'null')
    if (isSaveMode(parsed)) store.set(saveModeAtom, parsed)
  } catch {
    // Unreadable preference: keep the default.
  }
  return store.sub(saveModeAtom, () => {
    try {
      storage.setItem(SAVE_MODE_KEY, JSON.stringify(store.get(saveModeAtom)))
    } catch {
      // Storage full or blocked: the mode holds for this session only.
    }
  })
}
