// Where the page's data comes from: the companion server, Open Library, the shared classifications and this browser.
import { companionStatus, companionUsage, postCompanion } from '../ai/client'
import type { UsageSummary } from '../ai/types'
import { normalize, type Metadata, type Reading } from '../library'
import { batchSize, bestMatch, findMatch, searchMany } from '../open-library'
import { createClassificationStore } from './classification-store'
import { upgrade } from './pool'
import type { ClassifyResponse, SuggestRequest, SuggestResponse, SummaryResponse } from './requests'
import { blankSaved, type Candidate, type Classification, type RunOutput, type Saved } from './types'

export type Services = {
  load(): Saved
  save(saved: Saved): void
  // Calls back when another tab saves. Returns how to stop.
  onChange(changed: () => void): () => void
  // Runs the work unless another tab is already doing it.
  alone(name: string, work: () => Promise<void>): Promise<void>
  // Why AI requests can't be made from here, if they can't, and whether answers are made up.
  status(): Promise<{ unavailable?: string; mock: boolean }>
  // Saved classifications, by work ID.
  classifications(workIds: string[]): Promise<Record<string, Classification>>
  // Classifies up to one batch of books and saves the results. Batches of one run share its ID.
  classify(books: { workId: string; book: Metadata }[], run: string): Promise<Record<string, Classification>>
  // Looks up up to one batch of books on Open Library: a work ID, or null when nothing matched, by matchKey.
  match(books: Metadata[]): Promise<Record<string, string | null>>
  // Candidates that exist on Open Library.
  // `timed` hears how long the AI took, then finding the books and saving them, and which run paid for the answer: an
  // earlier one when a step after it failed.
  suggest(request: SuggestRequest, timed?: (aiMs: number, restMs: number, run?: string) => void, run?: string): Promise<Candidate[]>
  // Why the books for a request suit the reader. `write` hears it as far as it's written.
  summarize(request: SuggestRequest, write: (text: string) => void, run?: string): Promise<string>
  addBook(book: Metadata, reading: Reading): Promise<void>
  // What the latest runs came back with, newest first. Keeping one replaces what was kept for the same run.
  outputs(): RunOutput[]
  keepOutput(output: RunOutput): void
  // What requests have cost.
  usage(): Promise<UsageSummary>
}

export const workIdPattern = /^OL\d+W$/
export function linkedWorkId(book: Metadata) {
  return book.external_source === 'open_library' && workIdPattern.test(book.external_id ?? '') ? book.external_id : null
}

// By title and author rather than by entry, so a corrected book is looked up again.
export const matchKey = ({ title, authors }: Metadata) => [title, ...authors].map(normalize).join('|')

// Open Library allows about one request a second, so each search waits for its turn.
let nextSearch = 0
async function turn() {
  const now = Date.now(), at = Math.max(now, nextSearch)
  nextSearch = at + 1000
  if (at > now) await new Promise(resolve => setTimeout(resolve, at - now))
}

// Finds each book on Open Library: shared searches first, then one of its own for any they missed, until `enough` are
// found.
async function findBooks(books: Metadata[], enough = books.length) {
  const found: (Metadata | undefined)[] = Array(books.length).fill(undefined)
  const count = () => found.filter(Boolean).length
  const accept = (book: Metadata | undefined) => book && linkedWorkId(book) ? book : undefined
  for (let start = 0; start < books.length; start += batchSize) {
    await turn()
    const batch = books.slice(start, start + batchSize)
    const results = await searchMany(batch)
    batch.forEach((book, index) => { found[start + index] = accept(bestMatch(book, results)?.book) })
  }
  for (const [index, book] of books.entries()) {
    if (count() >= enough) break
    if (found[index]) continue
    await turn()
    found[index] = accept((await findMatch(book)).match?.book)
  }
  return found
}

// Open Library's capitals and accents vary ("wind, sand and stars"), so where only those differ, the suggestion's are kept.
export function tidyNames(book: Metadata, { title, author }: { title: string; author: string }): Metadata {
  const tidy = (found: string, suggested: string) => normalize(found) === normalize(suggested) ? suggested : found
  return { ...book, title: tidy(book.title, title), authors: book.authors.map(name => tidy(name, author)) }
}

// About 25 KB each, and browsers allow around 5 MB.
const runLimit = 30
export const keepRun = (runs: RunOutput[], output: RunOutput) =>
  [output, ...runs.filter(item => item.run !== output.run)].sort((a, b) => b.at.localeCompare(a.at)).slice(0, runLimit)

// Enough for the five showing and a few replacements without a slow search for every book the first pass missed.
const enoughCandidates = 10

export function createServices(account: string, userId: string | undefined, blank: Metadata, addBook: Services['addBook']): Services {
  const key = 'holster-suggestions-v1:' + account
  // Apart from what's saved for the page, which is written far more often.
  const runsKey = 'holster-suggestion-runs-v1:' + account
  let lastRuns: { stored: string | null; runs: RunOutput[] } = { stored: null, runs: [] }
  let status: ReturnType<typeof companionStatus> | undefined
  // The same object until storage changes, so an unchanged load can be told apart.
  let last: { stored: string | null; saved: Saved } = { stored: null, saved: blankSaved }
  // Made-up answers never go in the shared table, even if the server changed mode after the page opened.
  const keep = (model: string, items: Record<string, Classification>) => createClassificationStore(userId, model === 'mock').save(items)
  // Answers that have been paid for but not used yet, so trying again after a later step fails doesn't pay twice.
  const unused = new Map<string, { response: unknown; aiMs: number; run?: string }>()
  async function ask<Response, Result>(path: string, request: unknown, use: (response: Response) => Promise<Result>, run?: string, timed?: (aiMs: number, restMs: number, run?: string) => void) {
    const id = path + JSON.stringify(request)
    const began = Date.now()
    const answer = unused.get(id) ?? { response: await postCompanion<Response>(path, request, run), aiMs: Date.now() - began, run }
    unused.set(id, answer)
    const answered = Date.now()
    const result = await use(answer.response as Response)
    unused.delete(id)
    timed?.(answer.aiMs, Date.now() - answered, answer.run)
    return result
  }
  // The latest summary, so trying the same search again doesn't pay for it twice.
  let summarized: { id: string; summary: string } | undefined
  return {
    load() {
      const stored = localStorage.getItem(key)
      if (stored !== last.stored) {
        const saved = stored ? JSON.parse(stored) as Saved : blankSaved
        last = { stored, saved: saved.version === 1 ? upgrade(saved) : blankSaved }
      }
      return last.saved
    },
    save(saved) {
      const stored = JSON.stringify(saved)
      localStorage.setItem(key, stored)
      last = { stored, saved }
    },
    onChange(changed) {
      const listen = (event: StorageEvent) => { if (event.key === key || event.key === runsKey) changed() }
      window.addEventListener('storage', listen)
      return () => window.removeEventListener('storage', listen)
    },
    // Locks need a secure page, so over plain http on another device the work just runs.
    alone: (name, work) => navigator.locks
      ? navigator.locks.request(key + ':' + name, { ifAvailable: true }, async lock => { if (lock) await work() })
      : work(),
    async status() {
      status = companionStatus()
      const { available, locked, message, provider } = await status
      return { mock: provider === 'mock', unavailable: !available ? message ?? 'The companion server is not running. Start Holster with npm run dev.'
        : locked ? 'Ask a question on any book’s page and enter the access code there to use recommendations on this device.' : undefined }
    },
    async classifications(workIds) {
      const { provider } = await (status ??= companionStatus())
      return createClassificationStore(userId, provider === 'mock').load(workIds)
    },
    async classify(books, run) {
      const request = { books: books.map(({ workId, book }) => ({
        id: workId, title: book.title, authors: book.authors.slice(0, 5), description: book.description?.slice(0, 800) || undefined, genres: book.genres.slice(0, 8),
      })) }
      return ask('/classify', request, ({ model, books: results }: ClassifyResponse) =>
        keep(model, Object.fromEntries(results.map(({ id, ...result }) => [id, { ...result, model }]))), run)
    },
    async match(books) {
      const found = await findBooks(books)
      return Object.fromEntries(books.map((book, index) => [matchKey(book), found[index]?.external_id ?? null]))
    },
    suggest: (request, timed, run) => ask('/suggest', request, async ({ model, books }: SuggestResponse) => {
      const found = await findBooks(books.map(item => ({ ...blank, title: item.title, authors: [item.author] })), enoughCandidates)
      const candidates = new Map<string, Candidate>()
      books.forEach(({ weights, benefits, rationale, genres, reason }, index) => {
        const book = found[index]
        if (book?.external_id && !candidates.has(book.external_id))
          candidates.set(book.external_id, { workId: book.external_id, book: tidyNames(book, books[index]), genres, reason, classification: { weights, benefits, rationale, model } })
      })
      // A work that's already classified keeps its classification.
      const saved = await keep(model, Object.fromEntries([...candidates].map(([id, candidate]) => [id, candidate.classification])))
      return [...candidates.values()].map(candidate => ({ ...candidate, classification: saved[candidate.workId] ?? candidate.classification }))
    }, run, timed),
    async summarize(request, write, run) {
      const id = JSON.stringify(request)
      if (summarized?.id !== id) {
        let written = ''
        const { summary } = await postCompanion<SummaryResponse>('/summary', request, run, text => { written += text; write(written) })
        summarized = { id, summary }
      }
      write(summarized.summary)
      return summarized.summary
    },
    addBook,
    outputs() {
      const stored = localStorage.getItem(runsKey)
      if (stored !== lastRuns.stored) lastRuns = { stored, runs: stored ? JSON.parse(stored) as RunOutput[] : [] }
      return lastRuns.runs
    },
    keepOutput(output) {
      const runs = keepRun(this.outputs(), output)
      const stored = JSON.stringify(runs)
      // Only a record, so a full browser store mustn't fail the search it's about.
      try { localStorage.setItem(runsKey, stored) } catch { return }
      lastRuns = { stored, runs }
    },
    usage: companionUsage,
  }
}
