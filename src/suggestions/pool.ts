// Choosing which candidates show, and what each action changes. Everything here is a plain function of what's saved.
import { archetypes } from '../insights/classification.ts'
import { blankBook, duplicate, normalize, type Entry } from '../library.ts'
import { wantsNovelty } from './questions.ts'
import type { Action, Candidate, Classification, Feedback, Pool, Saved, SetId, Weights } from './types.ts'

export const setSize = 5
export const declineLimit = 3

export type Taste = { entries: Entry[]; classify(entry: Entry): Classification | undefined }

const distance = (a: Weights, b: Weights) => archetypes.reduce((sum, name) => sum + Math.abs(a[name] - b[name]), 0)
const keys = (values: string[]) => values.map(normalize).filter(Boolean)

function traits(items: { authors: string[]; genres: string[]; benefits: string[] }[]) {
  return {
    authors: new Set(keys(items.flatMap(item => item.authors))),
    genres: new Set(keys(items.flatMap(item => item.genres))),
    benefits: new Set(keys(items.flatMap(item => item.benefits))),
  }
}

// Closest to the target first, in steps of 10 points. Within a step, books that share more with what the reader liked
// and less with what they turned down. With "Surprise me", new authors and genres count in place of familiar ones.
export function rank(candidates: Candidate[], target: Weights, feedback: Feedback[], taste: Taste, novelty = false) {
  const described = (entry: Entry) => ({ authors: entry.book.authors, genres: entry.book.genres, benefits: taste.classify(entry)?.benefits ?? [] })
  const liked = traits([
    ...taste.entries.filter(entry => (entry.rating ?? 0) >= 4).map(described),
    ...feedback.filter(item => item.action === 'want' || (item.rating ?? 0) >= 4),
  ])
  const disliked = traits(feedback.filter(item => item.action === 'no'))
  const known = traits(taste.entries.map(described))
  const shared = (values: string[], set: Set<string>) => keys(values).filter(value => set.has(value)).length
  const overlap = ({ book, genres, classification }: Candidate, with_: typeof liked) =>
    2 * shared(book.authors, with_.authors) + Math.min(2, shared(genres, with_.genres)) + 0.5 * shared(classification.benefits, with_.benefits)
  const score = (candidate: Candidate) => (novelty
    ? (shared(candidate.book.authors, known.authors) ? 0 : 2) + (shared(candidate.genres, known.genres) ? 0 : 1)
    : overlap(candidate, liked)) - overlap(candidate, disliked)
  return candidates
    .map((candidate, index) => ({ candidate, index, step: Math.round(distance(candidate.classification.weights, target) / 20), score: score(candidate) }))
    .sort((a, b) => a.step - b.step || b.score - a.score || a.index - b.index)
    .map(item => item.candidate)
}

// Read, reading, turned down, added to To Read from here, or passed over in this pool.
export function excluded(candidate: Candidate, pool: Pick<Pool, 'passed'> | undefined, saved: Saved, entries: Entry[]) {
  return entries.some(entry => entry.status !== 'want' && duplicate(entry.book, candidate.book))
    // Open Library can hold the same book under several work IDs.
    || saved.feedback.some(({ workId, title, authors }) => workId === candidate.workId || duplicate({ ...blankBook, title, authors }, candidate.book))
    || !!pool?.passed.includes(candidate.workId)
}

// Clears places whose book no longer belongs and fills every empty place from the pool, leaving the others alone.
export function settle(saved: Saved, taste: Taste): Saved {
  const pools = { ...saved.pools }
  let changed = false
  for (const id of ['reading', 'answers'] as const) {
    const pool = pools[id]
    if (!pool) continue
    const other = new Set(pools[id === 'reading' ? 'answers' : 'reading']?.shown)
    const usable = pool.candidates.filter(candidate => !excluded(candidate, pool, saved, taste.entries))
    const kept = pool.shown.map(workId => usable.some(candidate => candidate.workId === workId) ? workId : null)
    const next = rank(
      usable.filter(({ workId }) => !kept.includes(workId) && !other.has(workId)),
      pool.target, saved.feedback, taste, wantsNovelty(pool.answers ?? {}))
    const shown = kept.map(workId => workId ?? next.shift()?.workId ?? null)
    if (shown.some((workId, index) => workId !== pool.shown[index])) {
      pools[id] = { ...pool, shown }
      changed = true
    }
  }
  return changed ? { ...saved, pools } : saved
}

export const needsMore = (pool: Pool | undefined) => !!pool && (pool.declines >= declineLimit || pool.shown.includes(null))

export function newPool(target: Weights, candidates: Candidate[], answers?: Pool['answers']): Pool {
  return { id: new Date().toISOString(), target, candidates, answers, shown: Array(setSize).fill(null), passed: [], declines: 0 }
}

// New candidates for a pool that ran out: what's showing stays, and the unused rest makes way.
export function refill(pool: Pool, target: Weights, candidates: Candidate[]): Pool {
  const showing = pool.candidates.filter(candidate => pool.shown.includes(candidate.workId))
  return { ...pool, target, declines: 0,
    candidates: [...showing, ...candidates.filter(candidate => !showing.some(({ workId }) => workId === candidate.workId))] }
}

export function applyAction(saved: Saved, set: SetId, workId: string, action: Action, rating: number | null = null): Saved {
  const pool = saved.pools[set]
  const candidate = pool?.candidates.find(item => item.workId === workId)
  if (!pool || !candidate) return saved
  const next: Pool = { ...pool,
    shown: pool.shown.map(id => id === workId ? null : id),
    passed: action === 'another' ? [...pool.passed, workId] : pool.passed,
    declines: action === 'no' ? pool.declines + 1 : 0 }
  const feedback = action === 'another' ? saved.feedback : [...saved.feedback, {
    workId, action, set, at: new Date().toISOString(), title: candidate.book.title, authors: candidate.book.authors,
    genres: candidate.genres, benefits: candidate.classification.benefits, ...(action === 'read' && { rating }),
  }]
  return { ...saved, feedback, pools: { ...saved.pools, [set]: next } }
}

export type Declined = { set: SetId; poolId: string; index: number; candidate: Candidate }

// Takes back a Not interested: the book returns to its place, and its replacement goes back in the pool.
export function undoDecline(saved: Saved, { set, poolId, index, candidate }: Declined): Saved {
  const feedback = saved.feedback.filter(item => !(item.workId === candidate.workId && item.action === 'no'))
  const pool = saved.pools[set]
  if (pool?.id !== poolId) return { ...saved, feedback }
  return { ...saved, feedback, pools: { ...saved.pools, [set]: { ...pool,
    declines: Math.max(0, pool.declines - 1),
    shown: pool.shown.map((id, place) => place === index ? candidate.workId : id),
    candidates: pool.candidates.some(item => item.workId === candidate.workId) ? pool.candidates : [...pool.candidates, candidate],
  } } }
}

export function describeResults(feedback: Feedback[], set: SetId) {
  const of = (action: Feedback['action']) => feedback.filter(item => item.set === set && item.action === action)
  const [read, want, no] = [of('read'), of('want'), of('no')]
  const good = read.filter(item => (item.rating ?? 0) >= 4).length
  const parts = [
    want.length && `${want.length} added to To Read`,
    read.length && `${read.length} already read${good ? ` (${good} rated 4 or 5)` : ''}`,
    no.length && `${no.length} not interested`,
  ].filter(Boolean)
  return parts.length ? 'So far: ' + parts.join(', ') + '.' : undefined
}
