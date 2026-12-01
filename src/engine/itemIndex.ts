import type { PlacedItem } from '@/data/types'

/** The world's items, as the array or as a uid index built from it by `itemIndex`. */
export type ItemLookup = readonly PlacedItem[] | ReadonlyMap<string, PlacedItem>

/**
 * Maps each uid to its item, so a per-frame pass looks items up in O(1) instead of scanning the array.
 * Build it once at the top of the pass and pass it down. On a repeated uid the first item wins, as with
 * `Array.find`.
 */
export function itemIndex(items: readonly PlacedItem[]): ReadonlyMap<string, PlacedItem> {
  const index = new Map<string, PlacedItem>()
  for (const item of items) if (!index.has(item.uid)) index.set(item.uid, item)
  return index
}

function isIndex(items: ItemLookup): items is ReadonlyMap<string, PlacedItem> {
  return items instanceof Map
}

/** The item with `uid`, from either an index or the plain array; undefined if absent or with no items. */
export function lookupItem(items: ItemLookup | undefined, uid: string): PlacedItem | undefined {
  if (!items) return undefined
  return isIndex(items) ? items.get(uid) : items.find((i) => i.uid === uid)
}
