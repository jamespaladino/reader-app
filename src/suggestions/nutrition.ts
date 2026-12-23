// Reading nutrition and targets. Plain arithmetic; the rules are in SPEC.md under "How the numbers work".
import { archetypes } from '../insights/classification.ts'
import type { Entry } from '../library.ts'
import { chosenOptions } from './questions.ts'
import type { Answers, Classification, NutritionRow, Weights } from './types.ts'

export const recentYears = 3
export const recentMinimum = 5
// The least a reading target gives any archetype, and how much of a target with answers comes from them.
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

// The average of the last few years' books, or of all of them when those are too few. Not rounded.
export function recentShare(books: { entry: Entry; classification: Classification }[], thisYear: number): { share?: Weights; lifetime: boolean } {
  const recent = books.filter(({ entry }) => (completionYear(entry) ?? 0) > thisYear - recentYears)
  const lifetime = recent.length < recentMinimum
  const basis = lifetime ? books : recent
  return { lifetime, share: basis.length ? mean(basis.map(book => book.classification.weights)) : undefined }
}

// Leans away from what was read most lately: twice an equal third minus the recent share.
export function readingTarget(books: { entry: Entry; classification: Classification }[], thisYear: number): Weights {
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

export function answersTarget(reading: Weights, answers: Answers): Weights {
  const wanted = answersMix(answers)
  if (!wanted) return reading
  return toHundred(combine(name => (1 - answersPart) * reading[name] + answersPart * wanted[name]), 5)
}

// The target a search uses, with the steps that led to it.
export function targetFor(books: { entry: Entry; classification: Classification }[], thisYear: number, answers?: Answers) {
  const reading = readingTarget(books, thisYear)
  return { ...recentShare(books, thisYear), reading, wanted: answers && answersMix(answers), target: answers ? answersTarget(reading, answers) : reading }
}
