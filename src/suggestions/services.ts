// Where the page's data comes from: the companion server, Open Library, the shared classifications and this browser.
import { companionStatus, companionUsage, postCompanion, setMonthlyBudget } from '../ai/client'
import type { UsageSummary } from '../ai/types'
import type { Metadata, Reading } from '../library'
import { createClassificationStore } from './classification-store'
import { enoughCandidates, findBooks, matchKey, tidyNames } from './match'
import { upgrade } from './pool'
import type { ClassifyResponse, Need, SuggestRequest, SuggestResponse, SummaryResponse } from './requests'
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
  // `heard` is told how long the AI took, then finding the books and saving them, which run paid for the answer (an earlier
  // one when a step after it failed), and what it understood the prompt to need.
  suggest(request: SuggestRequest, heard?: (answer: { aiMs: number; restMs: number; run?: string; need?: Need }) => void, run?: string): Promise<Candidate[]>
  // Why the books for a request suit the reader. `write` hears it as far as it's written.
  summarize(request: SuggestRequest, write: (text: string) => void, run?: string): Promise<string>
  addBook(book: Metadata, reading: Reading): Promise<void>
  // What the latest runs came back with, newest first. Keeping one replaces what was kept for the same run.
  outputs(): RunOutput[]
  keepOutput(output: RunOutput): void
  // What requests have cost.
  usage(): Promise<UsageSummary>
  setBudget(limitUsd: number): Promise<UsageSummary>
}

// What outlasts a visit: the books found and the feedback, not what was asked.
const lasting = ({ answers: _answers, prompt: _prompt, way: _way, showing: _showing, began: _began, ...kept }: Saved) => kept

// About 25 KB each, and browsers allow around 5 MB.
const runLimit = 30
export const keepRun = (runs: RunOutput[], output: RunOutput) =>
  [output, ...runs.filter(item => item.run !== output.run)].sort((a, b) => b.at.localeCompare(a.at)).slice(0, runLimit)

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
  async function ask<Response, Result>(path: string, request: unknown, use: (response: Response) => Promise<Result>, run?: string, heard?: (answer: { aiMs: number; restMs: number; run?: string; response: Response }) => void) {
    const id = path + JSON.stringify(request)
    const began = Date.now()
    const answer = unused.get(id) ?? { response: await postCompanion<Response>(path, request, run), aiMs: Date.now() - began, run }
    unused.set(id, answer)
    const answered = Date.now()
    const result = await use(answer.response as Response)
    unused.delete(id)
    heard?.({ aiMs: answer.aiMs, restMs: Date.now() - answered, run: answer.run, response: answer.response as Response })
    return result
  }
  // The latest summary, so trying the same search again doesn't pay for it twice.
  let summarized: { id: string; summary: string } | undefined
  return {
    load() {
      const stored = localStorage.getItem(key)
      if (stored !== last.stored) {
        const saved = stored ? JSON.parse(stored) as Saved : blankSaved
        last = { stored, saved: saved.version === 1 ? { ...blankSaved, ...lasting(upgrade(saved)) } : blankSaved }
      }
      return last.saved
    },
    save(saved) {
      const stored = JSON.stringify(lasting(saved))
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
    suggest: (request, heard, run) => ask('/suggest', request, async ({ model, books }: SuggestResponse) => {
      const found = await findBooks(books.map(item => ({ ...blank, title: item.title, authors: [item.author] })), enoughCandidates)
      const candidates = new Map<string, Candidate>()
      books.forEach(({ weights, benefits, rationale, genres, reason, reach }, index) => {
        const book = found[index]
        if (book?.external_id && !candidates.has(book.external_id))
          candidates.set(book.external_id, { workId: book.external_id, book: tidyNames(book, books[index]), genres, reason, reach, benefits, classification: { weights, benefits, rationale, model } })
      })
      // A work that's already classified keeps its classification.
      const saved = await keep(model, Object.fromEntries([...candidates].map(([id, candidate]) => [id, candidate.classification])))
      return [...candidates.values()].map(candidate => ({ ...candidate, classification: saved[candidate.workId] ?? candidate.classification }))
    }, run, ({ response, ...took }) => heard?.({ ...took, need: response.need })),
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
    setBudget: setMonthlyBudget,
  }
}
