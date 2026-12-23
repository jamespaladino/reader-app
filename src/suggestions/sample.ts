// A made-up reader for the preview (/preview.html), one starting point per state. The page itself runs on the same logic
// as in the app; only what it's connected to is made up, and nothing is saved.
import { blankBook, blankReading, type Entry } from '../library'
import type { UsageSummary } from '../ai/types'
import { answersMix, readingTarget, recentShare, towards } from './nutrition'
import { explainRank, newPool, wantedOf } from './pool'
import { readerSummary } from './reader'
import { matchKey } from './match'
import { keepRun, type Services } from './services'
import { blankSaved, type Answers, type Candidate, type Classification, type Made, type RunOutput, type Saved, type SearchOutput, type SetId, type Weights } from './types'

const classification = (Artist: number, Warrior: number, Philosopher: number, benefits: string, rationale: string): Classification =>
  ({ weights: { Artist, Warrior, Philosopher }, benefits: benefits.split(', '), rationale, model: 'sample' })

type Read = [title: string, author: string, year: number | null, rating: number | null, genre: string, classification: Classification | null]
const library: Read[] = [
  ['Gilead', 'Marilynne Robinson', 2026, 5, 'Fiction', classification(60, 5, 35, 'tenderness, gratitude, reflection', 'A dying father’s letter invites patience, forgiveness and close attention to ordinary life.')],
  ['Stoner', 'John Williams', 2026, 5, 'Fiction', classification(55, 15, 30, 'empathy, integrity, self-knowledge', 'A quiet life told with great feeling, and a study of holding to what you love.')],
  ['The Remains of the Day', 'Kazuo Ishiguro', 2026, 4, 'Fiction', classification(60, 5, 35, 'empathy, self-awareness, regret', 'An unreliable narrator teaches the reader to notice what is left unsaid.')],
  ['Meditations', 'Marcus Aurelius', 2025, 5, 'Philosophy', classification(5, 35, 60, 'self-command, perspective, equanimity', 'Private notes on judgment and duty that ask to be practised, not only understood.')],
  ['Bluets', 'Maggie Nelson', 2025, 4, 'Essays', classification(70, 0, 30, 'sensitivity, self-expression, attention', 'Fragments on colour and grief that widen how feeling can be put into words.')],
  ['The Courage to Be', 'Paul Tillich', 2024, 3, 'Philosophy', classification(10, 30, 60, 'meaning, courage, acceptance', 'Argues that courage is the ground of a meaningful life, in demanding prose.')],
  ['Invisible Cities', 'Italo Calvino', 2022, 4, 'Fiction', classification(75, 0, 25, 'imagination, wonder, play', 'Short prose poems that exercise invention more than argument.')],
  ['Man’s Search for Meaning', 'Viktor E. Frankl', null, 5, 'Psychology', classification(20, 30, 50, 'meaning, resilience, perspective', 'A witness’s account that turns suffering into a question about purpose.')],
  // Nothing on Open Library matches this one.
  ['Letters from my grandfather', 'Family papers', 2025, null, 'Memoir', null],
]
const made = '2026-01-01T12:00:00Z'
const workId = (index: number) => 'OL' + index + 'W'
const entries: Entry[] = library.map(([title, author, year, rating, genre], index) => ({ ...blankReading,
  id: 'sample-' + index, book_id: 'sample-' + index, created_at: made, updated_at: made, status: 'finished', finished_year: year, rating,
  book: { ...blankBook, id: 'sample-' + index, created_at: made, updated_at: made, title, authors: [author], genres: [genre],
    external_source: 'open_library', external_id: library[index][5] ? workId(index + 1) : null } }))
const classified = Object.fromEntries(library.flatMap(([, , , , , value], index) => value ? [[workId(index + 1), value]] : []))

type Idea = [title: string, author: string, artist: number, warrior: number, philosopher: number, benefits: string, reason: string]
const forReading: Idea[] = [
  ['Endurance', 'Alfred Lansing', 10, 75, 15, 'resilience, leadership, courage', 'Shackleton’s crew live out the steadiness Marcus Aurelius only describes.'],
  ['The Old Man and the Sea', 'Ernest Hemingway', 35, 50, 15, 'perseverance, dignity, courage', 'As spare as Stoner, but its hero acts instead of enduring.'],
  ['True Grit', 'Charles Portis', 35, 60, 5, 'determination, boldness, humour', 'A voice as strong as the one in Gilead, with far more nerve.'],
  ['Discourses and Selected Writings', 'Epictetus', 5, 50, 45, 'self-command, discipline, judgment', 'The teacher behind Meditations, and more practical than his famous reader.'],
  ['Wind, Sand and Stars', 'Antoine de Saint-Exupéry', 35, 45, 20, 'courage, camaraderie, wonder', 'Lyrical like Invisible Cities, but earned in a cockpit.'],
  ['The Right Stuff', 'Tom Wolfe', 25, 65, 10, 'nerve, ambition, composure', 'Shows courage as a habit, where The Courage to Be treats it as an idea.'],
  ['West with the Night', 'Beryl Markham', 40, 50, 10, 'independence, boldness, wonder', 'Prose to match the novels you rate highest, from a life of taking off.'],
  ['The War of Art', 'Steven Pressfield', 25, 60, 15, 'discipline, creativity, resolve', 'Turns the feeling in Bluets into a daily practice.'],
  ['Letters from a Stoic', 'Seneca', 10, 40, 50, 'equanimity, judgment, courage', 'Warmer than Meditations and full of things to try.'],
  ['Into Thin Air', 'Jon Krakauer', 20, 60, 20, 'judgment, resilience, humility', 'A hard look at when determination stops being a virtue.'],
  ['Shoe Dog', 'Phil Knight', 20, 70, 10, 'initiative, persistence, risk-taking', 'A memoir about starting before you feel ready.'],
  ['Hiroshima', 'John Hersey', 35, 25, 40, 'compassion, resilience, moral attention', 'As restrained as Ishiguro, about people who had to act.'],
  ['The Long Walk', 'Sławomir Rawicz', 15, 75, 10, 'endurance, solidarity, will', 'Survival told plainly, a companion to Frankl.'],
  ['Personal Memoirs', 'Ulysses S. Grant', 10, 65, 25, 'leadership, clarity, steadiness', 'Clear prose from someone who had to decide.'],
  ['A Time of Gifts', 'Patrick Leigh Fermor', 50, 35, 15, 'adventure, curiosity, openness', 'An eighteen-year-old walks across Europe, with Calvino’s eye for cities.'],
]
const forAnswers: Idea[] = [
  ['Deep Survival', 'Laurence Gonzales', 10, 65, 25, 'composure, judgment, courage', 'Explains how people like Frankl keep going when others stop.'],
  ['The Obstacle Is the Way', 'Ryan Holiday', 5, 75, 20, 'agency, discipline, resilience', 'Meditations turned into instructions.'],
  ['Watership Down', 'Richard Adams', 40, 50, 10, 'leadership, courage, loyalty', 'A novel about finding the confidence to lead.'],
  ['Educated', 'Tara Westover', 30, 45, 25, 'self-trust, courage, independence', 'Where Stoner accepts his lot, Westover refuses hers.'],
  ['Long Walk to Freedom', 'Nelson Mandela', 15, 60, 25, 'conviction, leadership, patience', 'Conviction tested over decades, in a voice as calm as Gilead’s.'],
  ['Touching the Void', 'Joe Simpson', 15, 75, 10, 'will, resilience, composure', 'One decision after another, with no time for doubt.'],
  ['Beowulf', 'Seamus Heaney', 45, 50, 5, 'courage, honour, wonder', 'The oldest story here about walking towards the thing you fear.'],
  ['The Hero with a Thousand Faces', 'Joseph Campbell', 35, 30, 35, 'courage, meaning, imagination', 'Follows the pattern behind the stories you already love.'],
  ['Open', 'Andre Agassi', 30, 55, 15, 'self-knowledge, perseverance, honesty', 'Winning for years before choosing the life.'],
  ['My Own Words', 'Ruth Bader Ginsburg', 10, 50, 40, 'assertiveness, reasoning, persistence', 'Firm without raising its voice.'],
  ['Shackleton’s Boat Journey', 'F. A. Worsley', 10, 80, 10, 'courage, skill, teamwork', 'The most daring part of the voyage, by the man who steered it.'],
  ['The Gift of Fear', 'Gavin de Becker', 10, 60, 30, 'self-trust, assertiveness, awareness', 'Practical confidence in your own judgment.'],
  ['Circe', 'Madeline Miller', 55, 35, 10, 'independence, courage, empathy', 'A quiet character learns to use her power.'],
  ['The Art of Learning', 'Josh Waitzkin', 15, 60, 25, 'composure, discipline, curiosity', 'How to perform when it counts.'],
  ['Wild', 'Cheryl Strayed', 45, 45, 10, 'resilience, self-trust, healing', 'Grief like that in Bluets, walked off over a thousand miles.'],
]
const more: Idea[] = [
  ['The Tiger', 'John Vaillant', 25, 55, 20, 'courage, respect, attention', 'A hunt told with a novelist’s patience.'],
  ['Kon-Tiki', 'Thor Heyerdahl', 20, 70, 10, 'daring, initiative, wonder', 'An idea nobody believed, tested at sea.'],
  ['The Worst Journey in the World', 'Apsley Cherry-Garrard', 25, 60, 15, 'endurance, loyalty, reflection', 'Polar courage with Stoner’s sadness.'],
  ['Gates of Fire', 'Steven Pressfield', 25, 70, 5, 'courage, discipline, loyalty', 'What holds people together under pressure.'],
  ['The Boys in the Boat', 'Daniel James Brown', 25, 65, 10, 'teamwork, resilience, trust', 'Nine people learning to rely on each other.'],
]
const candidates = (ideas: Idea[], from: number): Candidate[] => ideas.map(([title, author, artist, warrior, philosopher, benefits, reason], index) => {
  const id = workId(from + index)
  return { workId: id, reason, genres: [], classification: classification(artist, warrior, philosopher, benefits, reason),
    book: { ...blankBook, title, authors: [author], external_source: 'open_library', external_id: id } }
})
const [readingIdeas, answersIdeas, moreIdeas] = [candidates(forReading, 101), candidates(forAnswers, 201), candidates(more, 301)]

const matches = Object.fromEntries(entries.filter(entry => entry.id === 'sample-8').map(entry => [matchKey(entry.book), null]))
const base: Saved = { ...blankSaved, matches }
const read = entries.flatMap(entry => { const found = classified[entry.book.external_id ?? '']; return found ? [{ entry, classification: found }] : [] })
const target = readingTarget(read, 2026)
const summaries = {
  reading: 'You’ve spent the last few years with quiet, reflective books like Stoner. These lean the other way, towards people who act, risk something and keep going.',
  answers: 'You asked for courage and a push into action. These follow people who find their nerve, with enough of the inward writing you rate highly.',
  prompt: 'You asked for something funny about getting older. These keep a light touch, with the honesty you liked in Stoner.',
}
const one: Saved = { ...base, showing: 'reading', pools: { reading: { ...newPool(target, readingIdeas), summary: summaries.reading } } }
const answers = { develop: ['Courage'], experience: ['Action'] }
const answersTarget = towards(target, answersMix(answers))
const answered: Saved = { ...base, showing: 'answers', answers, pools: { ...one.pools, answers: { ...newPool(answersTarget, answersIdeas, answers), summary: summaries.answers } } }
const prompt = 'Something funny about getting older, not too heavy'
const need = { weights: { Artist: 60, Warrior: 10, Philosopher: 30 }, benefits: ['humour', 'acceptance', 'perspective'] }
const promptTarget = towards(target, need.weights)
const prompted: Saved = { ...answered, way: 'prompt', showing: 'prompt', prompt, pools: { ...answered.pools, prompt: { ...newPool(promptTarget, [...moreIdeas, ...readingIdeas], undefined, prompt, need), summary: summaries.prompt } } }
const short: Saved = { ...base, showing: 'reading', pools: { reading: newPool(target, readingIdeas.slice(0, 4)) } }

const run = (id: string, at: string, feature: string, requests: number, costUsd: number, inputTokens: number, outputTokens: number, durationMs: number, stopped = false) =>
  ({ id, at, feature, requests, costUsd, inputTokens, outputTokens, durationMs, stopped })
const usage: UsageSummary = { limitUsd: 5, todayUsd: 0.0291, monthUsd: 0.0291, totalUsd: 0.0291, requests: 12, conversations: 0, perConversationUsd: 0,
  byModel: [{ name: 'claude-haiku-5-5', costUsd: 0.0291, requests: 12 }],
  byFeature: [{ name: 'classify-books', costUsd: 0.0186, requests: 9 }, { name: 'suggest-books', costUsd: 0.0105, requests: 3 }], canEditBudget: true, runs: [
    run('4', '2026-12-22T18:42:00', 'suggest-books', 1, 0.0061, 0, 0, 0, true),
    run('3', '2026-12-22T18:40:00', 'suggest-books', 1, 0.0021, 2140, 3790, 24300),
    run('2', '2026-12-22T18:31:00', 'suggest-books', 1, 0.0023, 2095, 4120, 26800),
    run('1', '2026-12-22T18:12:00', 'classify-books', 9, 0.0186, 21400, 32900, 94000),
  ] }

const ranked = (candidates: Candidate[], target: Weights, wanted: string[]) => explainRank(candidates, target, [], { entries, classify: entry => classified[entry.book.external_id ?? ''] }, false, wanted)
const found = (run: string, at: string, set: SetId, target: Weights, candidates: Candidate[], made: Pick<Made, 'sent' | 'took'> & Partial<Made>, summary: string, answers?: Answers): SearchOutput => {
  const inOrder = ranked(candidates, target, wantedOf(answers, made.need))
  return { kind: 'search', run, at, set, pool: run, more: false, target, answers, summary, candidates: inOrder, shown: inOrder.slice(0, 5).map(item => item.candidate.workId),
    made: { ...recentShare(read, 2026), reading: target, ...made } }
}
const outputs: RunOutput[] = [
  found('3', '2026-12-22T18:40:00', 'answers', answersTarget, answersIdeas,
    { took: { ms: 31400, aiMs: 24300 }, wanted: answersMix(answers), sent: readerSummary(entries, base, answersTarget, answers) }, summaries.answers, answers),
  found('2', '2026-12-22T18:31:00', 'prompt', promptTarget, [...moreIdeas, ...readingIdeas],
    { took: { ms: 33900, aiMs: 26800 }, wanted: need.weights, need, sent: readerSummary(entries, base, target, undefined, prompt) }, summaries.prompt),
  { kind: 'classify', run: '1', at: '2026-12-22T18:12:00', books: read.map(({ entry, classification }) => ({ workId: entry.book.external_id!, title: entry.book.title, authors: entry.book.authors, classification })) },
]

const never = () => new Promise<never>(() => {})
type Setup = { saved?: Saved; entries?: Entry[]; services?: Partial<Services>; start?: 'classify' | 'suggest' }
const setups: Record<string, Setup> = {
  empty: { entries: [], saved: blankSaved },
  unclassified: { saved: blankSaved, services: { classifications: async () => ({}) } },
  classifying: { services: { classifications: async () => ({}), classify: never }, start: 'classify' },
  choose: {},
  returning: { saved: { ...answered, pools: { answers: answered.pools.answers }, answers: {}, showing: undefined, began: new Date(Date.now() + 1000).toISOString() } },
  nutrition: { saved: { ...base, way: 'questions' } },
  // The summary arrives a word at a time, and the books never do.
  suggesting: { services: { suggest: never, summarize: (_request, write) => {
    const words = summaries.reading.split(' ')
    words.forEach((_, index) => setTimeout(() => write(words.slice(0, index + 1).join(' ')), 60 * index))
    return never()
  } }, start: 'suggest' },
  suggestions: { saved: one },
  answered: { saved: answered },
  prompt: { saved: { ...base, way: 'prompt' } },
  prompted: { saved: prompted },
  replacing: { saved: short, services: { suggest: never } },
  error: { saved: short, services: { suggest: async () => { throw new Error('Open Library is temporarily unavailable. Try again in a moment.') } } },
  unavailable: { saved: one, services: { status: async () => ({ mock: false,
    unavailable: 'The companion server is not running. Start Holster with npm run dev or npm run preview.' }) } },
}

export function sampleSetup(state: string) {
  const setup = setups[state] ?? {}
  let saved = setup.saved ?? base
  let runs = outputs
  const services: Services = {
    load: () => saved,
    save: next => { saved = next },
    status: async () => ({ mock: false }),
    classifications: async ids => Object.fromEntries(ids.flatMap(id => classified[id] ? [[id, classified[id]]] : [])),
    classify: async books => Object.fromEntries(books.map(({ workId }) => [workId, classified[workId]])),
    onChange: () => () => {},
    alone: (_, work) => work(),
    match: async books => Object.fromEntries(books.map(book => [matchKey(book), null])),
    summarize: async ({ prompt, benefits }) => prompt ? summaries.prompt : benefits.length ? summaries.answers : summaries.reading,
    suggest: async ({ avoid, prompt }) => (prompt ? [...moreIdeas, ...answersIdeas, ...readingIdeas] : [...readingIdeas, ...answersIdeas, ...moreIdeas]).filter(({ book }) => !avoid.includes(book.title))
      .slice(avoid.length ? 10 : 0).slice(0, 15),
    addBook: async () => {},
    outputs: () => runs,
    keepOutput: output => { runs = keepRun(runs, output) },
    usage: async () => usage,
    setBudget: async limitUsd => ({ ...usage, limitUsd }),
    ...setup.services,
  }
  return { entries: setup.entries ?? entries, services, start: setup.start }
}
