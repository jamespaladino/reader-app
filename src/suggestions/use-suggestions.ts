// Runs the Suggestions page: what's saved, the requests in progress, and what each control does.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { blankReading, duplicate, localToday, type Entry } from '../library'
import { answersTarget, averageWeights, describeDifference, nutritionRows, readingTarget } from './nutrition'
import { applyAction, describeResults, needsMore, newPool, refill, setSize, settle, undoDecline } from './pool'
import { sameAnswers } from './questions'
import { readerSummary } from './reader'
import { classifyBatch } from './requests'
import { linkedWorkId, type Services } from './services'
import type { Answers, Candidate, Classification, Saved, SetId, SetView, SuggestionsModel } from './types'
import { batchSize } from '../open-library'

const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'
const setIds = ['reading', 'answers'] as const
// A whole new set, or more candidates for one that's showing.
type Finding = Partial<Record<SetId, 'set' | 'more'>>

// `start` begins a request as the page opens, so the preview can show it in progress.
export function useSuggestions(entries: Entry[], services: Services, start?: 'classify' | 'suggest'): SuggestionsModel {
  const [saved, setSaved] = useState(() => services.load())
  const [classifications, setClassifications] = useState<Record<string, Classification>>({})
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState<string>()
  const [ready, setReady] = useState(false)
  const [classifying, setClassifying] = useState<{ done: number; total: number }>()
  const [finding, setFinding] = useState<Finding>({})
  const [failure, setFailure] = useState<{ message: string; retry?: () => void }>()

  // The latest values, for work that finishes after the page has changed.
  const latest = useRef({ entries, saved, classifications })
  latest.current.entries = entries
  const alive = useRef(true)
  const busy = useRef({ classifying: false, reading: false, answers: false })
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const workIdOf = useCallback((entry: Entry, from: Saved = latest.current.saved) => linkedWorkId(entry.book) ?? from.matches[entry.id], [])
  const taste = useCallback(() => ({ entries: latest.current.entries,
    classify: (entry: Entry) => latest.current.classifications[workIdOf(entry) ?? ''] }), [workIdOf])
  const update = useCallback((change: (saved: Saved) => Saved) => {
    const next = settle(change(latest.current.saved), taste())
    if (next === latest.current.saved) return
    latest.current.saved = next
    services.save(next)
    setSaved(next)
  }, [services, taste])
  const learn = useCallback((found: Record<string, Classification>) => {
    latest.current.classifications = { ...latest.current.classifications, ...found }
    setClassifications(latest.current.classifications)
  }, [])

  const finished = useMemo(() => entries.filter(entry => entry.status === 'finished'), [entries])
  const linked = finished.map(entry => workIdOf(entry, saved)).filter(id => typeof id === 'string').sort().join()
  const load = useCallback(async () => {
    const missing = (linked ? linked.split(',') : []).filter(id => !latest.current.classifications[id])
    try { if (missing.length) learn(await services.classifications([...new Set(missing)])) }
    catch (error) { if (alive.current) setFailure({ message: message(error), retry: () => void load() }) }
    finally { if (alive.current) setLoading(false) }
  }, [linked, services, learn])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    services.status().then(({ unavailable, mock }) => {
      if (!alive.current) return
      // Sets made in mock mode don't outlast it. When the server can't be reached there's no telling, so they stay.
      if (!mock && !unavailable) update(current => ({ ...current, pools: Object.fromEntries(Object.entries(current.pools)
        .filter(([, pool]) => !pool.candidates.some(candidate => candidate.classification.model === 'mock'))) }))
      setUnavailable(unavailable)
      setReady(true)
    })
  }, [services, update])

  const books = useMemo(() => finished.flatMap(entry => {
    const classification = classifications[workIdOf(entry, saved) ?? '']
    return classification ? [{ entry, classification }] : []
  }), [finished, classifications, saved, workIdOf])
  const rows = useMemo(() => nutritionRows(books), [books])
  const unmatched = finished.filter(entry => workIdOf(entry, saved) === null).length
  const unclassified = finished.length - unmatched - books.length

  const targetFor = useCallback((set: SetId, answers: Answers) => {
    const { entries } = latest.current
    const classified = entries.flatMap(entry => {
      const classification = entry.status === 'finished' && taste().classify(entry)
      return classification ? [{ entry, classification }] : []
    })
    const reading = readingTarget(classified, Number(localToday().slice(0, 4)))
    return set === 'answers' ? answersTarget(reading, answers) : reading
  }, [taste])

  async function classify() {
    if (busy.current.classifying) return
    busy.current.classifying = true
    setFailure(undefined)
    const todo = finished.filter(entry => {
      const id = workIdOf(entry)
      return id !== null && !(id && latest.current.classifications[id])
    })
    let done = 0
    const progress = (count: number) => { done += count; if (alive.current) setClassifying({ done, total: todo.length }) }
    progress(0)
    try {
      // Books without a work ID are looked up first.
      const lookups = todo.filter(entry => workIdOf(entry) === undefined)
      for (let at = 0; at < lookups.length && alive.current; at += batchSize) {
        const matches = await services.match(lookups.slice(at, at + batchSize))
        update(current => ({ ...current, matches: { ...current.matches, ...matches } }))
        progress(Object.values(matches).filter(id => id === null).length)
      }
      const byWork = new Map(todo.flatMap(entry => { const id = workIdOf(entry); return id ? [[id, entry.book] as const] : [] }))
      const shared = await services.classifications([...byWork.keys()])
      learn(shared)
      progress(todo.filter(entry => shared[workIdOf(entry) ?? '']).length)
      const rest = [...byWork].filter(([id]) => !shared[id]).map(([workId, book]) => ({ workId, book }))
      for (let at = 0; at < rest.length && alive.current; at += classifyBatch) {
        const results = await services.classify(rest.slice(at, at + classifyBatch))
        if (!Object.keys(results).length) throw new Error('No books could be classified. Try again.')
        learn(results)
        progress(todo.filter(entry => results[workIdOf(entry) ?? '']).length)
      }
    } catch (error) {
      if (alive.current) setFailure({ message: message(error), retry: () => void classify() })
    } finally {
      busy.current.classifying = false
      if (alive.current) setClassifying(undefined)
    }
  }

  const find = useCallback(async (set: SetId, kind: 'set' | 'more') => {
    if (busy.current[set]) return
    busy.current[set] = true
    setFailure(undefined)
    setFinding(current => ({ ...current, [set]: kind }))
    try {
      const before = latest.current.saved
      const answers = set === 'answers' ? kind === 'set' ? before.answers : before.pools.answers?.answers ?? {} : undefined
      const target = targetFor(set, answers ?? {})
      const candidates: Candidate[] = await services.suggest(readerSummary(latest.current.entries, before, target, answers))
      if (!alive.current) return
      update(current => {
        const pool = current.pools[set]
        return { ...current, pools: { ...current.pools,
          [set]: kind === 'more' && pool ? refill(pool, target, candidates) : newPool(target, candidates, answers) } }
      })
      if (needsMore(latest.current.saved.pools[set])) throw new Error("Couldn't find enough new books. Try again.")
    } catch (error) {
      // A half-filled set asks for more by itself once the error clears.
      if (alive.current) setFailure({ message: message(error), retry: needsMore(latest.current.saved.pools[set]) ? undefined : () => void find(set, kind) })
    } finally {
      busy.current[set] = false
      if (alive.current) setFinding(current => ({ ...current, [set]: undefined }))
    }
  }, [services, targetFor, update])

  // Drops suggestions the library has caught up with, fills their places, and asks for more when a pool runs out.
  useEffect(() => {
    if (loading) return
    update(current => current)
    if (!ready || unavailable || failure) return
    const short = setIds.find(id => !finding[id] && needsMore(latest.current.saved.pools[id]))
    if (short) void find(short, 'more')
  }, [entries, saved, loading, ready, unavailable, failure, finding, find, update])

  const started = useRef(false)
  useEffect(() => {
    if (loading || !start || started.current) return
    started.current = true
    if (start === 'classify') void classify()
    else void find('reading', 'set')
  })

  const sets = setIds.flatMap((id): SetView[] => {
    const pool = saved.pools[id]
    if (!pool && !finding[id]) return []
    const starting = finding[id] === 'set' || !pool
    const shown = starting ? Array<null>(setSize).fill(null)
      : pool.shown.map(workId => pool.candidates.find(candidate => candidate.workId === workId) ?? null)
    const present = shown.filter(candidate => candidate !== null)
    return [{ id, finding: !!finding[id],
      target: starting ? targetFor(id, saved.answers) : pool.target,
      actual: present.length ? averageWeights(present.map(candidate => candidate.classification.weights)) : undefined,
      books: shown.map(candidate => candidate && { candidate,
        onToRead: entries.some(entry => entry.status === 'want' && duplicate(entry.book, candidate.book)) }),
      results: describeResults(saved.feedback, id) }]
  })
  const { reading, answers: wanted } = saved.pools

  return {
    loading, empty: !finished.length, rows, unclassified, unmatched, classifying, unavailable, sets,
    answers: saved.answers,
    answer: (question, answer) => update(current => ({ ...current, answers: { ...current.answers, [question]: answer } })),
    clearAnswers: () => update(current => ({ ...current, answers: {} })),
    difference: reading && wanted && !finding.answers ? describeDifference(reading.target, wanted.target, wanted.answers ?? {}) : undefined,
    canUseAnswers: Object.values(saved.answers).some(Boolean) && !finding.answers && !(wanted && sameAnswers(wanted.answers, saved.answers)),
    error: failure?.message,
    retry: () => { setFailure(undefined); failure?.retry?.() },
    classify: () => void classify(),
    suggest: set => void find(set, 'set'),
    async act(set, workId, action, extra) {
      const pool = latest.current.saved.pools[set]
      const candidate = pool?.candidates.find(item => item.workId === workId)
      if (!pool || !candidate) return
      const index = pool.shown.indexOf(workId)
      if (action === 'read') await services.addBook(candidate.book, { ...blankReading, ...extra, status: 'finished' })
      if (action === 'want') await services.addBook(candidate.book, blankReading)
      update(current => applyAction(current, set, workId, action, extra?.rating))
      if (action === 'no') return () => update(current => undoDecline(current, { set, poolId: pool.id, index, candidate }))
    },
  }
}
