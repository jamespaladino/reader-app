// The AI jobs behind the Recommendations page: classifying books, finding candidates, and saying why they were chosen. This file holds
// the shape of each answer and the checks on it, prompts.ts the instructions; companion.ts handles access, the budget and the request itself.
import { z } from 'zod'
import { archetypes } from '../src/insights/classification.ts'
import { toHundred } from '../src/suggestions/nutrition.ts'
import { classifySystem, suggestInstructions, summarySystem } from '../src/suggestions/prompts.ts'
import { candidateCount, classifyBatch, promptLimit, reaches, type Classified, type ClassifyResponse, type Need, type SuggestResponse, type SummaryResponse } from '../src/suggestions/requests.ts'
import { mockCandidates } from './suggestions-mock.ts'

const text = (max: number) => z.string().max(max)
const percent = z.number().min(0).max(100)
const weightsSchema = z.object({ Artist: percent, Warrior: percent, Philosopher: percent })
const titles = (max: number) => z.array(z.object({ title: text(500), author: text(200).optional(), rating: z.number().int().min(1).max(5).optional() })).max(max)

const classifyInput = z.object({
  books: z.array(z.object({
    id: text(40).min(1), title: text(500).min(1), authors: z.array(text(200)).max(5), description: text(800).optional(), genres: z.array(text(100)).max(8),
  })).min(1).max(classifyBatch),
})
const suggestInput = z.object({
  target: weightsSchema, prompt: z.string().trim().min(1).max(promptLimit).optional(), benefits: z.array(text(60)).max(56), shift: z.object({ more: text(100), less: text(100) }).optional(), novelty: z.boolean(), type: z.enum(['fiction', 'nonfiction']).optional(),
  authors: z.array(text(200)).max(8), genres: z.array(text(100)).max(8), read: titles(60), toRead: titles(30),
  interested: z.array(text(500)).max(20), avoid: z.array(text(500)).max(60),
  declined: z.array(z.object({ title: text(500), dislikes: z.enum(['author', 'subject']).optional() })).max(20),
})

const string = { type: 'string' }
const strings = { type: 'array', items: string }
const object = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const mixed = { artist: { type: 'integer' }, warrior: { type: 'integer' }, philosopher: { type: 'integer' }, benefits: strings }
// `first` comes before the books, so it's settled before they're chosen.
const listOf = (fields: Record<string, unknown>, first: Record<string, unknown> = {}) =>
  object({ ...first, books: { type: 'array', items: object({ ...fields, ...mixed, rationale: string }) } })

const answerShape = z.object({ books: z.array(z.unknown()) })
const classifiedShape = z.object({
  artist: percent, warrior: percent, philosopher: percent,
  benefits: z.array(z.string().trim().toLowerCase().min(1).max(60)), rationale: z.string().trim().min(1).max(600),
})

// The schema can't hold the model to these rules, so they're checked here: weights that total 100 once small slips are
// rounded to 5s, and 3 to 6 different benefits. Null for a book that breaks them.
export function checkClassified(item: unknown): Classified | null {
  const parsed = classifiedShape.safeParse(item)
  if (!parsed.success) return null
  const { artist, warrior, philosopher, rationale } = parsed.data
  const total = artist + warrior + philosopher
  const benefits = [...new Set(parsed.data.benefits)].slice(0, 6)
  if (Math.abs(total - 100) > 10 || benefits.length < 3) return null
  return { weights: toHundred({ Artist: artist, Warrior: warrior, Philosopher: philosopher }, 5), benefits, rationale }
}

// What a prompt was understood to need. Undefined when it says nothing about that, or breaks the rules.
export function checkNeed(item: unknown): Need | undefined {
  const parsed = classifiedShape.omit({ rationale: true }).safeParse(item)
  if (!parsed.success) return
  const { artist, warrior, philosopher } = parsed.data
  const benefits = [...new Set(parsed.data.benefits)].slice(0, 6)
  if (Math.abs(artist + warrior + philosopher - 100) > 10 || !benefits.length) return
  return { weights: toHundred({ Artist: artist, Warrior: warrior, Philosopher: philosopher }, 5), benefits }
}

function parseBooks<T>(answer: string, read: (item: unknown, classified: Classified) => T | null): T[] {
  let data: unknown
  try { data = JSON.parse(answer) } catch { return [] }
  const parsed = answerShape.safeParse(data)
  return parsed.success ? parsed.data.books.flatMap(item => {
    const classified = checkClassified(item)
    const result = classified && read(item, classified)
    return result ? [result] : []
  }) : []
}

export type Job = {
  // The name in the spending ledger.
  feature: string
  system: string
  message: string
  tier: 'batch' | 'summary'
  // Without one, the answer is plain text and streams.
  schema?: Record<string, unknown>
  // What the mock provider answers.
  mock: string
  // Undefined when there's nothing usable in the answer.
  parse(answer: string, model: string): object | undefined
}

// Stands in for a classification: always the same for a title, and different between titles.
function mockClassified(title: string) {
  const seed = [...title].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7)
  const artist = 10 + seed % 12 * 5
  const warrior = 5 + seed % 5 * 5
  const capacities = { artist: ['empathy', 'imagination'], warrior: ['courage', 'resilience'], philosopher: ['perspective', 'meaning'] }
  return { artist, warrior, philosopher: 100 - artist - warrior,
    benefits: [...capacities.artist, seed % 2 ? capacities.warrior[0] : capacities.warrior[1], capacities.philosopher[seed % 2]],
    rationale: 'A mock classification. No AI was called.' }
}

export function classifyJob(body: unknown): Job {
  const { books } = classifyInput.parse(body)
  const ids = new Set(books.map(book => book.id))
  return {
    feature: 'classify-books', tier: 'batch', system: classifySystem, message: JSON.stringify({ books }), schema: listOf({ id: string }),
    mock: JSON.stringify({ books: books.map(book => ({ id: book.id, ...mockClassified(book.title) })) }),
    parse(answer, model): ClassifyResponse | undefined {
      const books = parseBooks(answer, (item, classified) => {
        const { id } = z.object({ id: z.string() }).catch({ id: '' }).parse(item)
        // Only books that were asked about, once each.
        return ids.delete(id) ? { id, ...classified } : null
      })
      return books.length ? { model, books } : undefined
    },
  }
}

export const suggestedShape = z.object({
  fiction: z.boolean(), title: z.string().trim().min(1).max(500), author: z.string().trim().min(1).max(200),
  genres: z.array(z.string().trim().min(1).max(60)).transform(genres => genres.slice(0, 3)), reason: z.string().trim().min(1).max(600),
  // Only a label, so a book isn't lost over it.
  reach: z.enum(reaches).optional().catch(undefined),
})

const mockNeed = { artist: 50, warrior: 15, philosopher: 35, benefits: ['empathy', 'presence', 'perspective'] }

export function suggestJob(body: unknown): Job {
  const input = suggestInput.parse(body)
  const known = new Set([...input.read.map(book => book.title), ...input.declined.map(book => book.title), ...input.avoid].map(title => title.toLowerCase()))
  // The mock puts books sharing a word with the prompt first, then the closest to the target, so its sets differ too.
  const words = input.prompt?.toLowerCase().match(/\p{L}{4,}/gu) ?? []
  const fits = (book: (typeof mockCandidates)[number]) => words.some(word => JSON.stringify(book).toLowerCase().includes(word)) ? 0 : 1
  const allowed = (fiction: boolean) => !input.type || fiction === (input.type === 'fiction')
  const mock = mockCandidates.map(book => ({ ...book, fiction: book.genres.some(genre => /fiction/i.test(genre)) }))
    .filter(book => !known.has(book.title.toLowerCase()) && allowed(book.fiction))
    .map(book => ({ book, gap: archetypes.reduce((sum, name) => sum + Math.abs(book[name.toLowerCase() as 'artist' | 'warrior' | 'philosopher'] - input.target[name]), 0) }))
    .sort((a, b) => fits(a.book) - fits(b.book) || a.gap - b.gap).slice(0, candidateCount)
    .map(({ book }, index) => ({ ...book, reach: reaches[index % reaches.length], rationale: 'A mock classification. No AI was called.', reason: 'A mock reason. No AI was called.' }))
  return {
    feature: 'suggest-books', tier: 'batch', system: suggestInstructions(input.prompt), message: JSON.stringify(input),
    schema: listOf({ title: string, author: string, reach: { type: 'string', enum: reaches }, fiction: { type: 'boolean' }, genres: strings, reason: string }, input.prompt ? { need: object(mixed) } : {}),
    mock: JSON.stringify({ ...(input.prompt && { need: mockNeed }), books: mock }),
    parse(answer, model): SuggestResponse | undefined {
      const books = parseBooks(answer, (item, classified) => {
        const parsed = suggestedShape.safeParse(item)
        if (!parsed.success) return null
        const { fiction, ...book } = parsed.data
        return allowed(fiction) ? { ...book, ...classified } : null
      })
      // The answer holds JSON whenever it holds books.
      const need = input.prompt && books.length ? checkNeed((JSON.parse(answer) as { need?: unknown }).need) : undefined
      return books.length ? { model, ...(need && { need }), books } : undefined
    },
  }
}

// Why the books suit the reader, from the same request as the books and sent at the same time, so there's something to
// read while they're being found.
export function summaryJob(body: unknown): Job {
  return {
    feature: 'suggest-summary', tier: 'summary', system: summarySystem, message: JSON.stringify(suggestInput.parse(body)),
    mock: 'A mock summary of why these books suit you, a word at a time. No AI was called.',
    parse(answer): SummaryResponse | undefined { return answer.trim() ? { summary: answer.trim() } : undefined },
  }
}
