// Reading nutrition and targets. Plain arithmetic; the rules are in SPEC.md under "How the numbers work".
import { archetypes } from '../insights/classification.ts'
import type { Entry } from '../library.ts'
import { chosenOptions, wantedBenefits } from './questions.ts'
import type { Answers, Classification, NutritionRow, Weights } from './types.ts'

export const recentYears = 3
export const recentMinimum = 5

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

// Leans away from what was read most lately: twice an equal third minus the recent share.
export function readingTarget(books: { entry: Entry; classification: Classification }[], thisYear: number): Weights {
  const recent = books.filter(({ entry }) => (completionYear(entry) ?? 0) > thisYear - recentYears)
  const basis = recent.length >= recentMinimum ? recent : books
  if (!basis.length) return toHundred(combine(() => 1), 5)
  const share = mean(basis.map(book => book.classification.weights))
  return toHundred(combine(name => Math.max(10, 200 / 3 - share[name])), 5)
}

export function answersTarget(reading: Weights, answers: Answers): Weights {
  const weighted = chosenOptions(answers).flatMap(option => option.weights ?? [])
  if (!weighted.length) return reading
  const wanted = mean(weighted)
  return toHundred(combine(name => 0.4 * reading[name] + 0.6 * wanted[name]), 5)
}

const list = (items: string[]) => items.length < 2 ? items.join('') : items.slice(0, -1).join(', ') + ' and ' + items.at(-1)

// How the second set differs from the first, from their targets and the answers.
export function describeDifference(reading: Weights, wanted: Weights, answers: Answers) {
  const changes = archetypes.map(name => ({ name, by: wanted[name] - reading[name] }))
  const more = changes.filter(change => change.by > 0).sort((a, b) => b.by - a.by).map(change => change.name)
  const less = changes.filter(change => change.by < 0).sort((a, b) => a.by - b.by).map(change => change.name)
  const benefits = wantedBenefits(answers).slice(0, 3)
  const mix = more.length ? `Your answers ask for more ${list(more)} and less ${list(less)} than your reading alone.`
    : 'Your answers keep the same mix as your reading alone.'
  return mix + (benefits.length ? ` They favour books that build ${list(benefits)}.` : '')
}
