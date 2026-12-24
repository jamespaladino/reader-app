// Reading nutrition and targets. Plain arithmetic; the rules are in SPEC.md under "How the numbers work".
import { archetypes } from '../insights/classification.ts'
import type { Entry } from '../library.ts'
import { chosenOptions } from './questions.ts'
import type { Need } from './requests.ts'
import type { Answers, Classification, NutritionRow, Weights } from './types.ts'

// How much a book from each recent year counts: this year, last year, the year before.
export const recentWeights = [3, 2, 1]
export const recentYears = recentWeights.length
export const recentMinimum = 5
// Reading has shifted when the last two calendar years differ from the years before by this many points, with enough books in each.
export const shiftYears = 2
export const shiftMinimum = { books: 3, points: 10 }
// The least a reading target gives any archetype, and how much of a target comes from the answers or the prompt.
export const targetMinimum = 10
export const answersPart = 0.6

// Scales any three amounts to total 100 in whole steps. What rounding leaves over goes to the largest remainders.
export function toHundred(amounts: Weights, step = 1): Weights {
  const total = archetypes.reduce((sum, name) => sum + amounts[name], 0)
  const parts = archetypes.map(name => {
    const units = (total ? amounts[name] / total : 1 / 3) * 100 / step
    const whole = Math.floor(units + 1e-9)
    return { name, whole, rest: units - whole }
  })
  let left = 100 / step - parts.reduce((sum, part) => sum + part.whole, 0)
  for (const part of [...parts].sort((a, b) => b.rest - a.rest)) if (left > 0) { part.whole++; left-- }
  return Object.fromEntries(parts.map(part => [part.name, part.whole * step])) as Weights
}

function combine(weigh: (name: typeof archetypes[number]) => number): Weights {
  return Object.fromEntries(archetypes.map(name => [name, weigh(name)])) as Weights
}
const mean = (list: Weights[]) => combine(name => list.reduce((sum, weights) => sum + weights[name], 0) / list.length)

// Every book counts equally.
export const averageWeights = (list: Weights[]) => toHundred(mean(list))

export const completionYear = (entry: Entry) => entry.finished_at ? Number(entry.finished_at.slice(0, 4)) : entry.finished_year

// Lifetime, then years newest first. Books without a year count only towards Lifetime.
export function nutritionRows(books: NutritionRow['books']): NutritionRow[] {
  if (!books.length) return []
  const row = (label: string, list: NutritionRow['books']): NutritionRow =>
    ({ label, books: list, weights: averageWeights(list.map(book => book.classification.weights)) })
  const years = [...new Set(books.map(book => completionYear(book.entry)))].filter(year => year !== null).sort((a, b) => b - a)
  return [row('Lifetime', books), ...years.map(year => row(String(year), books.filter(book => completionYear(book.entry) === year)))]
}

type Classified = { entry: Entry; classification: Classification }[]

// The average of the last few years' books, the latest counting most, or of all of them equally when those are too few. Not rounded.
export function recentShare(books: Classified, thisYear: number): { share?: Weights; lifetime: boolean } {
  const recent = books.filter(({ entry }) => (completionYear(entry) ?? 0) > thisYear - recentYears)
  const lifetime = recent.length < recentMinimum
  const basis = lifetime ? books : recent.flatMap(book => Array<typeof book>(recentWeights[Math.max(0, thisYear - completionYear(book.entry)!)]).fill(book))
  return { lifetime, share: basis.length ? mean(basis.map(book => book.classification.weights)) : undefined }
}

// What the reader has lately read more and less of than before. Undefined when it's much the same, or there's too little to tell.
export function readingShift(books: Classified, thisYear: number) {
  const part = (wanted: (year: number) => boolean) => books.flatMap(({ entry, classification }) => {
    const year = completionYear(entry)
    return year && wanted(year) ? [classification.weights] : []
  })
  const lately = part(year => year > thisYear - shiftYears), before = part(year => year <= thisYear - shiftYears)
  if (Math.min(lately.length, before.length) < shiftMinimum.books) return
  const [now, then] = [mean(lately), mean(before)]
  const change = (name: typeof archetypes[number]) => now[name] - then[name]
  const order = [...archetypes].sort((a, b) => change(b) - change(a))
  return change(order[0]) >= shiftMinimum.points ? { more: order[0], less: order[order.length - 1] } : undefined
}

// Leans away from what was read most lately: twice an equal third minus the recent share.
export function readingTarget(books: Classified, thisYear: number): Weights {
  const { share } = recentShare(books, thisYear)
  if (!share) return toHundred(combine(() => 1), 5)
  return toHundred(combine(name => Math.max(targetMinimum, 200 / 3 - share[name])), 5)
}

// What the answers ask for by themselves. Undefined when none of them says anything about the mix.
export function answersMix(answers: Answers): Weights | undefined {
  // Each question counts the same, however many of its answers are chosen.
  const weighted = chosenOptions(answers).flatMap(options => {
    const weights = options.flatMap(option => option.weights ?? [])
    return weights.length ? [mean(weights)] : []
  })
  return weighted.length ? mean(weighted) : undefined
}

// A reading target moved towards what's asked for now.
export const towards = (reading: Weights, wanted?: Weights): Weights =>
  wanted ? toHundred(combine(name => (1 - answersPart) * reading[name] + answersPart * wanted[name]), 5) : reading

// The target a search uses, with the steps that led to it. Answers and a prompt's need count equally when there are both.
export function targetFor(books: Classified, thisYear: number, answers: Answers = {}, need?: Need) {
  const reading = readingTarget(books, thisYear)
  const asked = [answersMix(answers), need?.weights].flatMap(weights => weights ?? [])
  const wanted = asked.length ? mean(asked) : undefined
  return { ...recentShare(books, thisYear), reading, wanted, target: towards(reading, wanted) }
}
