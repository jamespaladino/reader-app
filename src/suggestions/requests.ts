// What the page and the companion server exchange. Shared by both, so keep it free of browser- or Node-only code.
import type { Weights } from '../insights/classification.ts'

export const classifyBatch = 20
export const candidateCount = 15
export const promptLimit = 500

export type ClassifyRequest = {
  books: { id: string; title: string; authors: string[]; description?: string; genres: string[] }[]
}
export type Classified = { weights: Weights; benefits: string[]; rationale: string }
export type ClassifyResponse = { model: string; books: (Classified & { id: string })[] }

// What the AI understood a prompt to need: a mix, and the specific capacities. Missing when it's only about a topic or a kind of book.
export type Need = { weights: Weights; benefits: string[] }

type Title = { title: string; author?: string; rating?: number }
export type SuggestRequest = {
  target: Weights
  // What the reader asked for in their own words, in place of the questions.
  prompt?: string
  benefits: string[]
  // How their latest reading differs from what came before, in everyday words.
  shift?: { more: string; less: string }
  // Prefer authors and genres that are new to the reader.
  novelty: boolean
  // Only this type of book. Missing for either.
  type?: 'fiction' | 'nonfiction'
  authors: string[]
  genres: string[]
  read: Title[]
  toRead: Title[]
  interested: string[]
  // `dislikes` is what put them off, when they said.
  declined: { title: string; dislikes?: 'author' | 'subject' }[]
  // Titles not to suggest: reading now, already showing, or already acted on.
  avoid: string[]
}
// How far a book is from what the reader reads now, by the AI's own label.
export const reaches = ['close', 'adjacent', 'stretch'] as const
export type Reach = (typeof reaches)[number]
// Why these books, asked for with the same request.
export type SummaryResponse = { summary: string }
export type SuggestResponse = { model: string; need?: Need; books: (Classified & { title: string; author: string; genres: string[]; reason: string; reach?: Reach })[] }
