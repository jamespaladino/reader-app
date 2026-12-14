// The app was called Folio, and kept its settings and demo data in this browser under `folio-` keys. Copies them to
// the `bolster-` keys once, at startup, so nothing is lost; the old keys are then removed. The demo Notebook's
// IndexedDB database is copied the same way (see notebook/local.ts).
export const previousPrefix = 'folio-'
export const prefix = 'bolster-'

export function renameStoredKeys(storage: Storage = localStorage) {
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => !!key?.startsWith(previousPrefix))
  for (const key of keys) {
    const renamed = prefix + key.slice(previousPrefix.length)
    const value = storage.getItem(key)
    if (value !== null && storage.getItem(renamed) === null) storage.setItem(renamed, value)
    storage.removeItem(key)
  }
}
