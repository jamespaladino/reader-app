import { afterEach, expect, it, vi } from 'vitest'
import { blankBook, blankReading, type Entry } from '../src/library'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function demoStore() {
  vi.stubEnv('VITE_SUPABASE_URL', '')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '')
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  })
  const { createStore } = await import('../src/store')
  return createStore
}

it('persists an empty demo library after deletion and keeps preferences', async () => {
  const createStore = await demoStore()
  const store = createStore()
  expect((await store.load()).entries.length).toBeGreaterThan(0)
  await store.preferences({ theme: 'dark', preferred_library_view: 'list' })
  await store.removeMany((await store.load()).entries)

  const reloaded = await createStore().load()
  expect(reloaded.entries).toEqual([])
  expect(reloaded.preferences).toMatchObject({ theme: 'dark', preferred_library_view: 'list' })
})

it('updates and removes only the selected books', async () => {
  const createStore = await demoStore()
  const store = createStore()
  const { entries } = await store.load()
  const [first, second, other] = entries
  await store.updateReadingMany([first.id, second.id], {
    status: 'finished', finished_at: null, finished_year: 2025,
  })
  const updated = (await createStore().load()).entries
  expect(updated.slice(0, 2).map(item => [item.status, item.finished_at, item.finished_year])).toEqual([
    ['finished', null, 2025], ['finished', null, 2025],
  ])
  expect(updated[2]).toEqual(other)

  await store.removeMany([first, second])
  expect((await createStore().load()).entries).toEqual(entries.slice(2))
})

it('adds many books at once, reporting each one that fails, and fills in details later', async () => {
  const createStore = await demoStore()
  const store = createStore()
  await store.removeMany((await store.load()).entries)
  const reading = { ...blankReading, status: 'want' as const }
  const results = await store.addMany([
    { book: { ...blankBook, title: 'Walden', authors: ['Henry David Thoreau'] }, reading },
    { book: { ...blankBook, title: 'Walden', authors: ['Henry David Thoreau'] }, reading },
    { book: { ...blankBook, title: 'Meditations', authors: ['Marcus Aurelius'] }, reading },
  ])
  expect(results.map(item => item instanceof Error ? item.message : item.book.title))
    .toEqual(['Walden', 'This book is already in your library.', 'Meditations'])
  const walden = results[0] as Entry
  await store.fillBook(walden.book_id, { ...walden.book, description: 'Life in the woods.', metadata_sources: { description: 'openlibrary' } })
  const saved = (await createStore().load()).entries.find(entry => entry.id === walden.id)!
  expect(saved.book).toMatchObject({ title: 'Walden', description: 'Life in the woods.', metadata_sources: { description: 'openlibrary' } })
})
