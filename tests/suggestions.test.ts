import { describe, expect, it } from 'vitest'
import { archetypes } from '../src/insights/classification.ts'
import { blankBook, blankReading, type Entry, type Status } from '../src/library.ts'
import { answersTarget, averageWeights, nutritionRows, readingTarget, toHundred } from '../src/suggestions/nutrition.ts'
import { applyAction, describeResults, needsMore, newPool, rank, refill, settle, undoDecline } from '../src/suggestions/pool.ts'
import { questions } from '../src/suggestions/questions.ts'
import { readerSummary } from '../src/suggestions/reader.ts'
import { tidyNames } from '../src/suggestions/services.ts'
import { blankSaved, type Candidate, type Classification, type Saved, type Weights } from '../src/suggestions/types.ts'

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
const shown = (saved: Saved) => saved.pools.reading!.shown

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

  it('blends 40% reading with 60% answers, and ignores answers that say nothing about the mix', () => {
    const reading = mix(20, 50, 30)
    expect(answersTarget(reading, { develop: 'Courage and confidence' })).toEqual(toHundred(mix(14, 68, 18), 5))
    expect(answersTarget(reading, { lacking: 'Nothing in particular', experience: 'Surprise me' })).toEqual(reading)
  })

  it('gives every answer weights that total 100, or none', () => {
    for (const option of questions.flatMap(question => question.options)) if (option.weights) expect(total(option.weights)).toBe(100)
  })
})

describe('pools', () => {
  it('shows five, and replaces only the book acted on', () => {
    const before = start(range(1, 15))
    expect(shown(before)).toHaveLength(5)
    for (const action of ['read', 'want', 'no', 'another'] as const) {
      const after = settle(applyAction(before, 'reading', shown(before)[2]!, action), taste())
      expect(shown(after).filter((_, index) => index !== 2)).toEqual(shown(before).filter((_, index) => index !== 2))
      expect(shown(after)[2]).not.toBe(shown(before)[2])
      expect(needsMore(after.pools.reading)).toBe(false)
    }
  })

  it('records nothing about taste for Suggest another', () => {
    const before = start(range(1, 15))
    expect(applyAction(before, 'reading', shown(before)[0]!, 'another').feedback).toEqual([])
    expect(applyAction(before, 'reading', shown(before)[0]!, 'no').feedback).toHaveLength(1)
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

  it('drops a suggestion once the library has it as Read', () => {
    const before = start(range(1, 15))
    const id = shown(before)[0]!
    const number = Number(id.slice(2, -1))
    const after = settle(before, taste([entry(number, {}, { title: 'Candidate ' + number, authors: ['Author ' + number], external_id: id })]))
    expect(shown(after)).not.toContain(id)
    expect(shown(after).slice(1)).toEqual(shown(before).slice(1))
  })

  it('asks for more only when the pool runs out or after three declines in a row', () => {
    let saved = start(range(1, 5))
    expect(needsMore(saved.pools.reading)).toBe(false)
    saved = settle(applyAction(saved, 'reading', 'OL1W', 'another'), taste())
    expect(needsMore(saved.pools.reading)).toBe(true)

    const decline = (from: Saved) => settle(applyAction(from, 'reading', shown(from).find(id => id)!, 'no'), taste())
    const two = decline(decline(start(range(1, 15))))
    expect(needsMore(two.pools.reading)).toBe(false)
    const interrupted = settle(applyAction(two, 'reading', shown(two)[0]!, 'another'), taste())
    expect(needsMore(decline(interrupted).pools.reading)).toBe(false)
    expect(needsMore(decline(two).pools.reading)).toBe(true)
  })

  it('keeps what is showing when new candidates arrive', () => {
    const before = settle(applyAction(start(range(1, 5)), 'reading', 'OL3W', 'another'), taste())
    const after = settle({ ...before, pools: { reading: refill(before.pools.reading!, mix(30, 40, 30), range(20, 5)) } }, taste())
    expect(shown(after).filter((_, index) => index !== 2)).toEqual(shown(before).filter((_, index) => index !== 2))
    expect(shown(after)).not.toContain(null)
  })

  it('undoes Not interested, and leaves later actions alone', () => {
    const before = start(range(1, 15))
    const workId = shown(before)[1]!
    const declined = { set: 'reading' as const, poolId: before.pools.reading!.id, index: 1, candidate: before.pools.reading!.candidates.find(item => item.workId === workId)! }
    let saved = settle(applyAction(before, 'reading', workId, 'no'), taste())
    const other = shown(saved)[4]!
    saved = settle(applyAction(saved, 'reading', other, 'want'), taste())
    saved = settle(undoDecline(saved, declined), taste())
    expect(shown(saved)[1]).toBe(workId)
    expect(shown(saved)).not.toContain(other)
    expect(saved.feedback.map(item => item.action)).toEqual(['want'])
  })

  it('never shows a book in both sets', () => {
    const pool = range(1, 15)
    const saved = settle({ ...blankSaved, pools: { reading: newPool(mix(30, 40, 30), pool), answers: newPool(mix(30, 40, 30), pool) } }, taste())
    expect(new Set([...saved.pools.reading!.shown, ...saved.pools.answers!.shown]).size).toBe(10)
  })

  it('ranks closeness to the target first, then taste', () => {
    const far = candidate(1, mix(90, 5, 5), { book: { ...blankBook, title: 'Far', authors: ['Loved Author'] } })
    const near = candidate(2, mix(10, 80, 10))
    const liked = candidate(3, mix(10, 80, 10), { genres: ['History'] })
    const loved = entry(9, { rating: 5 }, { authors: ['Loved Author'], genres: ['History'] })
    expect(rank([far, near, liked], mix(10, 80, 10), [], taste([loved])).map(item => item.workId)).toEqual(['OL3W', 'OL2W', 'OL1W'])
    // Surprise me puts the unfamiliar genre first.
    expect(rank([liked, near], mix(10, 80, 10), [], taste([loved]), true)[0].workId).toBe('OL2W')
  })

  it('counts results by set, and good ratings apart', () => {
    let saved = start(range(1, 15))
    saved = settle(applyAction(saved, 'reading', shown(saved)[0]!, 'read', 5), taste())
    saved = settle(applyAction(saved, 'reading', shown(saved)[0]!, 'want'), taste())
    expect(describeResults(saved.feedback, 'reading')).toBe('So far: 1 added to To Read, 1 already read (1 rated 4 or 5).')
    expect(describeResults(saved.feedback, 'answers')).toBeUndefined()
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
    expect(summary.read).toHaveLength(60)
    expect(summary.read[0].rating).toBe(5)
    expect(summary.toRead).toHaveLength(30)
    expect(summary.avoid).toContain('Reading now')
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
