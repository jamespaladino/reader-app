// Turns a session (see session.ts) and the library into what the Recommendations and Admin pages show.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { duplicate, type Entry } from '../library'
import { nutritionRows } from './nutrition'
import { currentPool, declineOf, setSize } from './pool'
import type { Services } from './services'
import { createSession, workIdOf } from './session'
import { wayOf, type SetId, type SetView, type SuggestionsModel } from './types'

const sessions = new WeakMap<Services, ReturnType<typeof createSession>>()
function sessionFor(services: Services) {
  const session = sessions.get(services) ?? createSession(services)
  sessions.set(services, session)
  return session
}

// `start` is what happens as the page opens: a new visit, or a request so the preview can show it in progress.
export function useSuggestions(entries: Entry[], services: Services, start?: 'visit' | 'classify' | 'suggest'): SuggestionsModel {
  const session = sessionFor(services)
  const { saved, classifications, classifying, finding, summaries, failure, adding } = useSyncExternalStore(session.subscribe, session.get)
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState<string>()
  const [ready, setReady] = useState(false)
  session.setEntries(entries)

  useEffect(() => {
    let open = true
    session.open()
    if (start === 'visit') session.begin()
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
    const stop = services.onChange(session.changed)
    return () => { open = false; stop() }
  }, [services, session, start])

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

  // Fills empty places, and asks for more when a pool runs out.
  useEffect(() => {
    if (loading) return
    session.update(current => current)
    if (ready && !unavailable) session.topUp()
  }, [entries, saved, loading, ready, unavailable, failure, finding, session])

  const started = useRef(false)
  useEffect(() => {
    if (loading || !start || start === 'visit' || started.current) return
    started.current = true
    if (start === 'classify') void session.classify()
    else session.show('reading')
  })

  // Without the AI the questions can't be asked, so a set that's already there shows instead, even one from earlier answers.
  const { way } = saved
  const all = ['answers', 'reading', 'prompt'] as const
  const kinds = [...all.filter(id => wayOf(id) === way), ...all.filter(id => wayOf(id) !== way)]
  const id = !unavailable || (saved.showing && currentPool(saved, saved.showing)) ? saved.showing
    : kinds.find(id => currentPool(saved, id)) ?? kinds.find(id => saved.pools[id])
  const pool = id && (currentPool(saved, id) ?? (unavailable ? saved.pools[id] : undefined))
  const starting = !!id && (finding[id] === 'set' || (!!finding[id] && !pool))
  function view(id: SetId): SetView {
    const shown = starting || !pool ? Array<null>(setSize).fill(null)
      : pool.shown.map(workId => pool.candidates.find(candidate => candidate.workId === workId) ?? null)
    return { id, finding: !!finding[id], summary: (!starting && pool?.summary) || summaries[id],
      books: shown.map(candidate => {
        if (!candidate) return null
        const added = adding.find(item => item.candidate.workId === candidate.workId)
        const inLibrary = entries.find(entry => duplicate(entry.book, candidate.book))?.status
        const status = added && !added.done ? added.status : inLibrary ?? added?.status
        // Reading or reading it since then says more than having turned it down.
        const declined = !status || status === 'want' ? declineOf(candidate, saved) : undefined
        return { candidate, status, declined: declined && { why: declined.why },
          canDecline: !status || (status === 'want' && !added && !saved.feedback.some(item => item.workId === candidate.workId && item.action !== 'no')) }
      }) }
  }
  // Without a set to show, such as when the first request failed, the questions or the prompt come back.
  const set = id && (starting || pool) ? view(id) : undefined
  const step = set ? 'set' : way && rows.length && !unavailable ? 'ask' : 'choose'

  return {
    loading, empty: !finished.length, rows, unclassified, unmatched, classifying, unavailable, set,
    step,
    answers: saved.answers,
    answer: (question, chosen) => session.update(current => ({ ...current, answers: { ...current.answers, [question]: chosen } })),
    way,
    choose: session.choose,
    prompt: saved.prompt ?? '',
    write: prompt => session.update(current => ({ ...current, prompt })),
    search: session.search,
    more: unavailable ? undefined : session.more,
    back: unavailable || step === 'choose' ? undefined : step === 'set' ? session.back : () => session.choose(),
    last: step === 'choose' && !unavailable && session.lastVisit() ? session.resume : undefined,
    error: failure?.message,
    retry: session.retry,
    classify: () => void session.classify(),
    act: session.act,
    because: session.because,
    undo: session.undo,
    requests: session.get().requests,
    outputs: session.outputs,
    placeOf: session.placeOf,
    usage: services.usage,
    setBudget: services.setBudget,
  }
}
