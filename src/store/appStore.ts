import { getDefaultStore, type Store } from 'jotai'
import { hydrateSaveMode } from './save'
import { bindStudioStorage } from './studio'
import { hydrateViewPrefs } from './view'

export type AppStore = Store

/**
 * The app's one jotai store. It is jotai's default store, so components rendered without a
 * `<Provider>` read the same atoms the engine and hooks write through `appStore.get/set/sub`.
 * Importing this module loads the studio save from localStorage; the save controller writes it.
 */
export const appStore: AppStore = getDefaultStore()

bindStudioStorage(appStore, globalThis.localStorage)
hydrateViewPrefs(appStore, globalThis.localStorage)
hydrateSaveMode(appStore, globalThis.localStorage)
