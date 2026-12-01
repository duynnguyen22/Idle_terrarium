import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { SaveDock } from '@/components/stage/SaveDock'
import { appStore } from '@/store/appStore'
import { layoutModeAtom } from '@/store/layout'
import { lastSavedAtAtom, saveFailedAtom, saveModeAtom, unsavedAtom } from '@/store/save'
import {
  STUDIO_STORAGE_KEY,
  createDefaultState,
  patchStudioAtom,
  relaxModeAtom,
} from '@/store/studio'

const click = (el: HTMLElement) => act(() => void fireEvent.click(el))
const status = () => screen.getByRole('status')

beforeEach(() => {
  localStorage.clear()
  appStore.set(patchStudioAtom, createDefaultState())
  appStore.set(relaxModeAtom, false)
  appStore.set(layoutModeAtom, 'desktop')
  appStore.set(saveModeAtom, 'auto')
  appStore.set(lastSavedAtAtom, null)
  appStore.set(unsavedAtom, false)
  appStore.set(saveFailedAtom, false)
})

describe('SaveDock', () => {
  it('starts on auto-save with the knob right and no Save button', () => {
    render(<SaveDock />)
    const toggle = screen.getByRole('switch', { name: 'Auto-save' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('save-switch-track').className).toContain('bg-forest-deep')
    expect(status().textContent).toBe('Saves every 2 min')
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('switching left to manual shows the Save button, which saves', () => {
    render(<SaveDock />)
    click(screen.getByRole('switch', { name: 'Auto-save' }))
    expect(appStore.get(saveModeAtom)).toBe('manual')
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
    expect(status().textContent).toBe('All saved')
    act(() => appStore.set(unsavedAtom, true))
    expect(status().textContent).toBe('Unsaved changes')
    click(screen.getByRole('button', { name: 'Save' }))
    expect(localStorage.getItem(STUDIO_STORAGE_KEY)).not.toBeNull()
    expect(status().textContent).toBe('Saved just now')
  })

  it('reports a failed save', () => {
    render(<SaveDock />)
    act(() => appStore.set(saveFailedAtom, true))
    expect(status().textContent).toBe('Not saved')
  })

  it('stays out of relax mode', () => {
    appStore.set(relaxModeAtom, true)
    render(<SaveDock />)
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('on a phone names only the side in force and keeps the status for screen readers', () => {
    appStore.set(layoutModeAtom, 'phone')
    render(<SaveDock />)
    expect(status().className).toContain('sr-only')
    expect(screen.getByText('Auto')).toBeInTheDocument()
    expect(screen.queryByText('Manual')).toBeNull()
    click(screen.getByRole('switch', { name: 'Auto-save' }))
    expect(screen.getByText('Manual')).toBeInTheDocument()
    expect(screen.queryByText('Auto')).toBeNull()
  })
})
