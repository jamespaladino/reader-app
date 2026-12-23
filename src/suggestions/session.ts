// What the Suggestions page has saved and is waiting for. One session lasts as long as the app is open, so leaving the
// page doesn't lose a request that's been paid for, start it twice, or leave an old copy of the feedback behind.
import { blankReading, changeStatus, localToday, type Entry } from '../library'
import { batchSize } from '../open-library'
import { answersMix, answersTarget, readingTarget, recentShare } from './nutrition'
import { clearPlace, currentPool, diagnose, excluded, isAdding, needsMore, newPool, putBack, recordFeedback, refill, settle, undoDecline } from './pool'
import { readerSummary } from './reader'
import { classifyBatch } from './requests'
import { linkedWorkId, matchKey, type Services } from './services'
import type { Answers, Candidate, Classification, Saved, SetId, SuggestionsModel } from './types'

export type SessionState = {
  saved: Saved
  classifications: Record<string, Classification>
  classifying?: { done: number; total: number }
  // A whole new set, or more candidates for one that's showing.
  finding: Partial<Record<SetId, 'set' | 'more'>>
  // AI requests finished since the app opened, whether or not they worked.
  requests: number
  failure?: { message: string; retry?: () => void }
}

export const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'

export function workIdOf({ book }: Entry, saved: Saved) { return linkedWorkId(book) ?? saved.matches[matchKey(book)] }

export function createSession(services: Services) {
  let state: SessionState = { saved: services.load(), classifications: {}, finding: {}, requests: 0 }
  let entries: Entry[] = []
  // Books being added to the library. Kept in memory only: if the app closes first, the book can be suggested again.
  const adding = new Set<Candidate>()
  const listeners = new Set<() => void>()
  const set = (change: Partial<SessionState>) => { state = { ...state, ...change }; listeners.forEach(listener => listener()) }

  const workId = (entry: Entry) => workIdOf(entry, state.saved)
  const classificationOf = (entry: Entry) => state.classifications[workId(entry) ?? '']
  const learn = (found: Record<string, Classification>) => set({ classifications: { ...state.classifications, ...found } })

  const counted = <Result>(request: Promise<Result>) => request.finally(() => set({ requests: state.requests + 1 }))

  // Changes what's saved, starting from storage because another tab may have written since.
  function update(change: (saved: Saved) => Saved) {
    const stored = services.load()
    const next = settle(change(stored), { entries, classify: classificationOf, adding })
    if (next !== stored) services.save(next)
    if (next !== state.saved) set({ saved: next })
  }

  function targetFor(answers?: Answers) {
    const classified = entries.flatMap(entry => {
      const classification = entry.status === 'finished' && classificationOf(entry)
      return classification ? [{ entry, classification }] : []
    })
    const year = Number(localToday().slice(0, 4))
    const reading = readingTarget(classified, year)
    return { ...recentShare(classified, year), reading, wanted: answers && answersMix(answers),
      target: answers ? answersTarget(reading, answers) : reading }
  }

  async function classify() {
    if (state.classifying) return
    const todo = entries.filter(entry => entry.status === 'finished' && workId(entry) !== null && !classificationOf(entry))
    // Not crypto.randomUUID, which needs a secure page.
    const run = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
    let done = 0
    const progress = (count: number) => { done += count; set({ classifying: { done, total: todo.length } }) }
    set({ failure: undefined })
    progress(0)
    try {
      // Books without a work ID are looked up first.
      const lookups = todo.filter(entry => workId(entry) === undefined)
      for (let at = 0; at < lookups.length; at += batchSize) {
        const batch = lookups.slice(at, at + batchSize)
        const matches = await services.match(batch.map(entry => entry.book))
        update(current => ({ ...current, matches: { ...current.matches, ...matches } }))
        progress(batch.filter(entry => matches[matchKey(entry.book)] === null).length)
      }
      const byWork = new Map(todo.flatMap(entry => { const id = workId(entry); return id ? [[id, entry.book] as const] : [] }))
      const shared = await services.classifications([...byWork.keys()])
      learn(shared)
      progress(todo.filter(entry => shared[workId(entry) ?? '']).length)
      const rest = [...byWork].filter(([id]) => !shared[id]).map(([workId, book]) => ({ workId, book }))
      for (let at = 0; at < rest.length; at += classifyBatch) {
        const results = await counted(services.classify(rest.slice(at, at + classifyBatch), run))
        if (!Object.keys(results).length) throw new Error('No books could be classified. Try again.')
        learn(results)
        progress(todo.filter(entry => results[workId(entry) ?? '']).length)
      }
    } catch (error) {
      set({ failure: { message: message(error), retry: () => void classify() } })
    } finally {
      set({ classifying: undefined })
    }
  }

  async function find(id: SetId, kind: 'set' | 'more') {
    if (state.finding[id]) return
    // Stays false when another tab is already doing it.
    let ran = false
    set({ failure: undefined, finding: { ...state.finding, [id]: kind } })
    try {
      await services.alone(id, async () => {
        ran = true
        update(current => current)
        const before = state.saved
        // Another tab may have just filled it.
        if (kind === 'more' && !needsMore(currentPool(before, id))) return
        const answers = id === 'answers' ? kind === 'set' ? before.answers : before.pools.answers?.answers ?? {} : undefined
        const { target, ...steps } = targetFor(answers)
        const sent = readerSummary(entries, before, target, answers)
        const candidates: Candidate[] = await counted(services.suggest(sent))
        update(current => {
          const pool = current.pools[id]
          return { ...current, pools: { ...current.pools,
            [id]: { ...kind === 'more' && pool ? refill(pool, target, candidates) : newPool(target, candidates, answers), 
              made: { ...steps, sent, at: new Date().toISOString(), kept: kind === 'more' ? pool?.shown.filter(id => id !== null) : undefined } } } }
        })
        if (needsMore(state.saved.pools[id])) throw new Error("Couldn't find enough new books. Try again.")
      })
    } catch (error) {
      // A set that's short asks for more by itself once the error clears. Otherwise trying again searches with the
      // answers as they are by then, which may have changed since.
      const pool = currentPool(state.saved, id)
      const wanted = kind === 'set' || (!pool && state.saved.showing === id)
      set({ failure: { message: message(error), retry: wanted && !needsMore(pool) ? search : undefined } })
    } finally {
      set({ finding: { ...state.finding, [id]: undefined } })
    }
    // Different answers were submitted in the meantime.
    if (ran && !state.failure && state.saved.showing === id && !currentPool(state.saved, id)) void find(id, 'set')
  }

  // With nothing answered, five from reading alone.
  const search = () => show(Object.values(state.saved.answers).some(Boolean) ? 'answers' : 'reading')

  // Shows a kind of set, and finds one only if there isn't one already.
  function show(id: SetId) {
    set({ failure: undefined })
    update(current => ({ ...current, showing: id }))
    if (!currentPool(state.saved, id)) void find(id, 'set')
  }

  // The book's place is filled straight away. Adding it to the library can take several seconds, so that carries on
  // behind, and the book comes back if it fails.
  const act: SuggestionsModel['act'] = async (id, workId, action, extra) => {
    const pool = state.saved.pools[id]
    const candidate = pool?.candidates.find(item => item.workId === workId)
    const index = pool?.shown.indexOf(workId) ?? -1
    // A book that has left its place can still be added, such as when an earlier one came back while its dialog was open.
    if (!pool || !candidate || isAdding(adding, candidate) || excluded(candidate, state.saved, entries)) throw new Error('This suggestion has already been replaced.')
    const placed = { set: id, poolId: pool.id, index, candidate }
    if (action === 'no') {
      update(current => recordFeedback(clearPlace(current, id, workId, true), id, candidate, 'no'))
      return () => update(current => undoDecline(current, placed))
    }
    adding.add(candidate)
    update(current => clearPlace(current, id, workId))
    try {
      await services.addBook(candidate.book, action === 'read' ? { ...blankReading, ...extra, status: 'finished' }
        : changeStatus(blankReading, action))
    } catch (error) {
      adding.delete(candidate)
      update(current => putBack(current, placed))
      throw error
    }
    adding.delete(candidate)
    update(current => recordFeedback(current, id, candidate, action, extra?.rating))
  }

  return {
    diagnose: (onPage?: SetId) => diagnose(state.saved, { entries, classify: classificationOf, adding }, onPage),
    get: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    // The library as it is now, for work that finishes after the page has changed.
    setEntries(next: Entry[]) { entries = next },
    // Classifications are fetched again each time the page opens, unless some are on their way.
    open() { if (!state.classifying) set({ classifications: {} }); update(current => current) },
    fail(error: unknown, retry: () => void) { set({ failure: { message: message(error), retry } }) },
    retry() { const failure = state.failure; set({ failure: undefined }); failure?.retry?.() },
    update, learn, targetFor, classify, find, show, search, act,
  }
}
