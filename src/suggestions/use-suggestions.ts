// Turns a session (see session.ts) and the library into what the Suggestions page shows.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { duplicate, type Entry } from '../library'
import { averageWeights, nutritionRows } from './nutrition'
import { currentPool, describeResults, needsMore, setSize } from './pool'
import type { Services } from './services'
import { createSession, workIdOf } from './session'
import type { SetId, SetView, SuggestionsModel } from './types'

const sessions = new WeakMap<Services, ReturnType<typeof createSession>>()
function sessionFor(services: Services) {
  const session = sessions.get(services) ?? createSession(services)
  sessions.set(services, session)
  return session
}

// `start` begins a request as the page opens, so the preview can show it in progress.
export function useSuggestions(entries: Entry[], services: Services, start?: 'classify' | 'suggest'): SuggestionsModel {
  const session = sessionFor(services)
  const { saved, classifications, classifying, finding, failure } = useSyncExternalStore(session.subscribe, session.get)
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState<string>()
  const [ready, setReady] = useState(false)
  session.setEntries(entries)

  useEffect(() => {
    let open = true
    session.open()
    void services.status().then(({ unavailable, mock }) => {
      if (!open) return
      // Sets made in mock mode don't outlast it. When the server can't be reached there's no telling, so they stay.
      if (!mock && !unavailable) session.update(current => {
        const pools = Object.entries(current.pools).filter(([, pool]) => !pool.candidates.some(candidate => candidate.classification.model === 'mock'))
        return pools.length === Object.keys(current.pools).length ? current : { ...current, pools: Object.fromEntries(pools) }
      })
      setUnavailable(unavailable)
      setReady(true)
    })
    const stop = services.onChange(() => session.update(current => current))
    return () => { open = false; stop() }
  }, [services, session])

  const finished = useMemo(() => entries.filter(entry => entry.status === 'finished'), [entries])
  const linked = finished.map(entry => workIdOf(entry, saved)).filter(id => typeof id === 'string').sort().join()
  const load = useCallback(async () => {
    const missing = (linked ? linked.split(',') : []).filter(id => !session.get().classifications[id])
    try { if (missing.length) session.learn(await services.classifications([...new Set(missing)])) }
    catch (error) { session.fail(error, () => void load()) }
    finally { setLoading(false) }
  }, [linked, services, session])
  useEffect(() => { void load() }, [load])

  const books = useMemo(() => finished.flatMap(entry => {
    const classification = classifications[workIdOf(entry, saved) ?? '']
    return classification ? [{ entry, classification }] : []
  }), [finished, classifications, saved])
  const rows = useMemo(() => nutritionRows(books), [books])
  const unmatched = finished.filter(entry => workIdOf(entry, saved) === null).length
  const unclassified = finished.length - unmatched - books.length

  // Drops suggestions the library has caught up with, fills their places, and asks for more when a pool runs out.
  useEffect(() => {
    if (loading) return
    session.update(current => current)
    if (!ready || unavailable || failure) return
    const id = session.get().saved.showing
    if (id && !finding[id] && needsMore(currentPool(session.get().saved, id))) void session.find(id, 'more')
  }, [entries, saved, loading, ready, unavailable, failure, finding, session])

  const started = useRef(false)
  useEffect(() => {
    if (loading || !start || started.current) return
    started.current = true
    if (start === 'classify') void session.classify()
    else session.show('reading')
  })

  // Without the AI the questions can't be asked, so a set that's already there shows instead, even one from earlier answers.
  const kinds = ['answers', 'reading'] as const
  const id = !unavailable || (saved.showing && currentPool(saved, saved.showing)) ? saved.showing
    : kinds.find(id => currentPool(saved, id)) ?? kinds.find(id => saved.pools[id])
  const pool = id && (currentPool(saved, id) ?? (unavailable ? saved.pools[id] : undefined))
  const starting = !!id && (finding[id] === 'set' || (!!finding[id] && !pool))
  function view(id: SetId): SetView {
    const shown = starting || !pool ? Array<null>(setSize).fill(null)
      : pool.shown.map(workId => pool.candidates.find(candidate => candidate.workId === workId) ?? null)
    const present = shown.filter(candidate => candidate !== null)
    return { id, finding: !!finding[id],
      target: starting || !pool ? session.targetFor(id, saved.answers) : pool.target,
      actual: present.length ? averageWeights(present.map(candidate => candidate.classification.weights)) : undefined,
      books: shown.map(candidate => candidate && { candidate,
        onToRead: entries.some(entry => entry.status === 'want' && duplicate(entry.book, candidate.book)) }),
      results: describeResults(saved.feedback, id) }
  }
  // Without a set to show, such as when the first request failed, the questions come back.
  const set = id && (starting || pool) ? view(id) : undefined

  return {
    loading, empty: !finished.length, rows, unclassified, unmatched, classifying, unavailable, set,
    asking: !set && rows.length > 0 && !unavailable,
    answers: saved.answers,
    answer: (question, answer) => session.update(current => ({ ...current, answers: { ...current.answers, [question]: answer } })),
    clearAnswers: () => session.update(current => ({ ...current, answers: {} })),
    canSubmit: Object.values(saved.answers).some(Boolean),
    submit: () => session.show('answers'),
    skip: () => session.show('reading'),
    changeAnswers: starting || unavailable ? undefined : () => session.update(current => ({ ...current, showing: undefined })),
    error: failure?.message,
    retry: session.retry,
    classify: () => void session.classify(),
    act: session.act,
  }
}
