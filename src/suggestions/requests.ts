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

type Title = { title: string; author?: string; rating?: number }
export type SuggestRequest = {
  target: Weights
  // What the reader asked for in their own words, in place of the questions.
  prompt?: string
  benefits: string[]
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
// Why these books, asked for with the same request.
export type SummaryResponse = { summary: string }
export type SuggestResponse = { model: string; books: (Classified & { title: string; author: string; genres: string[]; reason: string })[] }
