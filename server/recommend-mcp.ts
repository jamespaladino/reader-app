// Recommendations over MCP. The reader's own AI proposes the books and Holster does the rest, with the same code as the
// Recommendations page: the brief says what to look for, and ranking checks the proposals and picks from them. No AI is called here.
// Not for me and the page's other feedback stay in the browser, so neither tool knows about them.
import { z } from 'zod'
import { blankBook, duplicate, localToday, statuses, type Entry } from '../src/library.ts'
import { enoughCandidates, findBooks, linkedWorkId, tidyNames } from '../src/suggestions/match.ts'
import { archetypes } from '../src/insights/classification.ts'
import { readingShift, recentMinimum, recentYears, targetFor } from '../src/suggestions/nutrition.ts'
import { developsOf, excluded, explainRank, setSize, wantedOf } from '../src/suggestions/pool.ts'
import { inWords, suggestInstructions } from '../src/suggestions/prompts.ts'
import { questions, wantedType, wantsNovelty } from '../src/suggestions/questions.ts'
import { readerSummary } from '../src/suggestions/reader.ts'
import { candidateCount, promptLimit, reaches, type Need } from '../src/suggestions/requests.ts'
import { blankSaved, type Answers, type Candidate, type Classification, type QuestionId } from '../src/suggestions/types.ts'
import type { LibrarySource } from './library-source.ts'
import { checkClassified, checkNeed, suggestedShape } from './suggestions.ts'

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
    .optional().describe('The need you worked out from the prompt, as the rules describe. It decides the ranking, so leave it out only when the prompt is just a topic or a kind of book, or there is none.'),
  candidates: z.array(z.object({
  title: z.string().describe('Without its subtitle.'), author: z.string().describe('Full name.'), fiction: z.boolean(), genres: z.array(z.string()),
  artist: z.number(), warrior: z.number(), philosopher: z.number().describe('The three weights are multiples of 5 that total 100.'),
  benefits: z.array(z.string()).describe('3 to 6.'), rationale: z.string().describe('Why the weights fall as they do.'), reason: z.string().describe('Why it suits this reader.'),
  reach: z.enum(reaches).optional().describe('How far it is from what they read now.'),
})).min(1).max(30) })
type Ask = z.infer<typeof briefInput>

// Where the reader stands: the same target and summary as a search on the page.
async function readerFor(source: LibrarySource, { prompt, type, already_suggested: suggested = [], new_direction: turned = false, ...chosen }: Ask, need?: Need) {
  const { entries } = await source.load()
  const finished = entries.filter(entry => entry.status === 'finished')
  const known = await source.classifications([...new Set(finished.flatMap(entry => linkedWorkId(entry.book) ?? []))])
  const classify = (entry: Entry): Classification | undefined => known[linkedWorkId(entry.book) ?? '']
  const classified = finished.flatMap(entry => { const classification = classify(entry); return classification ? [{ entry, classification }] : [] })
  const answers: Answers = { ...chosen, ...(type && { type: [type] }) }
  const year = Number(localToday().slice(0, 4))
  const { target, share, lifetime } = targetFor(classified, year, answers, need)
  const summary = readerSummary(entries, blankSaved, target, answers, prompt, { need, shift: readingShift(classified, year) })
  return { entries, classify, answers, target, share, lifetime, suggested, turned, finished: finished.length, classified: classified.length,
    summary: { ...summary, avoid: turned ? summary.avoid : [...summary.avoid, ...suggested] } }
}

export async function recommendationBrief(source: LibrarySource, args: Ask) {
  const reader = await readerFor(source, args)
  return [
    `Follow these rules to choose ${candidateCount} candidates. Then call rank_recommendations with them, and with the same prompt, answers, type, already_suggested and new_direction you gave here${args.prompt ? ', and the need you worked out' : ''}. Don't show the candidates to the user: ranking decides which ${setSize} they see.`,
    ...reader.classified < reader.finished ? [`The target is based on ${reader.classified} of ${reader.finished} Read books. The user can classify the rest on Holster's Recommendations page.`] : [],
    ...reader.turned && reader.suggested.length ? [`They've already been shown: ${reader.suggested.join('; ')}. Include one of these only if it's among the very best matches for this direction, ${repeatLimit} at most. The rest must be new.`] : [],
    '# Rules', suggestInstructions(args.prompt), '# The reader', JSON.stringify(reader.summary),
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
    leans && `The list leans towards ${inWords[most(target)]}`,
    wantsNovelty(answers) && 'It favours authors and genres new to them',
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
Say what their reading has been light on, never that they lack something: reading can't show that. Don't mention the ranking, weights or target, and only say what the facts here or the user support. When they pick a direction, call get_recommendation_brief again with it, new_direction true, and every title so far in already_suggested, which you pass yourself. When they only want more, leave new_direction out.`

export async function rankRecommendations(source: LibrarySource, { candidates: proposed, need: given, ...args }: z.infer<typeof rankInput>) {
  const need = checkNeed(given)
  const reader = await readerFor(source, args, need)
  const asked = wantedOf(reader.answers, need)
  const { entries, classify, answers, target, suggested, turned } = reader
  const left: string[] = []
  const wanted = wantedType(answers)
  const seen = ({ book }: Pick<Candidate, 'book'>) => suggested.some(title => duplicate({ ...blankBook, title, authors: book.authors }, book))
  const outside = (candidate: Pick<Candidate, 'book' | 'workId'>) => excluded(candidate as Candidate, blankSaved, entries) ? 'already read or being read'
    : !turned && seen(candidate) ? 'already suggested' : undefined

  // Open Library lists translators as authors, and its years can be wrong, so only the author proposed is named.
  const authorOf = new Map<string, string>()
  const usable = proposed.flatMap(item => {
    const classified = checkClassified(item), parsed = suggestedShape.safeParse(item)
    const why = !classified || !parsed.success ? 'its weights don’t total 100, it has fewer than 3 benefits, or something is missing'
      : wanted && parsed.data.fiction !== (wanted === 'fiction') ? 'not ' + wanted
      : outside({ workId: '', book: { ...blankBook, title: item.title, authors: [item.author] } })
    if (why) left.push(`${item.title} (${why})`)
    return why || !classified || !parsed.success ? [] : [{ ...parsed.data, ...classified }]
  })
  const found = await findBooks(usable.map(({ title, author }) => ({ ...blankBook, title, authors: [author] })), enoughCandidates)
  const candidates = new Map<string, Candidate>()
  usable.forEach(({ title, author, genres, reason, weights, benefits, rationale }, index) => {
    const book = found[index], workId = book?.external_id
    const why = !book || !workId ? 'not found on Open Library' : outside({ workId, book })
    if (why) left.push(`${title} (${why})`)
    else if (!candidates.has(workId!)) {
      authorOf.set(workId!, author)
      candidates.set(workId!, { workId: workId!, book: tidyNames(book!, { title, author }), genres, reason, benefits, classification: { weights, benefits, rationale, model: 'mcp' } })
    }
  })
  // A work that's already classified keeps its classification, as on the page. New ones aren't saved, since any AI can call this.
  const saved = await source.classifications([...candidates.keys()])
  const inOrder = explainRank([...candidates.values()].map(item => ({ ...item, classification: saved[item.workId] ?? item.classification })),
    target, [], { entries, classify }, wantsNovelty(answers), asked).map(item => item.candidate)

  // Only the books shown first can hold repeats. The ones kept for later are all new.
  const ranked: Candidate[] = []
  let repeats = 0
  for (const candidate of inOrder) {
    if (!seen(candidate)) ranked.push(candidate)
    else if (ranked.length < setSize && repeats < repeatLimit) { ranked.push(candidate); repeats++ }
    else left.push(`${candidate.book.title} (already suggested)`)
  }

  const line = (candidate: Candidate, index: number) => {
    const { workId, book, genres, reason } = candidate
    const owned = entries.find(entry => duplicate(entry.book, book))
    return [`${index + 1}. ${book.title} — ${authorOf.get(workId)}${owned ? ` · on their ${statuses[owned.status]} list, id ${owned.id}` : ''}${seen(candidate) ? ' · suggested earlier, so say it came back because it fits this direction' : ''}`,
      ...genres.length ? [`   Genre: ${genres.slice(0, 2).join(', ')}`] : [], `   Why: ${reason}`, `   Develops: ${developsOf(candidate, asked).join(', ')}`,
      ...book.cover_url ? [`   Cover: ${book.cover_url}`] : []].join('\n')
  }
  const short = ranked.length < setSize && `Too few books: only ${ranked.length} of the ${setSize} needed. For more, call get_recommendation_brief again with every title so far in already_suggested, and without new_direction.`
  const unheard = !!given && !need && given.benefits.length > 0
  return [
    ...ranked.length ? [presentation, '# What led to it', basis(reader), '# The books', ranked.slice(0, setSize).map(line).join('\n')] : ['None of the candidates can be recommended.'],
    ...ranked.length > setSize ? ['# If they ask for more, use these next', ranked.slice(setSize).map((item, index) => line(item, index + setSize)).join('\n')] : [],
    ...short ? [short] : [],
    ...unheard ? ['The need was ignored, because its weights don’t total 100. Call again with ones that do.'] : [],
    ...left.length ? ['Left out: ' + left.join('; ') + '.'] : [],
  ].join('\n\n')
}
