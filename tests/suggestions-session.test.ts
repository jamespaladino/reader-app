import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blankBook, blankReading, type Entry, type Metadata } from '../src/library.ts'
import { currentPool, newPool } from '../src/suggestions/pool.ts'
import { matchKey } from '../src/suggestions/match.ts'
import { createServices, keepRun, type Services } from '../src/suggestions/services.ts'
import { createSession, workIdOf } from '../src/suggestions/session.ts'
import { blankSaved, type Candidate, type ClassifyOutput, type RunOutput, type Saved, type SearchOutput } from '../src/suggestions/types.ts'

const candidate = (id: number): Candidate => ({ workId: `OL${id}W`, genres: [], reason: 'Because.',
  book: { ...blankBook, title: 'Candidate ' + id, authors: ['Author ' + id], external_source: 'open_library', external_id: `OL${id}W` },
  classification: { weights: { Artist: 30, Warrior: 40, Philosopher: 30 }, benefits: ['courage', 'empathy', 'wisdom'], rationale: 'Because.', model: 'test' } })
const range = (from: number, count: number) => Array.from({ length: count }, (_, index) => candidate(from + index))
const entry = (book: Partial<Metadata>): Entry => ({ ...blankReading, id: 'e', book_id: 'e', created_at: '', updated_at: '', status: 'finished',
  book: { ...blankBook, id: 'e', created_at: '', updated_at: '', title: 'Read', authors: ['Reader'], ...book } } as Entry)

// Two sessions given the same storage stand for two tabs.
function setup(storage: { saved: Saved } = { saved: blankSaved }, over: Partial<Services> = {}) {
  let runs: RunOutput[] = []
  const services: Services = {
    load: () => storage.saved, save: saved => { storage.saved = saved }, onChange: () => () => {}, alone: (_, work) => work(),
    status: async () => ({ mock: false }), classifications: async () => ({}), classify: async () => ({}),
    match: async books => Object.fromEntries(books.map(book => [matchKey(book), null])),
    suggest: vi.fn(async () => range(1, 15)), summarize: vi.fn(async () => 'Quiet books.'), addBook: async () => {}, usage: async () => { throw new Error('unused') }, setBudget: async () => { throw new Error('unused') },
    outputs: () => runs, keepOutput: output => { runs = keepRun(runs, output) }, ...over,
  }
  return { storage, services, session: createSession(services) }
}
const declined = (saved: Saved) => saved.feedback.filter(item => item.action === 'no').map(item => item.workId)

describe('a session', () => {
  it('keeps both tabs’ feedback', async () => {
    const one = setup()
    await one.session.find('reading', 'set')
    const two = setup(one.storage)
    const [first, second] = one.storage.saved.pools.reading!.shown
    await one.session.act('reading', first!, 'no')
    await two.session.act('reading', second!, 'no')
    expect(declined(one.storage.saved)).toEqual([first, second])
  })

  it('makes one request however often a set is asked for, and saves it with the page closed', async () => {
    let answer = (_: Candidate[]) => {}
    const suggest = vi.fn(() => new Promise<Candidate[]>(resolve => { answer = resolve }))
    const { session, storage } = setup(undefined, { suggest })
    const stop = session.subscribe(() => {})
    const finding = session.find('reading', 'set')
    stop()
    session.open()
    await session.find('reading', 'set')
    answer(range(1, 15))
    await finding
    expect(suggest).toHaveBeenCalledTimes(1)
    expect(storage.saved.pools.reading!.shown).not.toContain(null)
  })

  it('doesn’t top up a set that another tab has just filled', async () => {
    const { session, services } = setup()
    await session.find('reading', 'set')
    await session.find('reading', 'more')
    expect(services.suggest).toHaveBeenCalledTimes(1)
  })

  it('ranks a prompt’s books by what it was understood to need, and asks for more with the same need', async () => {
    const need = { weights: { Artist: 80, Warrior: 5, Philosopher: 15 }, benefits: ['intimacy'] }
    let times = 0
    const suggest = vi.fn<Services['suggest']>(async (_request, heard) => {
      heard?.({ aiMs: 1, restMs: 1, need: times++ ? { ...need, benefits: ['courage'] } : need })
      return range(times * 20, 5)
    })
    const { session, storage } = setup({ saved: { ...blankSaved, way: 'prompt', prompt: 'More intimacy' } }, { suggest })
    await session.find('prompt', 'set')
    const sent = suggest.mock.calls[0][0], pool = storage.saved.pools.prompt!
    expect(sent.benefits).toEqual([])
    expect(pool.need).toEqual(need)
    expect(pool.target.Artist).toBeGreaterThan(sent.target.Artist)
    expect(session.outputs()[0]).toMatchObject({ target: pool.target, made: { need, wanted: need.weights } })
    session.show('prompt')
    session.more()
    await vi.waitFor(() => expect(suggest).toHaveBeenCalledTimes(2))
    expect(suggest.mock.calls[1][0]).toMatchObject({ target: pool.target, benefits: ['intimacy'] })
    await vi.waitFor(() => expect(session.get().finding.prompt).toBeUndefined())
    expect(storage.saved.pools.prompt!.need).toEqual(need)
  })

  it('keeps a set for the questions and one for the prompt, and asks again only when the prompt changes', async () => {
    const { session, services, storage } = setup()
    const settled = () => vi.waitFor(() => expect(Object.values(session.get().finding).some(Boolean)).toBe(false))
    const write = (prompt: string) => session.update(current => ({ ...current, prompt }))
    session.search(); await settled()
    session.choose('prompt')
    expect(storage.saved.showing).toBeUndefined()
    session.search()
    expect(services.suggest).toHaveBeenCalledTimes(1)
    write('Something funny '); session.search(); await settled()
    expect(vi.mocked(services.suggest).mock.lastCall![0]).toMatchObject({ prompt: 'Something funny', avoid: [] })
    // Choosing a way always starts at its form. Searching there brings its set back without asking again.
    session.choose('questions')
    expect(storage.saved.showing).toBeUndefined()
    session.search()
    expect(storage.saved.showing).toBe('reading')
    // Back leads to the choice between them.
    session.choose()
    expect(storage.saved).toMatchObject({ way: undefined, showing: undefined })
    session.choose('prompt'); session.search()
    expect(storage.saved.showing).toBe('prompt')
    expect(services.suggest).toHaveBeenCalledTimes(2)
    session.choose('prompt'); write('Something funny'); session.search(); await settled()
    expect(services.suggest).toHaveBeenCalledTimes(2)
    session.choose('prompt'); write('Something sad'); session.search(); await settled()
    expect(services.suggest).toHaveBeenCalledTimes(3)
    expect(storage.saved.pools.prompt!.prompt).toBe('Something sad')
  })

  describe('with requests answered by hand', () => {
    const write = (session: ReturnType<typeof setup>['session'], prompt: string) => session.update(current => ({ ...current, prompt }))
    const search = (session: ReturnType<typeof setup>['session'], prompt: string) => { session.choose('prompt'); write(session, prompt); session.search() }
    function byHand() {
      const requests: { prompt?: string; answer(books: Candidate[]): void; fail(): void }[] = []
      const suggest = vi.fn<Services['suggest']>(({ prompt }) => new Promise((resolve, reject) => { requests.push({ prompt, answer: resolve, fail: () => reject(new Error('No.')) }) }))
      return { ...setup(undefined, { suggest }), requests }
    }
    const idle = (session: ReturnType<typeof setup>['session'], id: 'prompt' | 'reading') => vi.waitFor(() => expect(session.get().finding[id]).toBeUndefined())

    it('never sends a prompt that is only being typed', async () => {
      const { session, requests } = byHand()
      search(session, 'Funny')
      write(session, 'Funny b')
      requests[0].answer(range(1, 15)); await idle(session, 'prompt')
      expect(requests).toHaveLength(1)
      // Typing the first one again doesn't bring its books up mid-word.
      write(session, 'Funny')
      expect(session.get().saved.showing).toBeUndefined()
    })

    it('sends a prompt searched for during another request, even when the other way failed meanwhile', async () => {
      const { session, requests } = byHand()
      session.search()
      search(session, 'A')
      session.choose(); search(session, 'B')
      requests[0].fail(); await idle(session, 'reading')
      requests[1].answer(range(1, 15))
      await vi.waitFor(() => expect(requests.map(request => request.prompt)).toEqual([undefined, 'A', 'B']))
      expect(session.get().failure?.from).toBe('reading')
    })

    it('writes the summary before the books arrive, and Show more keeps it', async () => {
      const { session, storage, services, requests } = byHand()
      session.search()
      vi.mocked(services.summarize).mock.lastCall![1]('Quiet boo')
      expect(session.get().summaries.reading).toBe('Quiet boo')
      requests[0].answer(range(1, 5)); await idle(session, 'reading')
      expect(storage.saved.pools.reading!.summary).toBe('Quiet books.')
      session.more()
      requests[1].answer(range(21, 5)); await idle(session, 'reading')
      expect(storage.saved.pools.reading!.shown).toHaveLength(10)
      expect(storage.saved.pools.reading!.summary).toBe('Quiet books.')
      expect(services.summarize).toHaveBeenCalledTimes(1)
    })

    it('shows the books without a summary when it fails', async () => {
      const { session, storage } = setup(undefined, { summarize: async () => { throw new Error('No.') } })
      session.search(); await idle(session, 'reading')
      expect(storage.saved.pools.reading!.shown).not.toContain(null)
      expect(storage.saved.pools.reading!.summary).toBeUndefined()
      expect(session.get().failure).toBeUndefined()
    })

    it('Try again after Back brings the short set back and asks for the rest', async () => {
      const { session, requests } = byHand()
      search(session, 'Funny')
      session.choose()
      requests[0].answer(range(1, 3)); await idle(session, 'prompt')
      session.choose('questions')
      session.retry()
      expect(session.get().saved.showing).toBe('prompt')
      expect(requests).toHaveLength(2)
    })
  })

  it('tries the way of asking that failed again, after the other was chosen', async () => {
    const suggest = vi.fn(async () => range(1, 15)).mockRejectedValueOnce(new Error('No.'))
    const { session, storage } = setup(undefined, { suggest })
    session.choose('prompt')
    session.update(current => ({ ...current, prompt: 'Funny' }))
    session.search()
    session.choose('questions')
    await vi.waitFor(() => expect(session.get().failure).toBeDefined())
    session.retry()
    await vi.waitFor(() => expect(storage.saved.pools.prompt).toBeDefined())
    expect(storage.saved).toMatchObject({ way: undefined, showing: 'prompt' })
  })

  it('shows a set it already has without asking again, and asks when the answers change', async () => {
    const { session, services, storage } = setup()
    const settled = () => vi.waitFor(() => expect(Object.values(session.get().finding).some(Boolean)).toBe(false))
    const answer = (develop: string) => session.update(current => ({ ...current, answers: { develop: [develop] } }))
    session.show('reading'); await settled()
    session.show('reading'); await settled()
    expect(services.suggest).toHaveBeenCalledTimes(1)
    answer('Courage')
    session.show('answers'); await settled()
    session.show('reading'); session.show('answers'); await settled()
    expect(services.suggest).toHaveBeenCalledTimes(2)
    answer('Clarity')
    session.show('answers'); await settled()
    expect(services.suggest).toHaveBeenCalledTimes(3)
    expect(storage.saved.showing).toBe('answers')
  })

  it('keeps an added book in its place with its new status, and records it when it reaches the library', async () => {
    let added = () => {}
    const { session, storage } = setup(undefined, { addBook: () => new Promise<void>(resolve => { added = resolve }) })
    await session.find('reading', 'set')
    const before = storage.saved.pools.reading!.shown
    const adding = session.act('reading', before[1]!, 'read', { rating: 5, finished_at: null, finished_year: null })
    expect(session.get().adding).toMatchObject([{ candidate: { workId: before[1] }, status: 'finished', done: false }])
    expect(storage.saved.feedback).toEqual([])
    await expect(session.act('reading', before[1]!, 'want')).rejects.toThrow('still being added')
    added()
    await adding
    expect(storage.saved.pools.reading!.shown).toEqual(before)
    expect(storage.saved.feedback).toMatchObject([{ workId: before[1], action: 'read', rating: 5 }])
    // The library's own status takes over once it has the book.
    const { book } = storage.saved.pools.reading!.candidates.find(item => item.workId === before[1])!
    session.setEntries([entry({ ...book })])
    session.update(current => current)
    expect(session.get().adding).toEqual([])
    expect(storage.saved.pools.reading!.shown).toEqual(before)
  })

  it('moves an added book to another list, keeping only the latest feedback', async () => {
    const { session, storage } = setup()
    await session.find('reading', 'set')
    const id = storage.saved.pools.reading!.shown[0]!
    await session.act('reading', id, 'want')
    await session.act('reading', id, 'reading')
    expect(session.get().adding).toMatchObject([{ status: 'reading', done: true }])
    expect(storage.saved.feedback).toMatchObject([{ workId: id, action: 'reading' }])
  })

  it('takes the status back when a book can’t be added', async () => {
    const { session, storage } = setup(undefined, { addBook: async () => { throw new Error('offline') } })
    await session.find('reading', 'set')
    const before = storage.saved.pools.reading!.shown
    await expect(session.act('reading', before[1]!, 'want')).rejects.toThrow('offline')
    expect(storage.saved.pools.reading!.shown).toEqual(before)
    expect(session.get().adding).toEqual([])
    expect(storage.saved.feedback).toEqual([])
    await expect(session.act('reading', 'OL999W', 'want')).rejects.toThrow('already been replaced')
  })

  it('adds five more from the pool for nothing, then asks the AI', async () => {
    const { session, services, storage } = setup()
    session.show('reading')
    await vi.waitFor(() => expect(storage.saved.pools.reading?.shown).toHaveLength(5))
    await settled(session)
    session.more(); session.more()
    expect(storage.saved.pools.reading!.shown).toHaveLength(15)
    expect(storage.saved.pools.reading!.shown).not.toContain(null)
    expect(services.suggest).toHaveBeenCalledTimes(1)
    vi.mocked(services.suggest).mockResolvedValue(range(30, 15))
    session.more()
    // Waits for the places it already added rather than adding more.
    session.more()
    expect(storage.saved.pools.reading!.shown).toHaveLength(20)
    await settled(session)
    expect(services.suggest).toHaveBeenCalledTimes(2)
    expect(new Set(storage.saved.pools.reading!.shown).size).toBe(20)
    expect(storage.saved.pools.reading!.shown).not.toContain(null)
  })

  const answer = (session: ReturnType<typeof setup>['session'], develop: string) => session.update(current => ({ ...current, answers: { develop: [develop] } }))
  const settled = (session: ReturnType<typeof setup>['session']) => vi.waitFor(() => expect(Object.values(session.get().finding).some(Boolean)).toBe(false))

  it('finds a set for new answers submitted while the old one was being topped up', async () => {
    const waiting: ((found: Candidate[]) => void)[] = []
    const { session, storage } = setup(undefined, { suggest: () => new Promise(resolve => { waiting.push(resolve) }) })
    answer(session, 'Courage')
    session.show('answers')
    waiting.shift()!(range(1, 4))
    await settled(session)
    session.retry()
    void session.find('answers', 'more')
    answer(session, 'Clarity')
    session.show('answers')
    waiting.shift()!(range(20, 10))
    await vi.waitFor(() => expect(waiting).toHaveLength(1))
    waiting.shift()!(range(40, 15))
    await settled(session)
    expect(storage.saved.pools.answers!.answers).toEqual({ develop: ['Clarity'] })
  })

  it('never passes off a set made from other answers, and drops an old error when another set is shown', async () => {
    let down = false
    const suggest = vi.fn(async () => { if (down) throw new Error('down'); return range(1, 15) })
    const { session } = setup(undefined, { suggest })
    session.show('reading'); await settled(session)
    answer(session, 'Courage')
    session.show('answers'); await settled(session)
    down = true
    answer(session, 'Clarity')
    session.show('answers'); await settled(session)
    expect(currentPool(session.get().saved, 'answers')).toBeUndefined()
    expect(session.get().failure?.retry).toBeDefined()
    session.show('reading')
    expect(session.get().failure).toBeUndefined()
    expect(suggest).toHaveBeenCalledTimes(3)
  })

  it('tries again for new answers when topping up the old set fails', async () => {
    const waiting: { resolve(found: Candidate[]): void; reject(error: Error): void }[] = []
    const { session, storage } = setup(undefined, { suggest: () => new Promise((resolve, reject) => { waiting.push({ resolve, reject }) }) })
    answer(session, 'Courage')
    session.show('answers')
    waiting.shift()!.resolve(range(1, 4))
    await settled(session)
    void session.find('answers', 'more')
    answer(session, 'Clarity')
    session.show('answers')
    waiting.shift()!.reject(new Error('down'))
    await settled(session)
    session.retry()
    await vi.waitFor(() => expect(waiting).toHaveLength(1))
    waiting.shift()!.resolve(range(20, 15))
    await settled(session)
    expect(storage.saved.pools.answers!.answers).toEqual({ develop: ['Clarity'] })
  })

  it('tries again with the answers as they are now', async () => {
    let down = true
    const suggest = vi.fn<Services['suggest']>(async () => { if (down) throw new Error('down'); return range(1, 15) })
    const { session, storage } = setup(undefined, { suggest })
    session.search(); await settled(session)
    session.update(current => ({ ...current, answers: { type: ['Fiction'] } }))
    down = false
    session.retry(); await settled(session)
    expect(suggest.mock.lastCall![0].type).toBe('fiction')
    expect(storage.saved.showing).toBe('answers')
    expect(storage.saved.pools.reading).toBeUndefined()
  })

  it('doesn’t suggest a book being added again under another work ID', async () => {
    const { session, storage } = setup(undefined, { addBook: () => new Promise(() => {}) })
    await session.find('reading', 'set')
    const id = storage.saved.pools.reading!.shown[0]!
    const { book } = storage.saved.pools.reading!.candidates.find(item => item.workId === id)!
    const twin = { ...candidate(99), book: { ...book, external_id: 'OL99W' } }
    session.update(current => ({ ...current, showing: 'reading', pools: { reading: { ...current.pools.reading!,
      candidates: [twin, ...current.pools.reading!.candidates.filter(item => current.pools.reading!.shown.includes(item.workId))] } } }))
    void session.act('reading', id, 'want')
    session.more()
    expect(storage.saved.pools.reading!.shown).toContain(null)
    expect(storage.saved.pools.reading!.shown).not.toContain('OL99W')
  })

  it('keeps a turned-down book in its place, asks for nothing, and can change the reason or undo it later', async () => {
    const { session, services, storage } = setup()
    session.show('reading'); await settled(session)
    const before = storage.saved.pools.reading!.shown
    for (const id of before) await session.act('reading', id!, 'no')
    session.topUp(); await settled(session)
    expect(storage.saved.pools.reading!.shown).toEqual(before)
    expect(services.suggest).toHaveBeenCalledTimes(1)
    session.because('reading', before[1]!, 'author')
    session.because('reading', before[1]!, 'later')
    expect(storage.saved.feedback.find(item => item.workId === before[1])!.why).toBe('later')
    session.open()
    session.undo('reading', before[1]!)
    expect(declined(storage.saved)).toEqual(before.filter((_, index) => index !== 1))
    // Four in a row: the next search asks the AI rather than showing what's left.
    vi.mocked(services.suggest).mockResolvedValue(range(30, 15))
    session.more(); await settled(session)
    expect(services.suggest).toHaveBeenCalledTimes(2)
    expect(storage.saved.pools.reading!.shown.slice(0, 5)).toEqual(before)
    expect(storage.saved.pools.reading!.shown.slice(5).every(id => Number(id!.slice(2, -1)) >= 30)).toBe(true)
  })

  it('keeps the list and can try again when asking for new candidates fails', async () => {
    const { session, services, storage } = setup()
    session.show('reading'); await settled(session)
    const before = storage.saved.pools.reading!.shown
    for (const id of before.slice(0, 3)) await session.act('reading', id!, 'no')
    vi.mocked(services.suggest).mockRejectedValueOnce(new Error('down'))
    session.more(); await settled(session)
    expect(storage.saved.pools.reading!.shown).toEqual(before)
    vi.mocked(services.suggest).mockResolvedValue(range(30, 15))
    session.retry(); await settled(session)
    expect(storage.saved.pools.reading!.shown).toHaveLength(10)
    expect(storage.saved.pools.reading!.shown).not.toContain(null)
  })

  it('leaves a request to the tab that’s making it', async () => {
    const alone = vi.fn(async () => {})
    const { session, storage } = setup(undefined, { alone })
    storage.saved = { ...blankSaved, showing: 'reading', pools: { reading: newPool({ Artist: 30, Warrior: 40, Philosopher: 30 }, range(1, 3)) } }
    session.update(current => ({ ...current, showing: 'reading' }))
    session.changed()
    for (let count = 0; count < 5; count++) { session.topUp(); await settled(session) }
    expect(alone).toHaveBeenCalledTimes(1)
    session.changed()
    session.topUp(); await settled(session)
    expect(alone).toHaveBeenCalledTimes(2)
  })

  it('doesn’t keep places it couldn’t fill, so reopening the page asks for nothing', async () => {
    const { session, storage, services } = setup(undefined, { suggest: vi.fn(async () => range(1, 7)) })
    session.show('reading'); await settled(session)
    session.more()
    session.topUp(); await settled(session)
    expect(storage.saved.pools.reading!.shown).toHaveLength(7)
    expect(session.get().failure).toBeDefined()
    const again = createSession(services)
    again.topUp(); await settled(again)
    expect(services.suggest).toHaveBeenCalledTimes(2)
    // Try again asks for five more.
    vi.mocked(services.suggest).mockResolvedValue(range(20, 15))
    session.retry(); session.topUp(); await settled(session)
    expect(storage.saved.pools.reading!.shown).toHaveLength(12)
  })

  it('doesn’t ask again for a place it couldn’t fill until a button does', async () => {
    const { session, storage, services } = setup(undefined, { suggest: vi.fn(async () => range(1, 4)) })
    session.show('reading'); await settled(session)
    session.topUp(); await settled(session)
    expect(services.suggest).toHaveBeenCalledTimes(1)
    const again = createSession(services)
    again.topUp(); await settled(again)
    expect(services.suggest).toHaveBeenCalledTimes(1)
    vi.mocked(services.suggest).mockResolvedValue(range(20, 15))
    again.more(); await settled(again)
    expect(services.suggest).toHaveBeenCalledTimes(2)
    expect(storage.saved.pools.reading!.shown).toHaveLength(5)
    expect(storage.saved.pools.reading!.shown).not.toContain(null)
  })

  it('lets Search for books take over when the other tab’s request came to nothing', async () => {
    const alone = vi.fn<Services['alone']>(async () => {})
    const { session, storage, services } = setup(undefined, { alone })
    storage.saved = { ...blankSaved, showing: 'reading', pools: { reading: newPool({ Artist: 30, Warrior: 40, Philosopher: 30 }, range(1, 4)) } }
    session.update(current => ({ ...current, showing: 'reading' }))
    session.changed(); session.topUp(); await settled(session)
    expect(services.suggest).not.toHaveBeenCalled()
    alone.mockImplementation((_, work) => work())
    session.more(); await settled(session)
    expect(services.suggest).toHaveBeenCalledTimes(1)
  })

  it('links a To Read book that had no work ID, so marking it Read leaves nothing to classify', async () => {
    const { session, storage } = setup()
    await session.find('reading', 'set')
    const id = storage.saved.pools.reading!.shown[0]!
    const { book } = storage.saved.pools.reading!.candidates.find(item => item.workId === id)!
    const unlinked = { ...entry({ ...book, external_source: null, external_id: null }), status: 'want' as const }
    session.setEntries([unlinked])
    await session.act('reading', id, 'read')
    expect(workIdOf(unlinked, storage.saved)).toBe(id)
    expect(session.get().classifications[id]).toBeDefined()
  })

  it('knows the classification of a book as soon as it’s added', async () => {
    const { session, storage } = setup()
    await session.find('reading', 'set')
    const id = storage.saved.pools.reading!.shown[0]!
    void session.act('reading', id, 'read')
    expect(session.get().classifications[id]).toBeDefined()
  })

  it('never shows a turned-down book again under another work ID', async () => {
    const { session, storage } = setup()
    await session.find('reading', 'set')
    const id = storage.saved.pools.reading!.shown[0]!
    const { book } = storage.saved.pools.reading!.candidates.find(item => item.workId === id)!
    await session.act('reading', id, 'no')
    const twin = { ...candidate(99), book: { ...book, external_id: 'OL99W' } }
    session.update(current => ({ ...current, pools: { reading: { ...current.pools.reading!, shown: [null, null, null, null, null], candidates: [twin, ...range(20, 5)] } } }))
    expect(storage.saved.pools.reading!.shown).not.toContain('OL99W')
  })

  describe('on a new visit', () => {
    const later = () => new Promise(resolve => setTimeout(resolve, 3))

    it('starts blank, and the same answers find new books rather than the last ones', async () => {
      const { session, services, storage } = setup()
      answer(session, 'Courage')
      session.search(); await settled(session)
      const before = storage.saved.pools.answers!.shown
      await later(); session.begin(); await later()
      expect(session.get().saved).toMatchObject({ answers: {}, way: undefined, showing: undefined })
      vi.mocked(services.suggest).mockResolvedValue(range(30, 15))
      answer(session, 'Courage')
      session.search(); await settled(session)
      expect(services.suggest).toHaveBeenCalledTimes(2)
      expect(vi.mocked(services.suggest).mock.lastCall![0].avoid).toHaveLength(5)
      expect(storage.saved.pools.answers!.shown.some(id => before.includes(id))).toBe(false)
    })

    it('keeps the books of a search left running, but not what one that failed says', async () => {
      const waiting: { resolve(found: Candidate[]): void; reject(error: Error): void }[] = []
      const { session, storage } = setup(undefined, { suggest: () => new Promise((resolve, reject) => { waiting.push({ resolve, reject }) }) })
      session.search()
      await later(); session.begin()
      waiting[0].resolve(range(1, 15)); await settled(session)
      expect(storage.saved.pools.reading).toBeDefined()
      expect(session.get().saved.showing).toBeUndefined()
      session.choose('prompt'); session.update(current => ({ ...current, prompt: 'Funny' }))
      session.search(); await later(); session.begin()
      waiting[1].reject(new Error('down')); await settled(session)
      expect(session.get().failure).toBeUndefined()
    })

    it('in one tab leaves another tab’s alone', async () => {
      const one = setup()
      one.session.search(); await settled(one.session)
      await later()
      const two = setup(one.storage)
      two.session.begin()
      one.session.changed()
      expect(one.session.get().saved.showing).toBe('reading')
      expect(currentPool(one.session.get().saved, 'reading')).toBeDefined()
    })
  })

  describe('a search from the Search page', () => {
    const read = entry({ external_source: 'open_library', external_id: 'OL90W' })
    const settle = () => new Promise(resolve => setTimeout(resolve, 5))

    it('classifies first, and tries again without repeating what worked', async () => {
      const classify = vi.fn<Services['classify']>().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ OL90W: candidate(90).classification })
      const { session, services } = setup(undefined, { classify })
      session.setEntries([read])
      await session.seek()
      expect(session.get()).toMatchObject({ seeking: true, failure: { message: 'down' } })
      expect(services.suggest).not.toHaveBeenCalled()
      session.retry(); await settle()
      expect(classify).toHaveBeenCalledTimes(2)
      expect(services.suggest).toHaveBeenCalledTimes(1)
      expect(session.get()).toMatchObject({ seeking: true, saved: { showing: 'reading' } })
      session.leave()
      await session.seek()
      expect(classify).toHaveBeenCalledTimes(2)
    })

    it('asks nothing when no Read book has a match', async () => {
      const { session, services } = setup()
      session.setEntries([entry({})])
      await session.seek()
      expect(session.get().failure).toMatchObject({ message: expect.stringContaining('None of your Read books') })
      expect(services.suggest).not.toHaveBeenCalled()
    })

    it('left before it fails, isn’t shown again', async () => {
      let fail = (_: Error) => {}
      const { session } = setup(undefined, { classify: async () => ({ OL90W: candidate(90).classification }), suggest: () => new Promise((_, reject) => { fail = reject }) })
      session.setEntries([read])
      await session.seek(); session.leave()
      fail(new Error('down')); await settle()
      expect(session.get().seeking).toBe(false)
    })

    it('left while classifying, finds nothing until asked again, and doesn’t classify twice', async () => {
      let finish = () => {}
      const classify = vi.fn<Services['classify']>(() => new Promise(resolve => { finish = () => resolve({ OL90W: candidate(90).classification }) }))
      const { session, services } = setup(undefined, { classify })
      session.setEntries([read])
      const first = session.seek(); await settle()
      session.leave()
      const second = session.seek(); await settle()
      session.leave()
      finish(); await first; await second
      expect(services.suggest).not.toHaveBeenCalled()
      await session.seek()
      expect(classify).toHaveBeenCalledTimes(1)
      expect(services.suggest).toHaveBeenCalledTimes(1)
    })
  })

  it('keeps what each search was sent and came back with', async () => {
    const { session, services, storage } = setup()
    await session.find('reading', 'set')
    const output = () => session.outputs()[0] as SearchOutput
    await vi.waitFor(() => expect(output().summary).toBe('Quiet books.'))
    const pool = storage.saved.pools.reading!
    expect(session.outputs()).toHaveLength(1)
    expect(output()).toMatchObject({ set: 'reading', more: false, target: pool.target, made: { sent: vi.mocked(services.suggest).mock.lastCall![0], took: { ms: 0, aiMs: 0 } } })
    expect(output().candidates).toHaveLength(15)
    expect(new Set(output().shown)).toEqual(new Set(pool.shown))
    // Marks follow the page: a leftover shown by Show more, and one turned down.
    const rest = output().candidates.find(item => !pool.shown.includes(item.candidate.workId))!.candidate.workId
    expect(session.placeOf(output(), rest)).toBeUndefined()
    session.update(current => ({ ...current, showing: 'reading' }))
    session.more(); session.more()
    expect(session.placeOf(output(), rest)).toBe('shown')
    await session.act('reading', pool.shown[0]!, 'no')
    expect(session.placeOf(output(), pool.shown[0]!)).toBe('declined')
  })

  it('keeps Show more’s request as a run of its own', async () => {
    const { session, services } = setup()
    await session.find('reading', 'set')
    session.update(current => ({ ...current, showing: 'reading' }))
    session.more(); session.more()
    vi.mocked(services.suggest).mockResolvedValue(range(30, 15))
    session.more(); await settled(session)
    const outputs = session.outputs() as SearchOutput[]
    expect(outputs.map(item => item.more).sort()).toEqual([false, true])
    expect(new Set(outputs.map(item => item.run)).size).toBe(2)
    expect(outputs.find(item => item.more)!.shown).toHaveLength(5)
  })

  it('files a search under the run that paid for its answer', async () => {
    const { session } = setup(undefined, { suggest: async (_request, heard) => { heard?.({ aiMs: 1, restMs: 1, run: 'earlier' }); return range(1, 15) } })
    await session.find('reading', 'set')
    expect(session.outputs()[0].run).toBe('earlier')
  })

  it('counts each AI request as it finishes, and gives one Classify a single run ID', async () => {
    const runs: string[] = []
    const classify = vi.fn(async (books: { workId: string }[], run: string) => {
      runs.push(run)
      if (runs.length === 3) throw new Error('Stopped')
      return Object.fromEntries(books.map(({ workId }) => [workId, candidate(1).classification]))
    })
    const { session } = setup(undefined, { classify, match: async books => Object.fromEntries(books.map(book => [matchKey(book), 'OL' + book.title + 'W'])) })
    session.setEntries(Array.from({ length: 45 }, (_, index) => entry({ title: String(index + 1) })))
    await session.classify()
    expect(runs).toHaveLength(3)
    expect(new Set(runs).size).toBe(1)
    expect(session.get().requests).toBe(3)
    // What was classified before it stopped.
    const output = session.outputs()[0] as ClassifyOutput
    expect([output.run, output.books.length]).toEqual([runs[0], 40])
    await session.classify()
    expect(runs[3]).not.toBe(runs[0])
  })

  it('looks a book up again once its title is corrected', async () => {
    const match = vi.fn(async (books: Metadata[]) => Object.fromEntries(books.map(book => [matchKey(book), null])))
    const { session } = setup(undefined, { match })
    for (const title of ['Raed', 'Raed', 'Read']) {
      session.setEntries([entry({ title })])
      await session.classify()
    }
    expect(match).toHaveBeenCalledTimes(2)
  })
})

describe('answers from the server', () => {
  const store = new Map<string, string>()
  beforeEach(() => {
    store.clear()
    vi.stubGlobal('localStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value) } })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  const { weights, benefits, rationale } = candidate(1).classification
  const respond = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

  it('pays once when a later step fails and is tried again', async () => {
    let asked = 0, down = true
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      if (String(url).includes('/suggest')) { asked++; return respond({ model: 'test', books: [{ title: 'Circe', author: 'Madeline Miller', weights, benefits, rationale, genres: [], reason: 'Because.' }] }) }
      if (down) throw new TypeError('offline')
      return respond({ docs: [], items: [] })
    }))
    const services = createServices('test', undefined, blankBook, async () => {})
    const request = {} as Parameters<Services['suggest']>[0]
    await expect(services.suggest(request)).rejects.toThrow()
    down = false
    await services.suggest(request)
    expect(asked).toBe(1)
    // Used now, so asking again is a new request.
    await services.suggest(request)
    expect(asked).toBe(2)
  }, 15000)

  it('keeps made-up classifications apart, whatever mode the page opened in', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => respond({ model: 'mock', books: [{ id: 'OL1W', weights, benefits, rationale }] })))
    await createServices('test', undefined, blankBook, async () => {}).classify([{ workId: 'OL1W', book: blankBook }], 'run')
    expect([...store.keys()]).toEqual(['holster-mock-classifications-v1'])
  })
})
