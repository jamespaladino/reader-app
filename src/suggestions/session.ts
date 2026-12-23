// What the Suggestions page has saved and is waiting for. One session lasts as long as the app is open, so leaving the
// page doesn't lose a request that's been paid for, start it twice, or leave an old copy of the feedback behind.
import { blankReading, changeStatus, localToday, type Entry } from '../library'
import { batchSize } from '../open-library'
import { answersTarget, readingTarget } from './nutrition'
import { applyAction, needsMore, newPool, refill, settle, undoDecline } from './pool'
import { sameAnswers } from './questions'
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
  failure?: { message: string; retry?: () => void }
}

export const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'

export function workIdOf({ book }: Entry, saved: Saved) { return linkedWorkId(book) ?? saved.matches[matchKey(book)] }

export function createSession(services: Services) {
  let state: SessionState = { saved: services.load(), classifications: {}, finding: {} }
  let entries: Entry[] = []
  const listeners = new Set<() => void>()
  const set = (change: Partial<SessionState>) => { state = { ...state, ...change }; listeners.forEach(listener => listener()) }

  const workId = (entry: Entry) => workIdOf(entry, state.saved)
  const classificationOf = (entry: Entry) => state.classifications[workId(entry) ?? '']
  const learn = (found: Record<string, Classification>) => set({ classifications: { ...state.classifications, ...found } })

  // Changes what's saved, starting from storage because another tab may have written since.
  function update(change: (saved: Saved) => Saved) {
    const stored = services.load()
    const next = settle(change(stored), { entries, classify: classificationOf })
    if (next !== stored) services.save(next)
    if (next !== state.saved) set({ saved: next })
  }

  function targetFor(id: SetId, answers: Answers) {
    const classified = entries.flatMap(entry => {
      const classification = entry.status === 'finished' && classificationOf(entry)
      return classification ? [{ entry, classification }] : []
    })
    const reading = readingTarget(classified, Number(localToday().slice(0, 4)))
    return id === 'answers' ? answersTarget(reading, answers) : reading
  }

  async function classify() {
    if (state.classifying) return
    const todo = entries.filter(entry => entry.status === 'finished' && workId(entry) !== null && !classificationOf(entry))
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
        const results = await services.classify(rest.slice(at, at + classifyBatch))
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
    set({ failure: undefined, finding: { ...state.finding, [id]: kind } })
    try {
      await services.alone(id, async () => {
        update(current => current)
        const before = state.saved
        // Another tab may have just filled it.
        if (kind === 'more' && !needsMore(before.pools[id])) return
        const answers = id === 'answers' ? kind === 'set' ? before.answers : before.pools.answers?.answers ?? {} : undefined
        const target = targetFor(id, answers ?? {})
        const candidates: Candidate[] = await services.suggest(readerSummary(entries, before, target, answers))
        update(current => {
          const pool = current.pools[id]
          return { ...current, pools: { ...current.pools,
            [id]: kind === 'more' && pool ? refill(pool, target, candidates) : newPool(target, candidates, answers) } }
        })
        if (needsMore(state.saved.pools[id])) throw new Error("Couldn't find enough new books. Try again.")
      })
    } catch (error) {
      // A set that's short asks for more by itself once the error clears.
      set({ failure: { message: message(error), retry: needsMore(state.saved.pools[id]) ? undefined : () => void find(id, kind) } })
    } finally {
      set({ finding: { ...state.finding, [id]: undefined } })
    }
  }

  // Shows a kind of set, and finds one only if there isn't one already.
  function show(id: SetId) {
    update(current => ({ ...current, showing: id }))
    const pool = state.saved.pools[id]
    if (!pool || (id === 'answers' && !sameAnswers(pool.answers, state.saved.answers))) void find(id, 'set')
  }

  const act: SuggestionsModel['act'] = async (id, workId, action, extra) => {
    const pool = state.saved.pools[id]
    const candidate = pool?.candidates.find(item => item.workId === workId)
    if (!pool || !candidate) return
    const index = pool.shown.indexOf(workId)
    if (action === 'read') await services.addBook(candidate.book, { ...blankReading, ...extra, status: 'finished' })
    if (action === 'reading') await services.addBook(candidate.book, changeStatus(blankReading, 'reading'))
    if (action === 'want') await services.addBook(candidate.book, blankReading)
    update(current => applyAction(current, id, workId, action, extra?.rating))
    if (action === 'no') return () => update(current => undoDecline(current, { set: id, poolId: pool.id, index, candidate }))
  }

  return {
    get: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    // The library as it is now, for work that finishes after the page has changed.
    setEntries(next: Entry[]) { entries = next },
    // Classifications are fetched again each time the page opens, unless some are on their way.
    open() { if (!state.classifying) set({ classifications: {} }); update(current => current) },
    fail(error: unknown, retry: () => void) { set({ failure: { message: message(error), retry } }) },
    retry() { const failure = state.failure; set({ failure: undefined }); failure?.retry?.() },
    update, learn, targetFor, classify, find, show, act,
  }
}
