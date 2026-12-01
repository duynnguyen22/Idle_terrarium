import { createStore } from 'jotai'
import { describe, expect, it } from 'vitest'
import { SAVE_MODE_KEY, hydrateSaveMode, saveModeAtom } from '@/store/save'

function memoryStorage(init: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(init))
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

const blocked = () => {
  throw new Error('blocked')
}

describe('save mode preference', () => {
  it('defaults to auto-save', () => {
    const store = createStore()
    hydrateSaveMode(store, memoryStorage())
    expect(store.get(saveModeAtom)).toBe('auto')
  })

  it('loads a saved manual mode and ignores anything else', () => {
    const a = createStore()
    hydrateSaveMode(a, memoryStorage({ [SAVE_MODE_KEY]: '"manual"' }))
    expect(a.get(saveModeAtom)).toBe('manual')
    const b = createStore()
    hydrateSaveMode(b, memoryStorage({ [SAVE_MODE_KEY]: '"sometimes"' }))
    expect(b.get(saveModeAtom)).toBe('auto')
    const c = createStore()
    hydrateSaveMode(c, memoryStorage({ [SAVE_MODE_KEY]: '{oops' }))
    expect(c.get(saveModeAtom)).toBe('auto')
  })

  it('writes each change under its own key until unsubscribed', () => {
    const store = createStore()
    const storage = memoryStorage()
    const off = hydrateSaveMode(store, storage)
    store.set(saveModeAtom, 'manual')
    expect(storage.getItem(SAVE_MODE_KEY)).toBe('"manual"')
    off()
    store.set(saveModeAtom, 'auto')
    expect(storage.getItem(SAVE_MODE_KEY)).toBe('"manual"')
  })

  it('survives blocked storage', () => {
    const store = createStore()
    const throwing: Storage = {
      length: 0,
      clear: blocked,
      getItem: blocked,
      key: () => null,
      removeItem: blocked,
      setItem: blocked,
    }
    expect(() => hydrateSaveMode(store, throwing)).not.toThrow()
    expect(() => store.set(saveModeAtom, 'manual')).not.toThrow()
    expect(store.get(saveModeAtom)).toBe('manual')
  })
})
