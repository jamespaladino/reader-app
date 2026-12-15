// The app was renamed from Folio to Bolster to Holster: data kept in the browser under the old names must carry over.
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { renameStoredKeys } from '../src/lib/renamed-storage'
import { createLocalNotebook } from '../src/notebook/local'
import { openDatabase, transact } from '../src/notebook/db'

function memoryStorage(values: Record<string, string>): Storage {
  const map = new Map(Object.entries(values))
  return {
    get length() { return map.size },
    key: index => [...map.keys()][index] ?? null,
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => { map.set(key, String(value)) },
    removeItem: key => { map.delete(key) },
    clear: () => map.clear(),
  }
}

describe('renamed storage', () => {
  it('moves folio- and bolster- keys to holster- keys without overwriting newer values', () => {
    const storage = memoryStorage({
      'folio-theme': 'light',
      'bolster-theme': 'dark',
      'folio-reading-profile-v1:user-1': '{"genres":{}}',
      'folio-sidebar': 'collapsed',
      'holster-sidebar': 'expanded',
      'other-key': 'kept',
    })
    renameStoredKeys(storage)
    expect(storage.getItem('holster-theme')).toBe('dark')
    expect(storage.getItem('holster-reading-profile-v1:user-1')).toBe('{"genres":{}}')
    expect(storage.getItem('holster-sidebar')).toBe('expanded')
    expect(storage.getItem('other-key')).toBe('kept')
    expect(Array.from({ length: storage.length }, (_, index) => storage.key(index)).some(key => /^(folio|bolster)-/.test(key ?? ''))).toBe(false)
  })

  it('copies the demo Notebook from its old database once', async () => {
    const factory = new IDBFactory()
    const time = '2026-01-01T00:00:00.000Z'
    const old = await openDatabase('folio-notebook:demo', factory)
    await transact(old, ['passages', 'entries', 'meta'], 'readwrite', stores => {
      stores.meta.put({ key: 'legacy-import', at: time, count: 0 })
      stores.passages.put({ id: 'p', bookId: 'b', correctedText: 'Words', captureMethod: 'manual', createdAt: time, updatedAt: time })
      stores.entries.put({ id: 'h', bookId: 'b', type: 'highlight', title: 'Words', passageIds: ['p'], createdAt: time, updatedAt: time })
    })
    old.close()
    const storage = { getItem: () => null }
    const notebook = createLocalNotebook('demo', { factory, storage })
    expect((await notebook.listAllEntries()).map(entry => entry.id)).toEqual(['h'])
    await notebook.deleteEntry('h')
    // Opening again doesn't copy the old records back.
    expect(await createLocalNotebook('demo', { factory, storage }).listAllEntries()).toEqual([])
  })

  it('prefers the Bolster Notebook over the older Folio one', async () => {
    const factory = new IDBFactory()
    const time = '2026-01-01T00:00:00.000Z'
    for (const [name, id] of [['folio-notebook:demo', 'old'], ['bolster-notebook:demo', 'newer']]) {
      const db = await openDatabase(name, factory)
      await transact(db, ['passages', 'entries', 'meta'], 'readwrite', stores => {
        stores.meta.put({ key: 'legacy-import', at: time, count: 0 })
        stores.entries.put({ id, bookId: 'b', type: 'highlight', title: id, passageIds: [], createdAt: time, updatedAt: time })
      })
      db.close()
    }
    const notebook = createLocalNotebook('demo', { factory, storage: { getItem: () => null } })
    expect((await notebook.listAllEntries()).map(entry => entry.id)).toEqual(['newer'])
  })
})
