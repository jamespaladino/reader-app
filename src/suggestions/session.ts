// What the Suggestions page has saved and is waiting for. One session lasts as long as the app is open, so leaving the
// page doesn't lose a request that's been paid for, start it twice, or leave an old copy of the feedback behind.
import { blankReading, changeStatus, duplicate, localToday, type Entry, type Status } from '../library'
import { batchSize } from '../open-library'
import { readingShift, targetFor as targetFrom } from './nutrition'
import { addPlaces, countDecline, currentPool, dropEmptyPlaces, excluded, explainRank, giveReason, keepGoing, needsMore, newPool, placeOf, promptOf, recordFeedback, refill, setShort, settle, undoDecline, wantedOf } from './pool'
import { answered, wantsNovelty } from './questions'
import { readerSummary } from './reader'
import { classifyBatch, type Need, type SuggestRequest } from './requests'
import { linkedWorkId, matchKey } from './match'
import type { Services } from './services'
import { wayOf, type Answers, type Candidate, type Classification, type ClassifyOutput, type Pool, type RunOutput, type Saved, type SearchOutput, type SetId, type SuggestionsModel, type Visit, type Way, type Why } from './types'

export type SessionState = {
  saved: Saved
  classifications: Record<string, Classification>
  classifying?: { done: number; total: number }
  // A search pressed on the Search page is showing: classifying, finding, found or failed. Until it's left.
  seeking: boolean
  // A whole new set, or more candidates for one that's showing.
  finding: Partial<Record<SetId, 'set' | 'more'>>
  // What's been written so far of why these books, for sets being found.
  summaries: Partial<Record<SetId, string>>
  // Books put in the library from here. `done` ones go once the library has them. Kept in memory only.
  adding: { candidate: Candidate; status: Status; done: boolean }[]
  // AI requests finished since the app opened, whether or not they worked.
  requests: number
  // `from` is the set it was for.
  failure?: { message: string; retry?: () => void; from?: SetId }
}

export const message = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.'

export function workIdOf({ book }: Entry, saved: Saved) { return linkedWorkId(book) ?? saved.matches[matchKey(book)] }

// Shared by the requests of one press of a button. Not crypto.randomUUID, which needs a secure page.
const newRun = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)

const visitOf = ({ answers, prompt, way, showing, began }: Visit): Visit => ({ answers, prompt, way, showing, began })

export function createSession(services: Services) {
  let state: SessionState = { saved: services.load(), classifications: {}, seeking: false, finding: {}, summaries: {}, adding: [], requests: 0 }
  let entries: Entry[] = []
  const listeners = new Set<() => void>()
  // Sets another tab is already finding books for. Left to it until it saves something.
  const elsewhere = new Set<SetId>()
  const set = (change: Partial<SessionState>) => { state = { ...state, ...change }; listeners.forEach(listener => listener()) }

  const workId = (entry: Entry) => workIdOf(entry, state.saved)
  const classificationOf = (entry: Entry) => state.classifications[workId(entry) ?? '']
  const learn = (found: Record<string, Classification>) => set({ classifications: { ...state.classifications, ...found } })

  const counted = <Result>(request: Promise<Result>) => request.finally(() => set({ requests: state.requests + 1 }))

  const keepOutput = (output: RunOutput) => { services.keepOutput(output); set({}) }

  const taste = () => ({ entries, classify: classificationOf, adding: state.adding.map(item => item.candidate) })

  // What's in storage, which another tab may have written since, with this tab's own visit.
  let loaded = services.load()
  function latest() {
    const stored = services.load()
    if (stored === loaded) return state.saved
    loaded = stored
    return { ...stored, ...visitOf(state.saved) }
  }

  // Changes what's saved.
  function update(change: (saved: Saved) => Saved) {
    const current = latest()
    const next = settle(change(current), taste())
    if (next !== current) { services.save(next); loaded = services.load() }
    if (next !== state.saved) set({ saved: next })
    const adding = state.adding.filter(({ done, candidate }) => !(done && entries.some(entry => duplicate(entry.book, candidate.book))))
    if (adding.length < state.adding.length) set({ adding })
  }

  function targetFor(answers?: Answers, need?: Need) {
    const classified = entries.flatMap(entry => {
      const classification = entry.status === 'finished' && classificationOf(entry)
      return classification ? [{ entry, classification }] : []
    })
    const year = Number(localToday().slice(0, 4))
    return { ...targetFrom(classified, year, answers, need), shift: readingShift(classified, year) }
  }

  const unclassified = () => entries.filter(entry => entry.status === 'finished' && workId(entry) !== null && !classificationOf(entry))
  let classifyRun: Promise<void> | undefined
  const classify = () => classifyRun ??= classifyAll().finally(() => { classifyRun = undefined })
  async function classifyAll() {
    const todo = unclassified()
    const run = newRun()
    const output: ClassifyOutput = { kind: 'classify', run, at: '', books: [] }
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
        const batch = rest.slice(at, at + classifyBatch)
        const results = await counted(services.classify(batch, run))
        if (!Object.keys(results).length) throw new Error('No books could be classified. Try again.')
        learn(results)
        output.books.push(...batch.flatMap(({ workId, book: { title, authors } }) => results[workId] ? [{ workId, title, authors, classification: results[workId] }] : []))
        progress(todo.filter(entry => results[workId(entry) ?? '']).length)
      }
    } catch (error) {
      set({ failure: { message: message(error), retry: () => void classify() } })
    } finally {
      if (output.books.length) keepOutput({ ...output, at: new Date().toISOString() })
      set({ classifying: undefined })
    }
  }

  // Asks for more once the set on the page runs out.
  function topUp() {
    const id = state.saved.showing
    const pool = id && currentPool(state.saved, id)
    if (pool && !pool.short && !state.failure && !state.finding[id] && !elsewhere.has(id) && needsMore(pool)) void find(id, 'more')
  }
  // The same, when a button asks.
  function askAgain() {
    const id = state.saved.showing
    if (!id) return
    elsewhere.delete(id)
    set({ failure: undefined })
    update(current => setShort(current, id, false))
    topUp()
  }

  // Searches pressed while an earlier one for the same kind of set was running, with what was asked. One runs once that
  // finishes, unless the answers or the prompt are being changed again: only a button sends a request.
  const queued = new Map<SetId, string>()
  const asked = () => JSON.stringify([state.saved.answers, promptOf(state.saved)])

  // Says why the books suit the reader while they're being found. They matter more, so if this fails they come without it.
  function summarize(id: SetId, sent: SuggestRequest, run: string) {
    const write = (text?: string) => set({ summaries: { ...state.summaries, [id]: text } })
    write()
    return services.summarize(sent, write, run).catch(() => write())
  }

  async function find(id: SetId, kind: 'set' | 'more') {
    if (state.finding[id]) return
    const { began } = state.saved
    // Stays false when another tab is already doing it.
    let ran = false
    set({ finding: { ...state.finding, [id]: kind } })
    try {
      await services.alone(id, async () => {
        ran = true
        update(current => current)
        const before = state.saved
        // Another tab may have just filled it.
        if (kind === 'more' && !needsMore(currentPool(before, id))) return
        const answers = id === 'answers' ? kind === 'set' ? before.answers : before.pools.answers?.answers ?? {} : undefined
        const prompt = id === 'prompt' ? kind === 'set' ? promptOf(before) : before.pools.prompt?.prompt : undefined
        // More books for a prompt go by what it was first understood to need.
        let need = kind === 'more' ? before.pools[id]?.need : undefined
        const { target: asking, shift } = targetFor(answers, need)
        const sent = readerSummary(entries, before, asking, answers, prompt, { need, shift })
        const run = newRun()
        const summary = kind === 'set' ? summarize(id, sent, run) : undefined
        let took = { ms: 0, aiMs: 0 }, paid = run
        const candidates: Candidate[] = await counted(services.suggest(sent, answer => {
          took = { ms: answer.aiMs + answer.restMs, aiMs: answer.aiMs }
          paid = answer.run ?? run
          need ??= answer.need
        }, run))
        const { target, share, lifetime, reading, wanted } = targetFor(answers, need)
        update(current => {
          const pool = current.pools[id]
          return { ...current, pools: { ...current.pools,
            [id]: kind === 'more' && pool ? refill(pool, target, candidates, need) : newPool(target, candidates, answers, prompt, need) } }
        })
        const { id: made = '', shown = [] } = state.saved.pools[id] ?? {}
        const output: SearchOutput = { kind: 'search', run: paid, at: new Date().toISOString(), set: id, pool: made, more: kind === 'more', target, answers,
          made: { share, lifetime, reading, wanted, need, sent, took },
          candidates: explainRank(candidates, target, state.saved.feedback, taste(), wantsNovelty(answers ?? {}), wantedOf(answers, need)).map(item =>
            excluded(item.candidate, state.saved, entries) ? { ...item, out: true } : item),
          shown: candidates.map(item => item.workId).filter(workId => shown.includes(workId)) }
        keepOutput(output)
        // Nearly always there long before the books.
        void summary?.then(text => {
          if (!text) return
          keepOutput({ ...output, summary: text })
          update(current => {
            const pool = current.pools[id]
            return pool?.id === made ? { ...current, pools: { ...current.pools, [id]: { ...pool, summary: text } } } : current
          })
        })
        if (needsMore(state.saved.pools[id])) throw new Error("Couldn't find enough new books. Try again.")
      })
    } catch (error) {
      // Trying again fills a set that's short. Otherwise it searches with the answers as they are by then, which may have
      // changed since.
      if (kind === 'more') update(current => dropEmptyPlaces(current, id))
      update(current => setShort(current, id, needsMore(currentPool(current, id))))
      // Nobody's waiting for it once a new visit has begun.
      if (state.saved.began === began) set({ failure: { message: message(error), from: id, retry: () => {
        choose(wayOf(id))
        const pool = currentPool(state.saved, id)
        if (!pool || (kind === 'set' && !needsMore(pool))) return search()
        // Back may have been pressed since.
        update(current => ({ ...current, way: undefined, showing: id }))
        if (needsMore(pool)) askAgain()
        else more()
      } } })
    } finally {
      set({ finding: { ...state.finding, [id]: undefined } })
    }
    if (!ran) elsewhere.add(id)
    const next = queued.get(id)
    queued.delete(id)
    if (!ran || currentPool(state.saved, id)) return
    // After a failure of its own it waits for Try again. One from the other way of asking doesn't stop it.
    if (next === asked() && state.failure?.from !== id) void find(id, 'set')
    // Nothing to show, so back to asking. Otherwise typing an earlier prompt would bring its set up mid-word.
    else update(current => currentPool(current, id) ? current : { ...current,
      showing: current.showing === id ? undefined : current.showing })
  }

  // To that way's questions or prompt, or to the choice between them.
  const choose = (way?: Way) => update(current => ({ ...current, way, showing: undefined }))

  // With nothing answered, five from reading alone.
  function search() {
    if (state.saved.way !== 'prompt') show(answered(state.saved.answers) ? 'answers' : 'reading')
    else if (promptOf(state.saved)) show('prompt')
  }

  // The Search page's search, which classifies whatever hasn't been first. Leaving it, or pressing again, replaces it.
  let seeks = 0
  async function seek() {
    const mine = ++seeks
    set({ failure: undefined, seeking: true })
    // One left running is waited for, not started twice.
    await classifyRun
    if (mine === seeks && !state.failure && unclassified().length) await classify()
    if (mine !== seeks) return
    if (state.failure) return set({ failure: { ...state.failure, retry: () => void seek() } })
    // Recommendations come from what's been read, so with nothing to go on there's nothing to ask.
    if (!entries.some(entry => entry.status === 'finished' && classificationOf(entry))) {
      return set({ failure: { message: 'None of your Read books are on Open Library, so there’s nothing to base recommendations on.' } })
    }
    search()
  }
  // Back to the Search page, with what was asked kept. Requests already on their way carry on.
  function leave() {
    seeks++
    set({ failure: undefined, seeking: false })
    choose()
  }

  // Shows a kind of set, and finds one only if there isn't one already.
  function show(id: SetId) {
    elsewhere.delete(id)
    set({ failure: undefined })
    // The way is done with, so Back, or a first request that fails, leads to the choice between them.
    update(current => ({ ...current, way: undefined, showing: id }))
    if (currentPool(state.saved, id)) return
    if (state.finding[id]) queued.set(id, asked())
    else void find(id, 'set')
  }

  // Five more at the end of the list, or another try at the ones still missing. Asks the AI once the pool runs out.
  function more() {
    const id = state.saved.showing
    const pool = id && currentPool(state.saved, id)
    if (!pool || state.finding[id]) return
    if (!pool.shown.includes(null)) update(current => addPlaces(current, id))
    askAgain()
  }

  // The book keeps its place either way. Adding one can take several seconds, so its new status shows at once and goes
  // back if that fails.
  const act: SuggestionsModel['act'] = async (id, workId, action, extra) => {
    const pool = state.saved.pools[id]
    const candidate = pool?.candidates.find(item => item.workId === workId)
    if (!candidate || !pool?.shown.includes(workId)) throw new Error('This recommendation has already been replaced.')
    if (state.adding.some(item => !item.done && item.candidate.workId === workId)) throw new Error('It’s still being added. Try again in a moment.')
    if (action === 'no') {
      update(current => recordFeedback(countDecline(current, id), id, candidate, 'no'))
      return
    }
    // So a book marked Read is never briefly unclassified, even one that was already in the library under another work ID
    // or with none.
    const existing = entries.find(entry => duplicate(entry.book, candidate.book))
    const own = existing && workIdOf(existing, state.saved)
    if (existing && !own) update(current => ({ ...current, matches: { ...current.matches, [matchKey(existing.book)]: workId } }))
    learn({ [workId]: candidate.classification, ...(own && !state.classifications[own] ? { [own]: candidate.classification } : {}) })
    const status = action === 'read' ? 'finished' : action
    const others = () => state.adding.filter(item => item.candidate.workId !== workId)
    const before = state.adding.filter(item => item.candidate.workId === workId)
    set({ adding: [...others(), { candidate, status, done: false }] })
    try {
      await services.addBook(candidate.book, action === 'read' ? { ...blankReading, ...extra, status } : changeStatus(blankReading, status))
    } catch (error) {
      set({ adding: [...others(), ...before] })
      throw error
    }
    set({ adding: [...others(), { candidate, status, done: true }] })
    update(current => recordFeedback(keepGoing(current, id), id, candidate, action, extra?.rating))
  }

  const shownBook = (id: SetId, workId: string) => state.saved.pools[id]?.candidates.find(item => item.workId === workId)
  function because(id: SetId, workId: string, why: Why) {
    const candidate = shownBook(id, workId)
    if (candidate) update(current => giveReason(current, candidate, why))
  }
  function undo(id: SetId, workId: string) {
    const candidate = shownBook(id, workId)
    if (candidate) update(current => undoDecline(current, candidate))
  }

  // A new visit asks a new question, so nothing from the last one is filled in or reused.
  function begin() {
    seeks++
    set({ failure: undefined, seeking: false })
    update(current => ({ ...current, answers: {}, prompt: undefined, way: undefined, showing: undefined, began: new Date().toISOString() }))
  }

  return {
    outputs: () => services.outputs(),
    placeOf: (output: SearchOutput, workId: string) => placeOf(output, workId, state.saved),
    get: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } },
    // The library as it is now, for work that finishes after the page has changed.
    setEntries(next: Entry[]) { entries = next },
    // Classifications are fetched again each time the page opens, unless some are on their way.
    open() { if (!state.classifying) set({ classifications: {} }); update(current => current) },
    fail(error: unknown, retry: () => void) { set({ failure: { message: message(error), retry } }) },
    retry() { const failure = state.failure; set({ failure: undefined }); failure?.retry?.() },
    // Another tab saved.
    changed() { elsewhere.clear(); update(current => current); set({}) },
    update, learn, targetFor, classify, find, topUp, show, choose, search, seek, leave, more, begin, act, because, undo,
  }
}
