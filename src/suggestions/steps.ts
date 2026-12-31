// Going one step at a time, for the recommendations being tried over MCP: where the reader stands, the next step from there,
// and how far a book is from it. Plain arithmetic, with no AI.
import { archetypes } from '../insights/classification.ts'
import { roundedRating, type Entry } from '../library.ts'
import { completionYear, toHundred } from './nutrition.ts'
import { likedRating } from './pool.ts'
import type { Distance } from './prompts.ts'
import type { Classification, Weights } from './types.ts'

export const distances = ['Close to home', 'One step out', 'Somewhere new'] as const satisfies readonly Distance[]
// How many of 100 points the target may move from the reader's recent mix.
export const stepSize: Record<Distance, number> = { 'Close to home': 10, 'One step out': 35, 'Somewhere new': 60 }
// A book this many points from their recent mix is a leap, and how many of those the first five can hold.
export const leapPoints = 45
export const leapLimit: Record<Distance, number> = { 'Close to home': 0, 'One step out': 1, 'Somewhere new': 5 }
// Something asked for outright can be further away.
export const askedLeaps = 2

// How many of 100 points would have to move to turn one mix into the other.
export const pointsApart = (a: Weights, b: Weights) => archetypes.reduce((sum, name) => sum + Math.abs(a[name] - b[name]), 0) / 2

// The capacity they'd have to go furthest in: the direction of the step.
export const lightest = (standing: Weights, heading: Weights) =>
  archetypes.reduce((best, name) => heading[name] - standing[name] > heading[best] - standing[best] ? name : best)

// Part of the way from where they stand to where they're heading.
export function nextStep(standing: Weights, heading: Weights, distance: Distance): Weights {
  const apart = pointsApart(standing, heading)
  const part = apart ? Math.min(1, stepSize[distance] / apart) : 0
  return toHundred(Object.fromEntries(archetypes.map(name => [name, standing[name] + part * (heading[name] - standing[name])])) as Weights, 5)
}

// A step has to go somewhere: a book this much richer in the light capacity than their recent mix takes one. How many of the
// first five may not.
export const stepPoints = 10
export const stillLimit: Record<Distance, number> = { 'Close to home': 5, 'One step out': 1, 'Somewhere new': 5 }

// Keeps the order, but a book that would come first, or be one too many of its kind, waits until after the first books shown.
// `kindOf` is undefined for books with no limit.
export function holdBack<T, Kind extends string>(books: T[], kindOf: (book: T) => Kind | undefined, limits: Record<Kind, number>, shown: number): T[] {
  const first: T[] = [], later: T[] = []
  const counts: Partial<Record<Kind, number>> = {}
  for (const book of books) {
    const kind = kindOf(book), limit = kind ? limits[kind] : shown
    const free = !kind || limit >= shown || (first.length > 0 && (counts[kind] ?? 0) < limit)
    if (first.length >= shown || !free) { later.push(book); continue }
    if (kind) counts[kind] = (counts[kind] ?? 0) + 1
    first.push(book)
  }
  return [...first, ...later]
}

type Read = { entry: Entry; classification?: Classification }
const stalledDays = 180
const half = (sorted: number[]) => sorted[Math.floor((sorted.length - 1) / 2)]

// What the library shows about how someone reads, beyond their titles. `light` is the capacity the step is towards.
export function readingPicture(entries: Entry[], classify: (entry: Entry) => Classification | undefined, light: typeof archetypes[number] | undefined,
  highlights: { bookId: string }[], today: string) {
  const named = ({ book, rating }: Entry) => ({ title: book.title, author: book.authors[0], ...(rating && { rating: roundedRating(rating) }) })
  const read: Read[] = entries.filter(entry => entry.status === 'finished').map(entry => ({ entry, classification: classify(entry) }))
  const lengths = read.flatMap(({ entry }) => entry.book.page_count ?? []).sort((a, b) => a - b)
  const enjoyed = archetypes.flatMap(name => {
    const ratings = read.flatMap(({ entry, classification }) => classification && entry.rating
      && archetypes.every(other => classification.weights[name] >= classification.weights[other]) ? [entry.rating] : [])
    return ratings.length ? [{ capacity: name, books: ratings.length, average: Math.round(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length * 10) / 10 }] : []
  })
  // Books they liked, or didn't rate, that lean at least a little towards the light capacity.
  const doorways = light ? read.filter(({ entry, classification }) => classification && classification.weights[light] >= 25 && (entry.rating ?? likedRating) >= likedRating)
    .sort((a, b) => (b.entry.rating ?? 0) - (a.entry.rating ?? 0) || b.classification!.weights[light] - a.classification!.weights[light]
      || (completionYear(b.entry) ?? 0) - (completionYear(a.entry) ?? 0)).slice(0, 4).map(({ entry }) => named(entry)) : []
  const marks = new Map<string, number>()
  for (const { bookId } of highlights) marks.set(bookId, (marks.get(bookId) ?? 0) + 1)
  const marked = entries.filter(entry => (marks.get(entry.id) ?? 0) >= 3).sort((a, b) => marks.get(b.id)! - marks.get(a.id)!).slice(0, 5).map(named)
  const since = new Date(Date.parse(today) - stalledDays * 864e5).toISOString().slice(0, 10)
  const stalled = entries.filter(entry => entry.status === 'reading' && entry.started_at && entry.started_at.slice(0, 10) < since).map(named)
  return {
    ...enjoyed.length > 0 && { enjoyed }, ...doorways.length > 0 && { doorways },
    ...lengths.length > 0 && { pages: { usual: half(lengths), longest: lengths[lengths.length - 1] } },
    ...marked.length > 0 && { marked }, ...stalled.length > 0 && { stalled },
  }
}
