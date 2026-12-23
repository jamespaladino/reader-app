// The compact summary of a reader that a suggestion request sends, in place of the whole library.
import type { Entry } from '../library.ts'
import { completionYear } from './nutrition.ts'
import { wantedBenefits, wantedType, wantsNovelty } from './questions.ts'
import { counts } from './pool.ts'
import type { SuggestRequest } from './requests.ts'
import type { Answers, Saved, Weights } from './types.ts'

const readLimit = 60
const toReadLimit = 30
const feedbackLimit = 20

function mostCommon(values: string[], count: number) {
  const totals = new Map<string, number>()
  for (const value of values) totals.set(value, (totals.get(value) ?? 0) + 1)
  return [...totals].sort((a, b) => b[1] - a[1]).slice(0, count).map(([value]) => value)
}

export function readerSummary(entries: Entry[], saved: Saved, target: Weights, answers?: Answers): SuggestRequest {
  const title = ({ book, rating }: Entry) => ({ title: book.title, author: book.authors[0], ...(rating && { rating }) })
  const read = entries.filter(entry => entry.status === 'finished')
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (completionYear(b) ?? 0) - (completionYear(a) ?? 0))
  // Taste comes from the books the reader rated well, or from everything read when few are rated.
  const loved = read.filter(entry => (entry.rating ?? 0) >= 4)
  const basis = loved.length >= 5 ? loved : read
  const recent = [...saved.feedback].reverse()
  const candidates = Object.values(saved.pools).flatMap(pool => pool.candidates.filter(({ workId }) => pool.shown.includes(workId)))
  return {
    target,
    benefits: wantedBenefits(answers ?? {}),
    novelty: wantsNovelty(answers ?? {}),
    type: wantedType(answers ?? {}),
    authors: mostCommon(basis.flatMap(entry => entry.book.authors), 8),
    genres: mostCommon(basis.flatMap(entry => entry.book.genres), 8),
    read: read.slice(0, readLimit).map(title),
    toRead: entries.filter(entry => entry.status === 'want').slice(0, toReadLimit).map(title),
    interested: recent.filter(item => item.action === 'want' || item.action === 'reading').slice(0, feedbackLimit).map(item => item.title),
    declined: recent.filter(item => item.action === 'no' && item.why !== 'later' && item.why !== 'known').slice(0, feedbackLimit)
      .map(({ title, why }) => ({ title, ...((why === 'author' || why === 'subject') && { dislikes: why }) })),
    avoid: [...new Set([
      ...entries.filter(entry => entry.status === 'reading').map(entry => entry.book.title),
      ...candidates.map(candidate => candidate.book.title),
      ...recent.filter(counts).map(item => item.title),
    ])].slice(0, 60),
  }
}
