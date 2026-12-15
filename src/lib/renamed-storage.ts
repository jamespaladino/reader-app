// The app was called Folio and then Bolster, and kept its settings and demo data in this browser under `folio-` and
// `bolster-` keys. Copies them to the `holster-` keys once, at startup, so nothing is lost; the old keys are then
// removed. The newer name comes first, so its values win. The demo Notebook's IndexedDB database is copied the same way
// (see notebook/local.ts).
export const previousPrefixes = ['bolster-', 'folio-']
export const prefix = 'holster-'

export function renameStoredKeys(storage: Storage = localStorage) {
  for (const previousPrefix of previousPrefixes) {
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => !!key?.startsWith(previousPrefix))
    for (const key of keys) {
      const renamed = prefix + key.slice(previousPrefix.length)
      const value = storage.getItem(key)
      if (value !== null && storage.getItem(renamed) === null) storage.setItem(renamed, value)
      storage.removeItem(key)
    }
  }
}
