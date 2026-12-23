// Choosing which candidates show, and what each action changes. Everything here is a plain function of what's saved.
import { archetypes } from '../insights/classification.ts'
import { blankBook, duplicate, normalize, type Entry } from '../library.ts'
import { sameAnswers, wantsNovelty } from './questions.ts'
import type { Action, Candidate, Classification, Diagnosis, Feedback, Pool, Ranked, Saved, SetId, Weights, Why } from './types.ts'

export const setSize = 5
export const declineLimit = 3
// How long a book that's not right now stays away.
export const laterDays = 30
// What a candidate earns for each thing it shares with books the reader liked, and loses for books they turned down.
export const tastePoints = { author: 2, genre: 1, genresAtMost: 2, benefit: 0.5, newAuthor: 2, newGenre: 1 }
export const likedRating = 4

// `adding`: books on their way to the library, which are no longer suggested.
export type Taste = { entries: Entry[]; classify(entry: Entry): Classification | undefined; adding?: Candidate[] }

// Open Library can hold the same book under several work IDs.
export const isAdding = (adding: Candidate[] = [], candidate: Candidate) =>
  adding.some(item => item.workId === candidate.workId || duplicate(item.book, candidate.book))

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
export function explainRank(candidates: Candidate[], target: Weights, feedback: Feedback[], taste: Taste, novelty = false): Ranked[] {
  const described = (entry: Entry) => ({ authors: entry.book.authors, genres: entry.book.genres, benefits: taste.classify(entry)?.benefits ?? [] })
  // A book added from here doesn't count towards its own score.
  const likes = (without?: Candidate) => traits([
    ...taste.entries.filter(entry => (entry.rating ?? 0) >= likedRating && !(without && duplicate(entry.book, without.book))).map(described),
    ...feedback.filter(item => (item.action === 'want' || item.action === 'reading' || (item.rating ?? 0) >= likedRating) && !(without && about(without)(item))),
  ])
  const liked = likes()
  // Only what put the reader off counts against other books, or everything about the book when they didn't say.
  const disliked = traits(feedback.filter(item => item.action === 'no').map(({ why, authors, genres, benefits }) => ({
    authors: !why || why === 'author' ? authors : [], genres: !why || why === 'subject' ? genres : [], benefits: why ? [] : benefits })))
  const known = traits(taste.entries.map(described))
  const shared = (values: string[], set: Set<string>) => values.filter(value => set.has(normalize(value)))
  const overlap = ({ book, genres, classification }: Candidate, with_: typeof liked, whose: string, sign: 1 | -1) => [
    { kind: 'author', values: shared(book.authors, with_.authors), worth: (count: number) => tastePoints.author * count },
    { kind: 'genre', values: shared(genres, with_.genres), worth: (count: number) => Math.min(tastePoints.genresAtMost, tastePoints.genre * count) },
    { kind: 'benefit', values: shared(classification.benefits, with_.benefits), worth: (count: number) => tastePoints.benefit * count },
  ].flatMap(({ kind, values, worth }) => values.length ? [{ label: `${whose} ${kind}: ${values.join(', ')}${kind === 'genre' && tastePoints.genre * values.length > tastePoints.genresAtMost ? `, at most ${tastePoints.genresAtMost} points` : ''}`, points: sign * worth(values.length) }] : [])
  const reasons = (candidate: Candidate) => [
    ...novelty ? [
      ...shared(candidate.book.authors, known.authors).length ? [] : [{ label: 'New author', points: tastePoints.newAuthor }],
      ...shared(candidate.genres, known.genres).length ? [] : [{ label: 'New genre', points: tastePoints.newGenre }],
    ] : overlap(candidate, feedback.some(about(candidate)) ? likes(candidate) : liked, 'Liked', 1),
    ...overlap(candidate, disliked, 'Turned down', -1),
  ]
  return candidates
    .map((candidate, index) => {
      const why = reasons(candidate)
      const apart = distance(candidate.classification.weights, target)
      return { index, step: Math.round(apart / 20),
        ranked: { candidate, gap: apart / 2, reasons: why, score: why.reduce((sum, reason) => sum + reason.points, 0) } }
    })
    .sort((a, b) => a.step - b.step || b.ranked.score - a.ranked.score || a.index - b.index)
    .map(item => item.ranked)
}
export const rank = (...of: Parameters<typeof explainRank>) => explainRank(...of).map(item => item.candidate)

// The set on the page, or the latest one, with every candidate that's showing or still could, in the order they rank now.
export function diagnose(saved: Saved, taste: Taste, onPage?: SetId): Diagnosis | undefined {
  const set = onPage ?? (['answers', 'reading'] as const).filter(id => saved.pools[id]).sort((a, b) => saved.pools[b]!.id.localeCompare(saved.pools[a]!.id))[0]
  const pool = set && saved.pools[set]
  if (!pool) return
  const other = saved.pools[set === 'reading' ? 'answers' : 'reading']?.shown ?? []
  const usable = pool.candidates.filter(candidate => pool.shown.includes(candidate.workId)
    || (!isAdding(taste.adding, candidate) && !excluded(candidate, saved, taste.entries)))
  return { set, at: pool.id, target: pool.target, answers: pool.answers, made: pool.made,
    candidates: explainRank(usable, pool.target, saved.feedback, taste, wantsNovelty(pool.answers ?? {})).map(item => {
      const { workId } = item.candidate
      return { ...item, place: pool.shown.includes(workId) ? 'here' : other.includes(workId) ? 'other' : undefined }
    }) }
}

// Open Library can hold the same book under several work IDs.
const about = (candidate: Candidate) => ({ workId, title, authors }: Feedback) =>
  workId === candidate.workId || duplicate({ ...blankBook, title, authors }, candidate.book)
// Not right now wears off, and the book can be suggested again.
export const counts = ({ why, at }: Feedback) => why !== 'later' || Date.now() - Date.parse(at) < laterDays * 86_400_000
export const turnedDown = (candidate: Candidate, saved: Saved) => saved.feedback.filter(about(candidate)).some(item => item.action === 'no' && counts(item))

// Not to be suggested anew: read, reading, turned down, or added to To Read from here.
export function excluded(candidate: Candidate, saved: Saved, entries: Entry[]) {
  return entries.some(entry => entry.status !== 'want' && duplicate(entry.book, candidate.book))
    || saved.feedback.filter(counts).some(about(candidate))
}

// Clears places whose book was turned down and fills every empty place from the pool, leaving the others alone. A book
// that's now in the library keeps its place.
export function settle(saved: Saved, taste: Taste): Saved {
  const pools = { ...saved.pools }
  let changed = false
  for (const id of ['reading', 'answers'] as const) {
    const pool = pools[id]
    if (!pool) continue
    const other = new Set(pools[id === 'reading' ? 'answers' : 'reading']?.shown)
    const showing = pool.candidates.filter(candidate => pool.shown.includes(candidate.workId) && !turnedDown(candidate, saved))
    const kept = pool.shown.map(workId => showing.some(candidate => candidate.workId === workId) ? workId : null)
    const next = !kept.includes(null) ? [] : rank(
      pool.candidates.filter(candidate => !other.has(candidate.workId) && !isAdding(taste.adding, candidate) && !excluded(candidate, saved, taste.entries)
        && !showing.some(item => item.workId === candidate.workId || duplicate(item.book, candidate.book))),
      pool.target, saved.feedback, taste, wantsNovelty(pool.answers ?? {}))
    const shown = kept.map(workId => workId ?? next.shift()?.workId ?? null)
    if (shown.some((workId, index) => workId !== pool.shown[index])) {
      pools[id] = { ...pool, shown }
      changed = true
    }
  }
  return changed ? { ...saved, pools } : saved
}

// Five more places at the end, for settle to fill.
export function addPlaces(saved: Saved, set: SetId): Saved {
  const pool = saved.pools[set]
  return pool ? { ...saved, pools: { ...saved.pools, [set]: { ...pool, shown: [...pool.shown, ...Array<null>(setSize).fill(null)] } } } : saved
}

export function setShort(saved: Saved, set: SetId, short: boolean): Saved {
  const pool = saved.pools[set]
  return !pool || !!pool.short === short ? saved : { ...saved, pools: { ...saved.pools, [set]: { ...pool, short } } }
}

// Takes away places at the end that couldn't be filled. `keep` are places with something else in them.
export function dropEmptyPlaces(saved: Saved, set: SetId, keep: number[]): Saved {
  const pool = saved.pools[set]
  if (!pool) return saved
  let length = pool.shown.length
  while (length > setSize && pool.shown[length - 1] === null && !keep.includes(length - 1)) length--
  return length === pool.shown.length ? saved : { ...saved, pools: { ...saved.pools, [set]: { ...pool, shown: pool.shown.slice(0, length) } } }
}

// The set there is for a kind, if any. One made from other answers doesn't count.
export function currentPool(saved: Saved, id: SetId) {
  const pool = saved.pools[id]
  return pool && (id === 'reading' || sameAnswers(pool.answers, saved.answers)) ? pool : undefined
}

export const needsMore = (pool: Pool | undefined) => !!pool && (pool.declines >= declineLimit || pool.shown.includes(null))

export function newPool(target: Weights, candidates: Candidate[], answers?: Pool['answers']): Pool {
  return { id: new Date().toISOString(), target, candidates, answers, shown: Array(setSize).fill(null), declines: 0 }
}

// New candidates for a pool that ran out: what's showing stays, and the unused rest makes way.
export function refill(pool: Pool, target: Weights, candidates: Candidate[]): Pool {
  const showing = pool.candidates.filter(candidate => pool.shown.includes(candidate.workId))
  return { ...pool, target, declines: 0, short: false,
    candidates: [...showing, ...candidates.filter(candidate => !showing.some(({ workId }) => workId === candidate.workId))] }
}

// Empties a turned-down book's place. Three in a row ask for more; adding a book starts the count again.
export function clearPlace(saved: Saved, set: SetId, workId: string): Saved {
  const pool = saved.pools[set]
  return pool ? { ...saved, pools: { ...saved.pools, [set]: { ...pool,
    shown: pool.shown.map(id => id === workId ? null : id), declines: pool.declines + 1, short: false } } } : saved
}
export function keepGoing(saved: Saved, set: SetId): Saved {
  const pool = saved.pools[set]
  return pool ? { ...saved, pools: { ...saved.pools, [set]: { ...pool, declines: 0 } } } : saved
}

// The latest action on a book replaces an earlier one, such as when it moves from To Read to Reading.
export function recordFeedback(saved: Saved, set: SetId, { workId, book, genres, classification }: Candidate, action: Action, rating: number | null = null): Saved {
  return { ...saved, feedback: [...saved.feedback.filter(item => item.workId !== workId), { workId, action, set, at: new Date().toISOString(), title: book.title, authors: book.authors,
    genres, benefits: classification.benefits, ...(action === 'read' && { rating }) }] }
}

export type Placed = { set: SetId; poolId: string; index: number; candidate: Candidate }

// Returns a book to its place, and its replacement to the pool. A replacement that's been added to the library, or is
// `adding` now, stays after it.
export function putBack(saved: Saved, { set, poolId, index, candidate }: Placed, adding: Candidate[] = []): Saved {
  const pool = saved.pools[set]
  // Another tab may have shown it again already.
  if (pool?.id !== poolId || pool.shown.includes(candidate.workId)) return saved
  const added = [...saved.feedback, ...adding].some(item => item.workId === pool.shown[index])
  return { ...saved, pools: { ...saved.pools, [set]: { ...pool,
    shown: [...pool.shown.slice(0, index), candidate.workId, ...pool.shown.slice(added ? index : index + 1)],
    candidates: pool.candidates.some(item => item.workId === candidate.workId) ? pool.candidates : [...pool.candidates, candidate],
  } } }
}

// Says why a book was turned down. One that's only not right now, or already known, says nothing about the suggestions,
// so it doesn't count towards asking for more.
export function giveReason(saved: Saved, { set, poolId, candidate }: Placed, why: Why): Saved {
  const pool = saved.pools[set]
  const fair = why === 'later' || why === 'known'
  return { ...saved,
    feedback: saved.feedback.map(item => item.workId === candidate.workId && item.action === 'no' ? { ...item, why } : item),
    pools: fair && pool?.id === poolId ? { ...saved.pools, [set]: { ...pool, declines: Math.max(0, pool.declines - 1) } } : saved.pools }
}

// Takes back a Not for me.
export function undoDecline(saved: Saved, placed: Placed, adding?: Candidate[]): Saved {
  const feedback = saved.feedback.filter(item => !(item.workId === placed.candidate.workId && item.action === 'no'))
  const pool = saved.pools[placed.set]
  const pools = pool?.id === placed.poolId ? { ...saved.pools, [placed.set]: { ...pool, declines: Math.max(0, pool.declines - 1) } } : saved.pools
  return putBack({ ...saved, feedback, pools }, placed, adding)
}
