// The compact summary of a reader that a suggestion request sends, in place of the whole library.
import { roundedRating, type Entry } from '../library.ts'
import { completionYear, type readingShift } from './nutrition.ts'
import { wantedType, wantsNovelty } from './questions.ts'
import { counts, likedRating, wantedOf } from './pool.ts'
import { inWords } from './prompts.ts'
import type { Need, SuggestRequest } from './requests.ts'
import type { Answers, Saved, Weights } from './types.ts'

export const summaryLimits = { read: 60, toRead: 30, feedback: 20, avoid: 60, favourites: 8 }
// Fewer liked books than this say too little about taste.
export const lovedMinimum = 5

function mostCommon(values: string[], count: number) {
  const totals = new Map<string, number>()
  for (const value of values) totals.set(value, (totals.get(value) ?? 0) + 1)
  return [...totals].sort((a, b) => b[1] - a[1]).slice(0, count).map(([value]) => value)
}

export function readerSummary(entries: Entry[], saved: Saved, target: Weights, answers?: Answers, prompt?: string,
  { need, shift }: { need?: Need; shift?: ReturnType<typeof readingShift> } = {}): SuggestRequest {
  const title = ({ book, rating }: Entry) => ({ title: book.title, author: book.authors[0], ...(rating && { rating: roundedRating(rating) }) })
  const read = entries.filter(entry => entry.status === 'finished')
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (completionYear(b) ?? 0) - (completionYear(a) ?? 0))
  // Taste comes from the books the reader rated well, or from everything read when few are rated.
  const loved = read.filter(entry => (entry.rating ?? 0) >= likedRating)
  const basis = loved.length >= lovedMinimum ? loved : read
  const recent = [...saved.feedback].reverse()
  // Only this way's own books, so the prompt and the questions can find the same ones.
  const candidates = Object.entries(saved.pools).filter(([id]) => (id === 'prompt') === !!prompt).flatMap(([, pool]) => pool.candidates.filter(({ workId }) => pool.shown.includes(workId)))
  return {
    target,
    ...(prompt && { prompt }),
    benefits: wantedOf(answers, need),
    ...(shift && { shift: { more: inWords[shift.more], less: inWords[shift.less] } }),
    novelty: wantsNovelty(answers ?? {}),
    type: wantedType(answers ?? {}),
    authors: mostCommon(basis.flatMap(entry => entry.book.authors), summaryLimits.favourites),
    genres: mostCommon(basis.flatMap(entry => entry.book.genres), summaryLimits.favourites),
    read: read.slice(0, summaryLimits.read).map(title),
    toRead: entries.filter(entry => entry.status === 'want').slice(0, summaryLimits.toRead).map(title),
    interested: recent.filter(item => item.action === 'want' || item.action === 'reading').slice(0, summaryLimits.feedback).map(item => item.title),
    declined: recent.filter(item => item.action === 'no' && item.why !== 'later' && item.why !== 'known').slice(0, summaryLimits.feedback)
      .map(({ title, why }) => ({ title, ...((why === 'author' || why === 'subject') && { dislikes: why }) })),
    avoid: [...new Set([
      ...entries.filter(entry => entry.status === 'reading').map(entry => entry.book.title),
      ...candidates.map(candidate => candidate.book.title),
      ...recent.filter(counts).map(item => item.title),
    ])].slice(0, summaryLimits.avoid),
  }
}
