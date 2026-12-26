// What the Suggestions page works with. See SPEC.md for what each part does.
import type { Entry, Metadata, Reading, Status } from '../library.ts'
import type { UsageSummary } from '../ai/types.ts'
import type { Weights } from '../insights/classification.ts'
import type { Need, Reach, SuggestRequest } from './requests.ts'

export type { Weights }
export type Classification = { weights: Weights; benefits: string[]; rationale: string; model: string }

// The kinds of set, shown one at a time: from reading alone, from reading and the answers to the questions, and from
// reading and the reader's own prompt.
export type SetId = 'reading' | 'answers' | 'prompt'
// The two ways to ask, being compared. Each keeps its own set. Books can be in both, so neither way is held back by the
// other having found one first.
export type Way = 'questions' | 'prompt'
export const wayOf = (id: SetId): Way => id === 'prompt' ? 'prompt' : 'questions'
// Names for screen readers; neither shows on the page.
export const setNames: Record<SetId, string> = { reading: 'From your reading', answers: 'With your answers', prompt: 'From your prompt' }

// `genres` are the AI's, used only for feedback and scores. A book added to the library gets Open Library's.
// `reach` is missing on books found before the AI was asked for it.
// `benefits` are what the AI said it develops this time, in the words of the request. A saved classification may word them differently.
export type Candidate = { workId: string; book: Metadata; genres: string[]; classification: Classification; reason: string; benefits?: string[]; reach?: Reach }

// want, reading, read: added to the library there. no: Not for me.
export type Action = 'want' | 'reading' | 'read' | 'no'
export type Feedback = {
  workId: string; title: string; authors: string[]; genres: string[]; benefits: string[]
  action: Action; set: SetId; at: string; rating?: number | null
  // Why it was turned down, if the reader said.
  why?: Why
}
export const whys = { author: 'Not this author', subject: 'Not this subject', later: 'Not right now', known: 'Already know it' }
export type Why = keyof typeof whys

export type Answers = Partial<Record<QuestionId, string[]>>
export type QuestionId = 'develop' | 'lacking' | 'energy' | 'experience' | 'type'

// How a search was made, for the Runs tab.
export type Made = {
  // What the reading target leans away from. Undefined when there was nothing to go on.
  share?: Weights
  // Too few recent books, so that's lifetime reading.
  lifetime: boolean
  reading: Weights
  // What the answers or the prompt asked for by themselves.
  wanted?: Weights
  // What the prompt was understood to need.
  need?: Need
  // What the AI was sent. With a new prompt, its target is from reading alone, since the need comes back with the books.
  sent: SuggestRequest
  // How long it took: in all, and the AI's part. The rest is finding the books on Open Library and saving.
  took: { ms: number; aiMs: number }
}

export type Pool = {
  id: string
  target: Weights
  // The places on the page, in order: five, and five more for each search from the end of the list. Null while a book is being found for it.
  shown: (string | null)[]
  candidates: Candidate[]
  // Not for me in a row. After three, Show more asks for new candidates.
  declines: number
  // The answers this set was made from.
  answers?: Answers
  // Or the prompt it was made from.
  prompt?: string
  // And what that prompt was understood to need.
  need?: Need
  // Why these books, in the AI's words. Missing on sets saved before there was one.
  summary?: string
  // The last request failed or found too few, so only a button asks again, not reopening the page.
  short?: boolean
}

// One visit to the page: what's being asked, and the step it's on. Each visit starts blank, and this isn't stored.
export type Visit = {
  answers: Answers
  // As typed.
  prompt?: string
  // The way of asking that was chosen. Missing until one is.
  way?: Way
  // The set on the page. Missing on the steps before it.
  showing?: SetId
  // When it began. Sets made before then aren't reused. 
  began?: string
}

export type Saved = Visit & {
  version: 1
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
  // `status` is the book's in the library. `canDecline` is false once it's been added from here or read.
  // `declined` is there once it's been turned down, with the reason if one was given.
  books: ({ candidate: Candidate; status?: Status; canDecline: boolean; declined?: { why?: Why } } | null)[]
  finding: boolean
  // Why these books. Grows while a new set is being found.
  summary?: string
}

// One candidate, with how well it fits by Holster's own measure. `gap` is how many points would have to move to match the target.
export type Ranked = { candidate: Candidate; gap: number; score: number; reasons: { label: string; points: number }[] }

// What one run came back with, as it was then. `run` is the ID its requests share in the server's cost log.
export type SearchOutput = {
  kind: 'search'; run: string; at: string
  // The set it was for, by kind and pool ID. `more` when it added to one that was already there.
  set: SetId; pool: string; more: boolean
  target: Weights; answers?: Answers; made: Made
  // Every book found on Open Library, in the AI's order. `out` ones couldn't be recommended, such as those already read.
  candidates: (Ranked & { out?: boolean })[]
  shown: string[]
  summary?: string
}
export type ClassifyOutput = { kind: 'classify'; run: string; at: string; books: { workId: string; title: string; authors: string[]; classification: Classification }[] }
export type RunOutput = SearchOutput | ClassifyOutput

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
  // The page is a flow: choosing a way of asking, its questions or prompt in a pane over that, then the set.
  step: 'choose' | 'ask' | 'set'
  answers: Answers
  // The options now chosen for a question, if any.
  answer(question: QuestionId, chosen: string[]): void
  way?: Way
  choose(way: Way): void
  prompt: string
  write(prompt: string): void
  // Shows five with the answers, or from reading alone when nothing is answered. With a prompt, five that fit it, and
  // nothing happens while it's blank. Asks the AI only when there's no such
  // set already.
  search(): void
  // The same from the Search page, where unclassified Read books are classified first rather than from a button.
  seek(): void
  // Whether a search is preparing, finding, showing its books or has failed, rather than still being asked.
  seeking: boolean
  // Ends that, or closes the pane, with what was asked kept.
  leave(): void
  // To the first step, with what was asked kept. A request already on its way carries on. Missing on the first step and when AI requests can't be made.
  back?(): void
  set?: SetView
  error?: string
  // Missing when trying again can't help.
  retry?(): void
  // Why AI requests can't be made here. The AI buttons are left out when set.
  unavailable?: string
  classify(): void
  // AI requests finished since the app opened.
  requests: number
  // Five more at the end of the list. Missing without the AI.
  more?: () => void
  // What the latest runs from this browser came back with, newest first.
  outputs(): RunOutput[]
  // What has become of a book since a run found it.
  placeOf(output: SearchOutput, workId: string): 'shown' | 'declined' | undefined
  // Says why a book was turned down, and takes that back.
  because(set: SetId, workId: string, why: Why): void
  undo(set: SetId, workId: string): void
  // What requests have cost so far.
  usage(): Promise<UsageSummary>
  setBudget(limitUsd: number): Promise<UsageSummary>
  // Resolves when it's done. Rejects when the book couldn't be added, with its status as it was.
  act(set: SetId, workId: string, action: Action, reading?: Pick<Reading, 'rating' | 'finished_at' | 'finished_year'>): Promise<void>
}
