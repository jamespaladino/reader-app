// Where the page's data comes from: the companion server, Open Library, the shared classifications and this browser.
import { companionStatus, postCompanion } from '../ai/client'
import { normalize, type Entry, type Metadata, type Reading } from '../library'
import { batchSize, bestMatch, findMatch, searchMany } from '../open-library'
import { createClassificationStore } from './classification-store'
import type { ClassifyResponse, SuggestRequest, SuggestResponse } from './requests'
import { blankSaved, type Candidate, type Classification, type Saved } from './types'

export type Services = {
  load(): Saved
  save(saved: Saved): void
  // Why AI requests can't be made from here, if they can't, and whether answers are made up.
  status(): Promise<{ unavailable?: string; mock: boolean }>
  // Saved classifications, by work ID.
  classifications(workIds: string[]): Promise<Record<string, Classification>>
  // Classifies up to one batch of books and saves the results.
  classify(books: { workId: string; book: Metadata }[]): Promise<Record<string, Classification>>
  // Looks up up to one batch of books on Open Library: a work ID, or null when nothing matched.
  match(entries: Entry[]): Promise<Record<string, string | null>>
  // Candidates that exist on Open Library.
  suggest(request: SuggestRequest): Promise<Candidate[]>
  addBook(book: Metadata, reading: Reading): Promise<void>
}

export const workIdPattern = /^OL\d+W$/
export function linkedWorkId(book: Metadata) {
  return book.external_source === 'open_library' && workIdPattern.test(book.external_id ?? '') ? book.external_id : null
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

// Finds each book on Open Library: shared searches first, then one of its own for any they missed, until `enough` are
// found. Open Library allows about one request a second.
async function findBooks(books: Metadata[], enough = books.length) {
  const found: (Metadata | undefined)[] = Array(books.length).fill(undefined)
  const count = () => found.filter(Boolean).length
  let first = true
  const pause = async () => { if (!first) await wait(1000); first = false }
  const accept = (book: Metadata | undefined) => book && linkedWorkId(book) ? book : undefined
  for (let start = 0; start < books.length; start += batchSize) {
    await pause()
    const batch = books.slice(start, start + batchSize)
    const results = await searchMany(batch)
    batch.forEach((book, index) => { found[start + index] = accept(bestMatch(book, results)?.book) })
  }
  for (const [index, book] of books.entries()) {
    if (count() >= enough) break
    if (found[index]) continue
    await pause()
    found[index] = accept((await findMatch(book)).match?.book)
  }
  return found
}

// Open Library's capitals and accents vary ("wind, sand and stars"), so where only those differ, the suggestion's are kept.
export function tidyNames(book: Metadata, { title, author }: { title: string; author: string }): Metadata {
  const tidy = (found: string, suggested: string) => normalize(found) === normalize(suggested) ? suggested : found
  return { ...book, title: tidy(book.title, title), authors: book.authors.map(name => tidy(name, author)) }
}

// Enough for the five showing and a few replacements without a slow search for every book the first pass missed.
const enoughCandidates = 10

export function createServices(account: string, userId: string | undefined, blank: Metadata, addBook: Services['addBook']): Services {
  const key = 'holster-suggestions-v1:' + account
  const status = companionStatus()
  const store = status.then(({ provider }) => createClassificationStore(userId, provider === 'mock'))
  return {
    load() {
      const stored = localStorage.getItem(key)
      const saved = stored ? JSON.parse(stored) as Saved : blankSaved
      return saved.version === 1 ? saved : blankSaved
    },
    save(saved) { localStorage.setItem(key, JSON.stringify(saved)) },
    async status() {
      const { available, locked, message, provider } = await status
      return { mock: provider === 'mock', unavailable: !available ? message ?? 'The companion server is not running. Start Holster with npm run dev.'
        : locked ? 'Ask a question on any book’s page and enter the access code there to use suggestions on this device.' : undefined }
    },
    classifications: async workIds => (await store).load(workIds),
    async classify(books) {
      const { model, books: results } = await postCompanion<ClassifyResponse>('/classify', { books: books.map(({ workId, book }) => ({
        id: workId, title: book.title, authors: book.authors.slice(0, 5), description: book.description?.slice(0, 800) || undefined, genres: book.genres.slice(0, 8),
      })) })
      return (await store).save(Object.fromEntries(results.map(({ id, ...result }) => [id, { ...result, model }])))
    },
    async match(entries) {
      const found = await findBooks(entries.map(entry => entry.book))
      return Object.fromEntries(entries.map((entry, index) => [entry.id, found[index]?.external_id ?? null]))
    },
    async suggest(request) {
      const { model, books } = await postCompanion<SuggestResponse>('/suggest', request)
      const found = await findBooks(books.map(item => ({ ...blank, title: item.title, authors: [item.author] })), enoughCandidates)
      const candidates = new Map<string, Candidate>()
      books.forEach(({ weights, benefits, rationale, genres, reason }, index) => {
        const book = found[index]
        if (book?.external_id && !candidates.has(book.external_id))
          candidates.set(book.external_id, { workId: book.external_id, book: tidyNames(book, books[index]), genres, reason, classification: { weights, benefits, rationale, model } })
      })
      // A work that's already classified keeps its classification.
      const saved = await (await store).save(Object.fromEntries([...candidates].map(([id, candidate]) => [id, candidate.classification])))
      return [...candidates.values()].map(candidate => ({ ...candidate, classification: saved[candidate.workId] ?? candidate.classification }))
    },
    addBook,
  }
}
