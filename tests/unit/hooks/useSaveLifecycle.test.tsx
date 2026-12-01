import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSaveLifecycle } from '@/hooks/useSaveLifecycle'
import { appStore } from '@/store/appStore'
import {
  AUTOSAVE_MS,
  lastSavedAtAtom,
  nextSaveAtAtom,
  saveFailedAtom,
  saveModeAtom,
  unsavedAtom,
} from '@/store/save'
import {
  STUDIO_STORAGE_KEY,
  createDefaultState,
  patchStudioAtom,
  pumpFlowAtom,
} from '@/store/studio'

const stored = () => localStorage.getItem(STUDIO_STORAGE_KEY)
const savedFlow = () => JSON.parse(stored() ?? '{}').state?.pumpFlow

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
}

/** Leaves a save behind, as a returning player has, so the hook does not save at mount. */
function seedSave() {
  localStorage.setItem(STUDIO_STORAGE_KEY, JSON.stringify({ state: {}, version: 5 }))
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  appStore.set(patchStudioAtom, createDefaultState())
  appStore.set(saveModeAtom, 'auto')
  appStore.set(lastSavedAtAtom, null)
  appStore.set(unsavedAtom, false)
  appStore.set(saveFailedAtom, false)
})

afterEach(() => {
  vi.useRealTimers()
  setHidden(false)
})

describe('useSaveLifecycle in auto mode', () => {
  it('saves a first run at once, since nothing is stored yet', () => {
    renderHook(() => useSaveLifecycle())
    expect(stored()).not.toBeNull()
    expect(appStore.get(unsavedAtom)).toBe(false)
  })

  it('saves every two minutes, not before', () => {
    seedSave()
    renderHook(() => useSaveLifecycle())
    act(() => appStore.set(pumpFlowAtom, 'strong'))
    expect(appStore.get(nextSaveAtAtom)).not.toBeNull()
    act(() => vi.advanceTimersByTime(AUTOSAVE_MS - 1))
    expect(savedFlow()).toBeUndefined()
    act(() => vi.advanceTimersByTime(1))
    expect(savedFlow()).toBe('strong')
    act(() => appStore.set(pumpFlowAtom, 'gentle'))
    act(() => vi.advanceTimersByTime(AUTOSAVE_MS))
    expect(savedFlow()).toBe('gentle')
  })

  it('saves when the tab is hidden and when the page goes away', () => {
    seedSave()
    renderHook(() => useSaveLifecycle())
    act(() => appStore.set(pumpFlowAtom, 'strong'))
    setHidden(true)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(savedFlow()).toBe('strong')
    act(() => appStore.set(pumpFlowAtom, 'gentle'))
    act(() => void window.dispatchEvent(new Event('pagehide')))
    expect(savedFlow()).toBe('gentle')
  })
})

describe('useSaveLifecycle in manual mode', () => {
  it('never saves on a timer or on hide', () => {
    seedSave()
    appStore.set(saveModeAtom, 'manual')
    renderHook(() => useSaveLifecycle())
    act(() => appStore.set(pumpFlowAtom, 'strong'))
    act(() => vi.advanceTimersByTime(AUTOSAVE_MS * 3))
    setHidden(true)
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(savedFlow()).toBeUndefined()
    expect(appStore.get(unsavedAtom)).toBe(true)
    expect(appStore.get(nextSaveAtAtom)).toBeNull()
  })

  it('asks before leaving only while changes are unsaved', () => {
    seedSave()
    appStore.set(saveModeAtom, 'manual')
    renderHook(() => useSaveLifecycle())
    const clean = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(clean)
    expect(clean.defaultPrevented).toBe(false)
    act(() => appStore.set(pumpFlowAtom, 'strong'))
    const dirty = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(dirty)
    expect(dirty.defaultPrevented).toBe(true)
  })

  it('saves pending changes at once on a switch back to auto', () => {
    seedSave()
    appStore.set(saveModeAtom, 'manual')
    renderHook(() => useSaveLifecycle())
    act(() => appStore.set(pumpFlowAtom, 'strong'))
    act(() => appStore.set(saveModeAtom, 'auto'))
    expect(savedFlow()).toBe('strong')
    expect(appStore.get(unsavedAtom)).toBe(false)
  })
})

describe('the save shortcut', () => {
  it('Ctrl+S and Cmd+S save in either mode and block the browser dialog', () => {
    seedSave()
    appStore.set(saveModeAtom, 'manual')
    renderHook(() => useSaveLifecycle())
    act(() => appStore.set(pumpFlowAtom, 'strong'))
    const ctrl = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true })
    act(() => void window.dispatchEvent(ctrl))
    expect(ctrl.defaultPrevented).toBe(true)
    expect(savedFlow()).toBe('strong')
    act(() => appStore.set(pumpFlowAtom, 'gentle'))
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', metaKey: true })))
    expect(savedFlow()).toBe('gentle')
  })

  it('ignores a plain S', () => {
    seedSave()
    renderHook(() => useSaveLifecycle())
    act(() => appStore.set(pumpFlowAtom, 'strong'))
    act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 's' })))
    expect(savedFlow()).toBeUndefined()
  })
})
