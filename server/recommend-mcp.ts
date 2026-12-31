// Recommendations over MCP. The reader's own AI proposes the books and Holster does the rest, with the same code as the
// Recommendations page: the brief says what to look for, then the proposals are checked and the first five that can be used are recommended. No AI is called here.
// Not for me and the page's other feedback stay in the browser, so neither tool knows about them.
import { z } from 'zod'
import { blankBook, duplicate, localToday, statuses, type Entry } from '../src/library.ts'
import { enoughCandidates, findBooks, linkedWorkId, tidyNames } from '../src/suggestions/match.ts'
import { findPastedMatch, titleSimilarity } from '../src/open-library.ts'
import { archetypes } from '../src/insights/classification.ts'
import { readingShift, recentMinimum, recentYears, targetFor, toHundred } from '../src/suggestions/nutrition.ts'
import { developsOf, excluded, setSize, wantedOf } from '../src/suggestions/pool.ts'
import { inWords, stepInstructions, suggestInstructions } from '../src/suggestions/prompts.ts'
import { questions, wantedType, wantsNovelty } from '../src/suggestions/questions.ts'
import { readerSummary } from '../src/suggestions/reader.ts'
import { candidateCount, promptLimit, reaches, type Need } from '../src/suggestions/requests.ts'
import { blankSaved, type Answers, type Candidate, type Classification, type QuestionId } from '../src/suggestions/types.ts'
import { askedLeaps, distances, holdBack, leapLimit, leapPoints, lightest, nextStep, pointsApart, readingPicture, stepPoints, stillLimit } from '../src/suggestions/steps.ts'
import type { LibrarySource } from './library-source.ts'
import { checkClassified, checkNeed, suggestedShape } from './suggestions.ts'

// How the books are chosen. `current` is the method in use, the same as the page's. Two others are being tried beside it:
// `steps` starts from where the reader is and goes one step at a time, and `guided` does the same after a few questions.
export type Method = 'current' | 'steps' | 'guided'
export const methodNamed = (name?: string): Method => name === 'steps' || name === 'guided' ? name : 'current'

const choices = (id: QuestionId) => {
  const { text, options } = questions.find(question => question.id === id)!
  return z.array(z.enum(options.map(option => option.label) as [string, ...string[]])).optional().describe(text)
}
const ask = {
  prompt: z.string().trim().min(1).max(promptLimit).optional().describe('What the user asked for, in their own words. Leave out when they only asked what to read next.'),
  develop: choices('develop'), lacking: choices('lacking'), energy: choices('energy'), experience: choices('experience'),
  type: z.enum(['Fiction', 'Nonfiction']).optional().describe('Only when they want just one of the two.'),
  already_suggested: z.array(z.string().max(500)).max(60).optional().describe('Titles already suggested in this conversation, so they aren\'t suggested again.'),
  new_direction: z.boolean().optional().describe('True when they picked a new direction after an earlier list, so its best matches can come back. Leave out when they only want more books.'),
}
// How many books already suggested can come back for a new direction, where they may be the best match.
const repeatLimit = 2
export const briefInput = z.object(ask)
export const rankInput = z.object({ ...ask,
  need: z.object({ artist: z.number(), warrior: z.number(), philosopher: z.number().describe('Multiples of 5 that total 100.'), benefits: z.array(z.string()).describe('3 to 6.') })
    .optional().describe('The need you worked out from the prompt, as the rules describe. Leave it out only when the prompt is just a topic or a kind of book, or there is none.'),
  candidates: z.array(z.object({
  title: z.string().describe('Without its subtitle.'), author: z.string().describe('Full name.'), fiction: z.boolean(), genres: z.array(z.string()),
  artist: z.number(), warrior: z.number(), philosopher: z.number().describe('The three weights are multiples of 5 that total 100.'),
  benefits: z.array(z.string()).describe('3 to 6.'), rationale: z.string().describe('Why the weights fall as they do.'), reason: z.string().describe('Why it suits this reader.'),
  reach: z.enum(reaches).optional().describe('How far it is from what they read now.'),
})).min(1).max(30) })
// What the methods being tried also take.
const askSteps = { ...ask,
  distance: z.enum(distances).optional().describe('How far from their usual reading they want to go. Only when they\'ve said so. "Something completely different" is Somewhere new.'),
  draws: z.array(z.string().max(200)).max(6).optional().describe('What they\'ve said pulls them into a book.'),
  puts_off: z.array(z.string().max(200)).max(6).optional().describe('What they\'ve said makes them put a book down.'),
}
export const stepBriefInput = z.object(askSteps)
export const guidedBriefInput = z.object({ ...askSteps, asked: z.boolean().optional().describe('True once they\'ve answered or skipped the questions, or when they don\'t want any.') })
export const stepRankInput = rankInput.extend({ ...askSteps,
  candidates: z.array(rankInput.shape.candidates.element.extend({ keeps: z.string().max(200).optional().describe('What it keeps from books they already love.') })).min(1).max(30) })
type Ask = z.infer<typeof briefInput> & Partial<z.infer<typeof guidedBriefInput>>

// Where the reader stands: the same target and summary as a search on the page.
async function readerFor(source: LibrarySource, { prompt, type, already_suggested: suggested = [], new_direction: turned = false, distance: _, draws: __, puts_off: ___, asked: ____, ...chosen }: Ask, need?: Need) {
  const { entries, highlights } = await source.load()
  const finished = entries.filter(entry => entry.status === 'finished')
  const known = await source.classifications([...new Set(finished.flatMap(entry => linkedWorkId(entry.book) ?? []))])
  const classify = (entry: Entry): Classification | undefined => known[linkedWorkId(entry.book) ?? '']
  const classified = finished.flatMap(entry => { const classification = classify(entry); return classification ? [{ entry, classification }] : [] })
  const answers: Answers = { ...chosen, ...(type && { type: [type] }) }
  const year = Number(localToday().slice(0, 4))
  const { target, share, lifetime } = targetFor(classified, year, answers, need)
  const summary = readerSummary(entries, blankSaved, target, answers, prompt, { need, shift: readingShift(classified, year) })
  return { entries, highlights, classify, answers, target, share, lifetime, suggested, turned, finished: finished.length, classified: classified.length,
    summary: { ...summary, avoid: turned ? summary.avoid : [...summary.avoid, ...suggested] } }
}

// The same, seen one step at a time. `target` moves only part of the way, and the picture says how they like to read.
function stepsFor(reader: Awaited<ReturnType<typeof readerFor>>, args: Ask) {
  // Surprise, and a new direction picked after a list, are asked for, but not how far to go.
  const distance = args.distance ?? 'One step out'
  const { share, target: heading, entries, highlights, classify, summary } = reader
  const least = share && lightest(share, heading)
  return { distance, summary: { ...summary,
    ...(share && least && { standing: toHundred(share, 5), light: inWords[least] }),
    target: share ? nextStep(share, heading, distance) : heading,
    ...readingPicture(entries, classify, least, highlights, localToday()),
    ...(args.draws?.length && { drawnTo: args.draws }), ...(args.puts_off?.length && { putsOff: args.puts_off }) } }
}

// Asked once, before the first list, leaving out what they've already said. The last depends on how much the library shows.
export function questionsFor(args: Ask, finished: number) {
  const said = !!args.prompt || !!(args.develop?.length || args.lacking?.length || args.energy?.length || args.experience?.length)
  return [
    ...said ? [] : [{ ask: 'What do you want from your next book?', options: ['To feel something', 'To be pushed', 'A new way of seeing', 'Just a good read'], give: 'experience as Emotion, Action or Perspective. For Just a good read, leave it out' }],
    ...args.distance ? [] : [{ ask: 'How far from your usual?', options: [...distances], give: 'distance' }],
    ...finished < recentMinimum
      ? args.draws?.length ? [] : [{ ask: 'What pulls you into a book?', options: ['The voice', 'The story', 'The ideas', 'Something I can use'], give: 'draws, in their words' }]
      : args.puts_off?.length ? [] : [{ ask: 'What makes you put one down?', options: ['Too slow', 'Too dense', 'Too preachy', 'Too long'], give: 'puts_off, in their words' }],
  ]
}

export async function recommendationBrief(source: LibrarySource, args: Ask, method: Method = 'current') {
  const reader = await readerFor(source, args)
  const questions = method === 'guided' && !args.asked && !args.already_suggested?.length ? questionsFor(args, reader.finished) : []
  if (questions.length) return [
    `Before choosing, ask the user ${questions.length === 1 ? 'this' : `these ${questions.length} questions`}, together in one message and in these words. If you have a tool for asking questions with options, use it. Otherwise write each question with its options on one line. They can pick any number, answer in their own words, or skip any. Say nothing about how the answers are used, and don't suggest books yet.`,
    questions.map(({ ask, options, give }, index) => `${index + 1}. ${ask}\n   ${options.join(' · ')}\n   Pass the answer in ${give}.`).join('\n'),
    'Then call get_recommendation_brief again with asked true, what they said, and everything you gave here. If they skip them all, call it with asked true alone. Never ask twice.',
  ].join('\n\n')
  const steps = method === 'current' ? undefined : stepsFor(reader, args)
  return [
    `Follow these rules to choose ${candidateCount} candidates. Then call rank_recommendations with them, and with the same prompt, answers, type, already_suggested${steps ? ', distance, draws, puts_off' : ''} and new_direction you gave here${args.prompt ? ', and the need you worked out' : ''}. Give the candidates best first: your order is kept, and the first ${setSize} that can be recommended are the ones to show. Don't show the candidates to the user before that.`,
    ...reader.classified < reader.finished ? [`The target is based on ${reader.classified} of ${reader.finished} Read books. The user can classify the rest on Holster's Recommendations page.`] : [],
    ...reader.turned && reader.suggested.length ? [`They've already been shown: ${reader.suggested.join('; ')}. Include one of these only if it's among the very best matches for this direction, ${repeatLimit} at most. The rest must be new.`] : [],
    '# Rules', steps ? stepInstructions(steps.distance, args.prompt) : suggestInstructions(args.prompt), '# The reader', JSON.stringify(steps?.summary ?? reader.summary),
  ].join('\n\n')
}

// What led to the list, for the AI to explain. It may know nothing else about the reader.
function basis({ entries, share, lifetime, target, classified, summary, answers }: Awaited<ReturnType<typeof readerFor>>) {
  const most = (weights: typeof target) => archetypes.reduce((best, name) => weights[name] > weights[best] ? name : best)
  const least = (weights: typeof target) => archetypes.reduce((best, name) => weights[name] < weights[best] ? name : best)
  const leans = Math.max(...Object.values(target)) - Math.min(...Object.values(target)) >= 10
  const reading = entries.filter(entry => entry.status === 'reading').map(entry => entry.book.title)
  return [
    summary.prompt && `They asked for: ${summary.prompt}`,
    summary.benefits.length > 0 && `They want: ${summary.benefits.join(', ')}`,
    // Too few classified books would make this a guess.
    share && classified >= recentMinimum && `${lifetime ? 'Their reading so far' : `Their reading over the last ${recentYears} years`} has mostly fed ${inWords[most(share)]}, and been light on ${inWords[least(share)]}`,
    summary.shift && `Lately they've read more for ${summary.shift.more}, and less for ${summary.shift.less}, than before`,
    leans && `The aim was books that build ${inWords[most(target)]}`,
    wantsNovelty(answers) && 'They asked to be surprised, with authors and genres new to them',
    summary.authors.length > 0 && `Favourite authors: ${summary.authors.slice(0, 5).join(', ')}`,
    reading.length > 0 && `Reading now: ${reading.slice(0, 5).join(', ')}`,
  ].filter(Boolean).map(fact => '- ' + fact).join('\n')
}

const presentation = `Now write your reply to the user. They can't see this result, so all four parts, the books included, must be in the text of that one message. Don't call another tool first, unless it says below that there are too few books, and don't ask anything through a question or options tool: it would show in place of the books. Every new list needs the same full reply, also after they pick a direction.

Answer in four parts, whatever else you know about the user:
- Why this list: two or three sentences on what led to it and what it leans towards. If they asked for something, open with the need you heard in it. If not, open with what their reading has been light on, or how it has shifted. Use the facts under "What led to it", and what you know of them if it's relevant.
- The books, in this order, with the first marked as your first pick. For each, its cover if you can show images, its title, author and genre, and one or two sentences on why it suits them and what it develops.
- Why the first one: a short case for starting there, and which other book on the list to choose instead if they'd like a different kind of read. If they're partway through something similar, say so.
- Which direction appeals to you? End the message with three or four options, written as a list they can reply to, each a feeling and what it would bring, such as "I want to feel something: fiction, humanity, emotional depth", "I want to be challenged: ideas that make me question myself", "I want to be emboldened: courage, confidence, decisive action" or "Surprise me: something outside my usual reading". Choose ones that would change this list. If picking one sends a message for them, it holds only the direction's own words, never the books already suggested.
Say what their reading has been light on, never that they lack something: reading can't show that. Don't mention the order, weights or target, and only say what the facts here or the user support. When they pick a direction, call get_recommendation_brief again with it, new_direction true, and every title so far in already_suggested, which you pass yourself. When they only want more, leave new_direction out.`

const stepPresentation = presentation
  .replace('and one or two sentences on why it suits them and what it develops.', 'and one or two sentences on why it suits them: what it keeps from books they love, then what it adds.')
  .replace("If they're partway", "Then say which book on the list would be the natural step after it. If they're partway")
  .replace('every title so far in already_suggested, which', 'every title so far in already_suggested, and what they told you before, which')

export async function rankRecommendations(source: LibrarySource, { candidates: proposed, need: given, ...args }: z.infer<typeof rankInput> | z.infer<typeof stepRankInput>, method: Method = 'current') {
  const need = checkNeed(given)
  const reader = await readerFor(source, args, need)
  const asked = wantedOf(reader.answers, need)
  const { entries, answers, suggested, turned } = reader
  const left: string[] = []
  const wanted = wantedType(answers)
  const seen = ({ book }: Pick<Candidate, 'book'>) => suggested.some(title => duplicate({ ...blankBook, title, authors: book.authors }, book))
  const outside = (candidate: Pick<Candidate, 'book' | 'workId'>) => excluded(candidate as Candidate, blankSaved, entries) ? 'already read or being read'
    : !turned && seen(candidate) ? 'already suggested' : undefined

  // Open Library lists translators as authors, and its years can be wrong, so only the author proposed is named.
  const authorOf = new Map<string, string>(), keepsOf = new Map<string, string>()
  const usable = proposed.flatMap(item => {
    const classified = checkClassified(item), parsed = suggestedShape.safeParse(item)
    const why = !classified || !parsed.success ? 'its weights don’t total 100, it has fewer than 3 benefits, or something is missing'
      : wanted && parsed.data.fiction !== (wanted === 'fiction') ? 'not ' + wanted
      : outside({ workId: '', book: { ...blankBook, title: item.title, authors: [item.author] } })
    if (why) left.push(`${item.title} (${why})`)
    return why || !classified || !parsed.success ? [] : [{ ...parsed.data, ...classified, keeps: 'keeps' in item ? item.keeps : undefined }]
  })
  const found = await findBooks(usable.map(({ title, author }) => ({ ...blankBook, title, authors: [author] })), enoughCandidates)
  // Open Library keeps many translated books under the author's name in their own alphabet, which the usual search misses. The
  // ones that would be shown get a search that knows authors' other names.
  if (method !== 'current') for (let index = 0, before = 0; index < usable.length && before < setSize; index++) {
    if (!found[index]) {
      const { title, author } = usable[index]
      const match = await findPastedMatch({ ...blankBook, title, authors: [author] }).then(({ match }) => match?.book, () => undefined)
      if (match && linkedWorkId(match) && titleSimilarity(title, match.title) >= 0.85) found[index] = match
    }
    if (found[index]) before++
  }
  const candidates = new Map<string, Candidate>()
  usable.forEach(({ title, author, genres, reason, keeps, weights, benefits, rationale }, index) => {
    const book = found[index], workId = book?.external_id
    const why = !book || !workId ? 'not found on Open Library' : outside({ workId, book })
    if (why) left.push(`${title} (${why})`)
    else if (!candidates.has(workId!)) {
      authorOf.set(workId!, author)
      if (keeps) keepsOf.set(workId!, keeps)
      candidates.set(workId!, { workId: workId!, book: tidyNames(book!, { title, author }), genres, reason, benefits, classification: { weights, benefits, rationale, model: 'mcp' } })
    }
  })
  // A work that's already classified keeps its classification, as on the page. New ones aren't saved, since any AI can call this.
  const saved = await source.classifications([...candidates.keys()])
  let inOrder = [...candidates.values()].map(item => ({ ...item, classification: saved[item.workId] ?? item.classification }))

  // Where the reader stands sets what's a leap for them, and what's no step at all. Without classified books there's nothing to
  // measure from.
  const { share } = reader
  if (method !== 'current' && share) {
    const { distance = 'One step out' } = args as Ask
    const light = lightest(share, reader.target)
    // Someone who asked for something particular gets a little further, but still not first. When it's only a kind of book, any will do.
    const limits = { leap: distance === 'One step out' && args.prompt ? askedLeaps : leapLimit[distance], still: args.prompt && !need ? setSize : stillLimit[distance] }
    inOrder = holdBack(inOrder, ({ classification: { weights } }) => pointsApart(weights, share) >= leapPoints ? 'leap'
      : weights[light] < share[light] + stepPoints ? 'still' : undefined, limits, setSize)
  }

  // Only the books shown first can hold repeats. The ones kept for later are all new.
  const picked: Candidate[] = []
  let repeats = 0
  for (const candidate of inOrder) {
    if (!seen(candidate)) picked.push(candidate)
    else if (picked.length < setSize && repeats < repeatLimit) { picked.push(candidate); repeats++ }
    else left.push(`${candidate.book.title} (already suggested)`)
  }

  const line = (candidate: Candidate, index: number) => {
    const { workId, book, genres, reason } = candidate
    const owned = entries.find(entry => duplicate(entry.book, book))
    return [`${index + 1}. ${book.title} — ${authorOf.get(workId)}${owned ? ` · on their ${statuses[owned.status]} list, id ${owned.id}` : ''}${seen(candidate) ? ' · suggested earlier, so say it came back because it fits this direction' : ''}`,
      ...genres.length ? [`   Genre: ${genres.slice(0, 2).join(', ')}`] : [], `   Why: ${reason}`, ...keepsOf.has(workId) ? [`   Keeps: ${keepsOf.get(workId)}`] : [], `   Develops: ${developsOf(candidate, asked).join(', ')}`,
      ...book.cover_url ? [`   Cover: ${book.cover_url}`] : []].join('\n')
  }
  const short = picked.length < setSize && `Too few books: only ${picked.length} of the ${setSize} needed. For more, call get_recommendation_brief again with every title so far in already_suggested, and without new_direction.`
  const unheard = !!given && !need && given.benefits.length > 0
  return [
    ...picked.length ? [method === 'current' ? presentation : stepPresentation, '# What led to it', basis(reader), '# The books', picked.slice(0, setSize).map(line).join('\n')] : ['None of the candidates can be recommended.'],
    ...picked.length > setSize ? ['# If they ask for more, use these next', picked.slice(setSize).map((item, index) => line(item, index + setSize)).join('\n')] : [],
    ...short ? [short] : [],
    ...unheard ? ['The need was ignored, because its weights don’t total 100. Call again with ones that do.'] : [],
    ...left.length ? ['Left out: ' + left.join('; ') + '.'] : [],
  ].join('\n\n')
}
