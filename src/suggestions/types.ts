// What the Suggestions page works with. See SPEC.md for what each part does.
import type { Entry, Metadata, Reading } from '../library.ts'
import type { Weights } from '../insights/classification.ts'

export type { Weights }
export type Classification = { weights: Weights; benefits: string[]; rationale: string; model: string }

// The two sets: from reading alone, and from reading and the answers to the questions.
export type SetId = 'reading' | 'answers'
export const setNames: Record<SetId, string> = { reading: 'From your reading', answers: 'With your answers' }

// `genres` are the AI's, used only for ranking. A book added to the library gets Open Library's.
export type Candidate = { workId: string; book: Metadata; genres: string[]; classification: Classification; reason: string }

// read: Already read. want: Add to To Read. no: Not interested. another: Suggest another.
export type Action = 'read' | 'want' | 'no' | 'another'
export type Feedback = {
  workId: string; title: string; authors: string[]; genres: string[]; benefits: string[]
  action: Exclude<Action, 'another'>; set: SetId; at: string; rating?: number | null
}

export type Answers = Partial<Record<QuestionId, string>>
export type QuestionId = 'develop' | 'lacking' | 'energy' | 'experience'

export type Pool = {
  id: string
  target: Weights
  // The five places on the page, in order. Null while a book is being found for it.
  shown: (string | null)[]
  candidates: Candidate[]
  // Passed over with Suggest another, for as long as this pool lasts.
  passed: string[]
  // Not interested in a row. Three asks for new candidates.
  declines: number
  // The answers this set was made from.
  answers?: Answers
}

export type Saved = {
  version: 1
  answers: Answers
  // Work IDs looked up for Read books that aren't linked to Open Library, by matchKey. Null when nothing matched.
  matches: Record<string, string | null>
  pools: Partial<Record<SetId, Pool>>
  feedback: Feedback[]
}
export const blankSaved: Saved = { version: 1, answers: {}, matches: {}, pools: {}, feedback: [] }

// One row of reading nutrition: Lifetime, or a year.
export type NutritionRow = { label: string; weights: Weights; books: { entry: Entry; classification: Classification }[] }

export type SetView = {
  id: SetId
  target: Weights
  // What the books showing add up to; missing while there are none.
  actual?: Weights
  books: ({ candidate: Candidate; onToRead: boolean } | null)[]
  finding: boolean
  // What came of this set's suggestions so far, in a sentence. Missing until a book is acted on.
  results?: string
}

// Everything the page shows and does. The component holds no logic of its own.
export type SuggestionsModel = {
  // Saved classifications are still being fetched.
  loading: boolean
  // No books marked Read.
  empty: boolean
  rows: NutritionRow[]
  // Read books still to classify, and those left out for having no Open Library match.
  unclassified: number
  unmatched: number
  classifying?: { done: number; total: number }
  answers: Answers
  answer(question: QuestionId, answer: string): void
  clearAnswers(): void
  // Sets that exist or are being found, in order.
  sets: SetView[]
  difference?: string
  // False when nothing is answered, or the answers haven't changed since the second set was made.
  canUseAnswers: boolean
  error?: string
  retry(): void
  // Why AI requests can't be made here. The AI buttons are left out when set.
  unavailable?: string
  classify(): void
  suggest(set: SetId): void
  // Resolves once saved, with a way to take it back after Not interested. Rejects when the book couldn't be added
  // to the library.
  act(set: SetId, workId: string, action: Action, reading?: Pick<Reading, 'rating' | 'finished_at' | 'finished_year'>): Promise<(() => void) | undefined>
}
