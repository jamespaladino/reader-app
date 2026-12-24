import { describe, expect, it } from 'vitest'
import { archetypes } from '../src/insights/classification.ts'
import { blankBook, blankReading, type Entry, type Status } from '../src/library.ts'
import { answersMix, averageWeights, nutritionRows, readingShift, readingTarget, recentShare, targetFor, toHundred, towards } from '../src/suggestions/nutrition.ts'
import { addPlaces, countDecline, declineOf, explainRank, giveReason, keepGoing, needsMore, newPool, recordFeedback, refill, settle, undoDecline, upgrade } from '../src/suggestions/pool.ts'
import { answered, questions, sameAnswers } from '../src/suggestions/questions.ts'
import { readerSummary } from '../src/suggestions/reader.ts'
import { tidyNames } from '../src/suggestions/match.ts'
import { blankSaved, type Action, type Candidate, type Classification, type Saved, type Weights } from '../src/suggestions/types.ts'

const mix = (Artist: number, Warrior: number, Philosopher: number): Weights => ({ Artist, Warrior, Philosopher })
const classified = (weights: Weights, benefits = ['empathy', 'courage', 'wisdom']): Classification => ({ weights, benefits, rationale: 'Because.', model: 'test' })
const total = (weights: Weights) => archetypes.reduce((sum, name) => sum + weights[name], 0)

function entry(id: number, fields: Partial<Entry> = {}, book: Partial<Entry['book']> = {}): Entry {
  const made = '2026-01-01T00:00:00Z'
  return { ...blankReading, id: 'e' + id, book_id: 'e' + id, created_at: made, updated_at: made, status: 'finished', ...fields,
    book: { ...blankBook, id: 'e' + id, created_at: made, updated_at: made, title: 'Read ' + id, authors: ['Reader ' + id],
      external_source: 'open_library', external_id: 'OL' + id + 'W', ...book } }
}
function candidate(id: number, weights = mix(30, 40, 30), fields: Partial<Candidate> = {}): Candidate {
  const workId = 'OL' + id + 'W'
  return { workId, genres: [], reason: 'Because.', classification: classified(weights), ...fields,
    book: { ...blankBook, title: 'Candidate ' + id, authors: ['Author ' + id], external_source: 'open_library', external_id: workId, ...fields.book } }
}
const taste = (entries: Entry[] = []) => ({ entries, classify: () => undefined })
const range = (from: number, count: number) => Array.from({ length: count }, (_, index) => candidate(from + index))
const start = (candidates: Candidate[], entries: Entry[] = []): Saved =>
  settle({ ...blankSaved, pools: { reading: newPool(mix(30, 40, 30), candidates) } }, taste(entries))
const applyAction = (saved: Saved, set: 'reading', workId: string, action: Action, rating?: number) =>
  recordFeedback(action === 'no' ? countDecline(saved, set) : keepGoing(saved, set), set, saved.pools[set]!.candidates.find(item => item.workId === workId)!, action, rating)
const shown = (saved: Saved) => saved.pools.reading!.shown

describe('diagnostics', () => {
  it('says what earned each candidate its score', () => {
    const loved = entry(1, { rating: 5 }, { authors: ['Ann'], genres: ['History'] })
    const near = candidate(1, mix(10, 80, 10), { genres: ['history'], book: { ...blankBook, title: 'One', authors: ['Ann'] } })
    const [ranked] = explainRank([near], mix(20, 65, 15), [], taste([loved]))
    expect(ranked).toMatchObject({ gap: 15, score: 3, reasons: [{ label: 'Liked author: Ann', points: 2 }, { label: 'Liked genre: history', points: 1 }] })
    const turnedDown = recordFeedback(blankSaved, 'reading', candidate(2), 'no').feedback
    expect(explainRank([candidate(3)], mix(30, 40, 30), turnedDown, taste())[0]).toMatchObject({ gap: 0, score: -1.5 })
  })

  it('says when the reading target comes from lifetime reading', () => {
    const read = (count: number, year: number, weights: Weights) => Array.from({ length: count }, (_, index) =>
      ({ entry: entry(year + index, { finished_year: year }), classification: classified(weights) }))
    const old = read(16, 2010, mix(100, 0, 0))
    expect(recentShare([...read(4, 2026, mix(0, 100, 0)), ...old], 2026)).toEqual({ lifetime: true, share: mix(80, 20, 0) })
    expect(recentShare([...read(5, 2026, mix(0, 100, 0)), ...old], 2026)).toEqual({ lifetime: false, share: mix(0, 100, 0) })
    expect(recentShare([], 2026).share).toBeUndefined()
  })
})

describe('nutrition', () => {
  it('always totals 100, in whole steps', () => {
    for (const amounts of [mix(1, 1, 1), mix(2, 1, 0), mix(16.67, 56.67, 26.67), mix(0, 0, 0)]) {
      expect(total(toHundred(amounts))).toBe(100)
      const fives = toHundred(amounts, 5)
      expect(total(fives)).toBe(100)
      expect(archetypes.every(name => fives[name] % 5 === 0)).toBe(true)
    }
  })

  it('counts every book equally', () => {
    expect(averageWeights([mix(100, 0, 0), mix(0, 100, 0)])).toEqual(mix(50, 50, 0))
  })

  it('counts a book without a year only towards Lifetime, and lists years newest first', () => {
    const books = [
      { entry: entry(1, { finished_year: 2024 }), classification: classified(mix(100, 0, 0)) },
      { entry: entry(2, { finished_year: 2026, finished_at: '2026-03-01' }), classification: classified(mix(0, 100, 0)) },
      { entry: entry(3), classification: classified(mix(0, 0, 100)) },
    ]
    expect(nutritionRows(books).map(row => [row.label, row.books.length])).toEqual([['Lifetime', 3], ['2026', 1], ['2024', 1]])
  })

  it('aims away from recent reading, and uses Lifetime when little is recent', () => {
    const books = (year: number, count: number, weights: Weights) => Array.from({ length: count }, (_, index) =>
      ({ entry: entry(index, { finished_year: year }), classification: classified(weights) }))
    const target = readingTarget([...books(2025, 5, mix(50, 10, 40)), ...books(2010, 20, mix(0, 100, 0))], 2026)
    expect(total(target)).toBe(100)
    expect(target.Warrior).toBeGreaterThan(target.Philosopher)
    expect(target.Philosopher).toBeGreaterThan(target.Artist)
    // Four recent books are too few, so the twenty Warrior books count too.
    expect(readingTarget([...books(2025, 4, mix(50, 10, 40)), ...books(2010, 20, mix(0, 100, 0))], 2026).Warrior).toBeLessThan(20)
  })

  const books = (year: number, count: number, weights: Weights) => Array.from({ length: count }, (_, index) =>
    ({ entry: entry(year + index, { finished_year: year }), classification: classified(weights) }))

  it('counts this year’s books three times and last year’s twice', () => {
    const { share } = recentShare([...books(2026, 2, mix(100, 0, 0)), ...books(2025, 2, mix(0, 100, 0)), ...books(2024, 2, mix(0, 0, 100))], 2026)
    expect(toHundred(share!)).toEqual(mix(50, 33, 17))
  })

  it('notices when reading has shifted, but not from a few books or a small change', () => {
    const before = books(2022, 3, mix(20, 60, 20))
    expect(readingShift([...books(2026, 3, mix(60, 20, 20)), ...before], 2026)).toEqual({ more: 'Artist', less: 'Warrior' })
    expect(readingShift([...books(2026, 2, mix(60, 20, 20)), ...before], 2026)).toBeUndefined()
    expect(readingShift([...books(2026, 3, mix(25, 55, 20)), ...before], 2026)).toBeUndefined()
  })

  it('moves the target towards what a prompt needs, as far as answers would', () => {
    const history = books(2026, 5, mix(60, 5, 35))
    const need = { weights: mix(60, 5, 35), benefits: ['intimacy'] }
    const plain = targetFor(history, 2026), asked = targetFor(history, 2026, {}, need)
    expect(plain).toMatchObject({ wanted: undefined, target: plain.reading })
    expect(plain.target.Warrior).toBeGreaterThan(plain.target.Artist)
    expect(asked.target).toEqual(towards(plain.reading, need.weights))
    expect(asked.target.Artist).toBeGreaterThan(asked.target.Warrior)
  })

  it('blends 40% reading with 60% answers, and ignores answers that say nothing about the mix', () => {
    const reading = mix(20, 50, 30)
    expect(towards(reading, answersMix({ develop: ['Courage'] }))).toEqual(toHundred(mix(14, 68, 18), 5))
    expect(towards(reading, answersMix({ type: ['Fiction'] }))).toEqual(reading)
    // Two answers to one question count as much together as one answer to another.
    expect(answersMix({ develop: ['Courage', 'Discipline'], experience: ['Emotion'] })).toEqual(mix(43.75, 43.75, 12.5))
    expect(towards(reading, answersMix({ experience: ['Surprise'] }))).toEqual(reading)
  })

  it('gives every answer weights that total 100, or none', () => {
    for (const option of questions.flatMap(question => question.options)) if (option.weights) expect(total(option.weights)).toBe(100)
  })
})

describe('pools', () => {
  it('shows five, and leaves added and turned-down books where they are', () => {
    const before = start(range(1, 15))
    expect(shown(before)).toHaveLength(5)
    for (const action of ['want', 'reading', 'read', 'no'] as const) {
      const after = settle(applyAction(before, 'reading', shown(before)[2]!, action), taste())
      expect(shown(after)).toEqual(shown(before))
      expect(needsMore(after.pools.reading)).toBe(false)
    }
  })

  it('never shows a book that was read, is being read or was turned down, but may show one from To Read', () => {
    const pool = range(1, 6)
    const owned = (status: Status) => [entry(1, { status }, { title: 'Candidate 1', authors: ['Author 1'], external_id: 'OL1W' })]
    expect(shown(start(pool, owned('finished')))).not.toContain('OL1W')
    expect(shown(start(pool, owned('reading')))).not.toContain('OL1W')
    expect(shown(start(pool, owned('want')))).toContain('OL1W')
    const declined = applyAction(start(pool), 'reading', 'OL1W', 'no')
    const again = settle({ ...declined, pools: { reading: newPool(mix(30, 40, 30), pool) } }, taste())
    expect(shown(again)).not.toContain('OL1W')
  })

  it('keeps a suggestion in its place once the library has it, but never suggests it anew', () => {
    const before = start(range(1, 15))
    const id = shown(before)[0]!
    const number = Number(id.slice(2, -1))
    const after = settle(before, taste([entry(number, {}, { title: 'Candidate ' + number, authors: ['Author ' + number], external_id: id })]))
    expect(shown(after)).toEqual(shown(before))
  })

  it('drops the unused candidates after three declines in a row, but only when more are asked for', () => {
    const decline = (from: Saved, index: number) => settle(applyAction(from, 'reading', shown(from)[index]!, 'no'), taste())
    const more = (from: Saved) => settle(addPlaces(from, 'reading'), taste())
    const two = decline(decline(start(range(1, 15)), 0), 1)
    expect(needsMore(more(two).pools.reading)).toBe(false)
    const three = decline(two, 2)
    expect(needsMore(three.pools.reading)).toBe(false)
    expect(shown(more(three)).slice(5)).toEqual([null, null, null, null, null])
    const interrupted = decline(settle(applyAction(two, 'reading', shown(two)[3]!, 'want'), taste()), 2)
    expect(needsMore(more(interrupted).pools.reading)).toBe(false)
  })

  it('keeps what is showing when new candidates arrive', () => {
    const before = settle(addPlaces(start(range(1, 5)), 'reading'), taste())
    const after = settle({ ...before, pools: { reading: refill(before.pools.reading!, mix(30, 40, 30), range(20, 5)) } }, taste())
    expect(shown(after).slice(0, 5)).toEqual(shown(before).slice(0, 5))
    expect(shown(after)).not.toContain(null)
  })

  it('adds five places at the end, filled from the pool first', () => {
    const before = start(range(1, 12))
    const after = settle(addPlaces(before, 'reading'), taste())
    expect(shown(after)).toHaveLength(10)
    expect(shown(after).slice(0, 5)).toEqual(shown(before))
    expect(needsMore(after.pools.reading)).toBe(false)
    const third = settle(addPlaces(after, 'reading'), taste())
    expect(shown(third).filter(id => id === null)).toHaveLength(3)
    expect(needsMore(third.pools.reading)).toBe(true)
    expect(new Set(shown(third).filter(Boolean)).size).toBe(12)
  })

  const ownRank = ({ pools, feedback }: Saved) => explainRank(pools.reading!.candidates, pools.reading!.target, feedback, taste()).find(item => item.candidate.workId === 'OL1W')!

  it('turns a book down without lowering its own score', () => {
    const saved = applyAction(start(range(1, 15)), 'reading', 'OL1W', 'no')
    const own = ownRank(saved)
    expect(own.score).toBe(0)
  })

  it('doesn’t let a book added from here raise its own score', () => {
    const saved = applyAction(start(range(1, 15)), 'reading', 'OL1W', 'want')
    const own = ownRank(saved)
    expect(own.reasons.map(item => item.label).join()).not.toContain('Author 1')
    expect(own.score).toBe(0)
  })

  it('only holds the reason given against other books', () => {
    const before = start(range(1, 15))
    const book = { ...candidate(1), genres: ['History'] }
    const other = { ...candidate(2), genres: ['History'], book: { ...candidate(2).book, authors: ['Author 1'] } }
    const declined = recordFeedback(countDecline(before, 'reading'), 'reading', book, 'no')
    const score = (saved: Saved) => explainRank([other], mix(30, 40, 30), saved.feedback, taste())[0].score
    expect(score(declined)).toBe(-4.5)
    expect(score(giveReason(declined, book, 'author'))).toBe(-2)
    expect(score(giveReason(declined, book, 'subject'))).toBe(-1)
    for (const why of ['later', 'known'] as const) {
      const saved = giveReason(declined, book, why)
      expect(score(saved)).toBe(0)
      expect(saved.pools.reading!.declines).toBe(0)
      expect(shown(settle({ ...saved, pools: { reading: newPool(mix(30, 40, 30), range(1, 15)) } }, taste()))).not.toContain('OL1W')
    }
    expect(giveReason(declined, book, 'author').pools.reading!.declines).toBe(1)
    // A reason can be changed.
    const changed = giveReason(giveReason(declined, book, 'later'), book, 'subject')
    expect(changed.pools.reading!.declines).toBe(1)
    expect(declineOf(book, changed)!.why).toBe('subject')
  })

  it('lets a book that was not right now come back after 30 days', () => {
    const saved = recordFeedback(blankSaved, 'reading', candidate(1), 'no')
    const again = (why: 'later' | 'known', days: number) => shown(settle({ ...blankSaved,
      feedback: [{ ...saved.feedback[0], why, at: new Date(Date.now() - days * 86_400_000).toISOString() }],
      pools: { reading: newPool(mix(30, 40, 30), range(1, 6)) } }, taste()))
    expect(again('later', 29)).not.toContain('OL1W')
    expect(again('later', 31)).toContain('OL1W')
    expect(again('known', 31)).not.toContain('OL1W')
  })

  it('undoes Not for me, and leaves later actions alone', () => {
    const before = start(range(1, 15))
    const [first, second] = before.pools.reading!.candidates.filter(({ workId }) => shown(before).includes(workId))
    let saved = settle(applyAction(before, 'reading', first.workId, 'no'), taste())
    saved = settle(applyAction(saved, 'reading', second.workId, 'want'), taste())
    saved = settle(undoDecline(saved, first), taste())
    expect(shown(saved)).toEqual(shown(before))
    expect(saved.feedback.map(item => item.action)).toEqual(['want'])
    expect(undoDecline(saved, second)).toBe(saved)
  })

  it('never shows a book in both sets', () => {
    const pool = range(1, 15)
    const saved = settle({ ...blankSaved, pools: { reading: newPool(mix(30, 40, 30), pool), answers: newPool(mix(30, 40, 30), pool) } }, taste())
    expect(new Set([...saved.pools.reading!.shown, ...saved.pools.answers!.shown]).size).toBe(10)
  })

  it('lets the prompt and the questions find the same books', () => {
    const pool = range(1, 5)
    const saved = settle({ ...blankSaved, pools: { answers: newPool(mix(30, 40, 30), pool), prompt: newPool(mix(30, 40, 30), pool, undefined, 'Funny') } }, taste())
    expect(saved.pools.prompt!.shown).toEqual(saved.pools.answers!.shown)
    const avoid = (prompt?: string) => readerSummary([], saved, mix(30, 40, 30), undefined, prompt).avoid
    expect(avoid('Funny')).toHaveLength(5)
    expect(readerSummary([], { ...saved, pools: { answers: saved.pools.answers } }, mix(30, 40, 30), undefined, 'Funny')).toMatchObject({ prompt: 'Funny', avoid: [] })
  })

  it('counts a decline and an added book for the way they came from, when both show the book', () => {
    const both = settle({ ...blankSaved, pools: { answers: newPool(mix(30, 40, 30), range(1, 5)), prompt: newPool(mix(30, 40, 30), range(1, 5), undefined, 'Funny') } }, taste())
    const no = recordFeedback(countDecline(both, 'answers'), 'answers', candidate(1), 'no')
    expect(undoDecline(no, candidate(1)).pools).toMatchObject({ answers: { declines: 0 }, prompt: { declines: 0 } })
    const moved = recordFeedback(recordFeedback(both, 'answers', candidate(1), 'want'), 'prompt', candidate(1), 'reading')
    expect(moved.feedback).toMatchObject([{ set: 'answers', action: 'reading' }])
  })

  it('treats both types as neither', () => {
    const type = ['Fiction', 'Nonfiction']
    expect(answered({ type })).toBe(false)
    expect(sameAnswers({ develop: ['Courage'], type }, { develop: ['Courage'] })).toBe(true)
    expect(sameAnswers({ type: ['Fiction'] }, { type })).toBe(false)
  })

  it('clears answers saved as single labels, and keeps feedback', () => {
    const old = recordFeedback({ ...blankSaved, showing: 'answers', answers: { develop: 'Courage and confidence' as unknown as string[] },
      pools: { reading: newPool(mix(30, 40, 30), range(1, 5)), answers: newPool(mix(30, 40, 30), range(6, 5), { develop: 'Courage and confidence' as unknown as string[] }) } }, 'reading', candidate(1), 'no')
    expect(upgrade(old)).toMatchObject({ answers: {}, showing: undefined, feedback: old.feedback })
    expect(Object.keys(upgrade(old).pools)).toEqual(['reading'])
    const now = { ...blankSaved, answers: { develop: ['Courage'] } }
    expect(upgrade(now)).toBe(now)
  })

  it('scores books for developing what was asked for', () => {
    const painting = candidate(1, mix(70, 5, 25), { classification: classified(mix(70, 5, 25), ['beauty', 'attention', 'imagination']) })
    // Its saved classification words it differently, so what the AI said this time counts too.
    const close = candidate(2, mix(70, 5, 25), { benefits: ['Intimacy', 'presence', 'candour'] })
    const [second, first] = explainRank([painting, close], mix(65, 10, 25), [], taste(), false, ['intimacy', 'presence'])
    expect(first).toMatchObject({ candidate: { workId: 'OL2W' }, score: 4, reasons: [{ label: 'Asked for: Intimacy, presence', points: 4 }] })
    expect(second.score).toBe(0)
  })

  it('keeps the AI’s order, whatever the target and taste', () => {
    const far = candidate(1, mix(90, 5, 5), { book: { ...blankBook, title: 'Far', authors: ['Loved Author'] } })
    const near = candidate(2, mix(10, 80, 10))
    const liked = candidate(3, mix(10, 80, 10), { genres: ['History'] })
    const loved = entry(9, { rating: 5 }, { authors: ['Loved Author'], genres: ['History'] })
    const inOrder = ['OL1W', 'OL2W', 'OL3W']
    expect(explainRank([far, near, liked], mix(10, 80, 10), [], taste([loved])).map(item => item.candidate.workId)).toEqual(inOrder)
    const saved = { ...blankSaved, pools: { reading: newPool(mix(10, 80, 10), [far, near, liked]) } }
    expect(settle(saved, taste([loved])).pools.reading!.shown.slice(0, 3)).toEqual(inOrder)
  })
})

describe('the reader summary', () => {
  it('sends a limited summary rather than the whole library', () => {
    const entries = [
      ...Array.from({ length: 200 }, (_, index) => entry(index, { rating: index % 5 + 1, finished_year: 2000 + index % 20 })),
      ...Array.from({ length: 50 }, (_, index) => entry(300 + index, { status: 'want' })),
      entry(999, { status: 'reading' }, { title: 'Reading now' }),
    ]
    const summary = readerSummary(entries, blankSaved, mix(30, 40, 30))
    expect(summary.type).toBeUndefined()
    expect(readerSummary(entries, blankSaved, mix(30, 40, 30), { type: ['Nonfiction'] }).type).toBe('nonfiction')
    expect(readerSummary(entries, blankSaved, mix(30, 40, 30), { type: ['Nonfiction', 'Fiction'] }).type).toBeUndefined()
    expect(summary.read).toHaveLength(60)
    expect(summary.read[0].rating).toBe(5)
    expect(summary.toRead).toHaveLength(30)
    expect(summary.avoid).toContain('Reading now')
    const why = (id: number, why?: 'author' | 'later' | 'known') => ({ ...recordFeedback(blankSaved, 'reading', candidate(id), 'no').feedback[0], why })
    const told = readerSummary(entries, { ...blankSaved, feedback: [why(1), why(2, 'author'), why(3, 'later'), why(4, 'known')] }, mix(30, 40, 30))
    expect(told.declined).toEqual([{ title: 'Candidate 2', dislikes: 'author' }, { title: 'Candidate 1' }])
    expect(told.avoid).toEqual(expect.arrayContaining(['Candidate 1', 'Candidate 2', 'Candidate 3', 'Candidate 4']))
    expect(JSON.stringify(summary)).not.toContain('e1"')
  })
})

describe('names from Open Library', () => {
  it('takes the suggestion’s capitals and accents, but never different words', () => {
    const suggested = { title: 'Wind, Sand and Stars', author: 'Antoine de Saint-Exupéry' }
    expect(tidyNames({ ...blankBook, title: 'wind, sand and stars', authors: ['antoine de saint exupery', 'Lewis Galantière'] }, suggested))
      .toMatchObject({ title: 'Wind, Sand and Stars', authors: ['Antoine de Saint-Exupéry', 'Lewis Galantière'] })
    expect(tidyNames({ ...blankBook, title: 'Terre des hommes', authors: [] }, suggested).title).toBe('Terre des hommes')
  })
})
