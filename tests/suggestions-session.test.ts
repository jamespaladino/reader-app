import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { blankBook, blankReading, type Entry, type Metadata } from '../src/library.ts'
import { createServices, matchKey, type Services } from '../src/suggestions/services.ts'
import { createSession } from '../src/suggestions/session.ts'
import { blankSaved, type Candidate, type Saved } from '../src/suggestions/types.ts'

const candidate = (id: number): Candidate => ({ workId: `OL${id}W`, genres: [], reason: 'Because.',
  book: { ...blankBook, title: 'Candidate ' + id, authors: ['Author ' + id], external_source: 'open_library', external_id: `OL${id}W` },
  classification: { weights: { Artist: 30, Warrior: 40, Philosopher: 30 }, benefits: ['courage', 'empathy', 'wisdom'], rationale: 'Because.', model: 'test' } })
const range = (from: number, count: number) => Array.from({ length: count }, (_, index) => candidate(from + index))
const entry = (book: Partial<Metadata>): Entry => ({ ...blankReading, id: 'e', book_id: 'e', created_at: '', updated_at: '', status: 'finished',
  book: { ...blankBook, id: 'e', created_at: '', updated_at: '', title: 'Read', authors: ['Reader'], ...book } } as Entry)

// Two sessions given the same storage stand for two tabs.
function setup(storage: { saved: Saved } = { saved: blankSaved }, over: Partial<Services> = {}) {
  const services: Services = {
    load: () => storage.saved, save: saved => { storage.saved = saved }, onChange: () => () => {}, alone: (_, work) => work(),
    status: async () => ({ mock: false }), classifications: async () => ({}), classify: async () => ({}),
    match: async books => Object.fromEntries(books.map(book => [matchKey(book), null])),
    suggest: vi.fn(async () => range(1, 15)), addBook: async () => {}, ...over,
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

  it('shows a set it already has without asking again, and asks when the answers change', async () => {
    const { session, services, storage } = setup()
    const settled = () => vi.waitFor(() => expect(Object.values(session.get().finding).some(Boolean)).toBe(false))
    const answer = (develop: string) => session.update(current => ({ ...current, answers: { develop } }))
    session.show('reading'); await settled()
    session.show('reading'); await settled()
    expect(services.suggest).toHaveBeenCalledTimes(1)
    answer('Courage and confidence')
    session.show('answers'); await settled()
    session.show('reading'); session.show('answers'); await settled()
    expect(services.suggest).toHaveBeenCalledTimes(2)
    answer('Clarity and understanding')
    session.show('answers'); await settled()
    expect(services.suggest).toHaveBeenCalledTimes(3)
    expect(storage.saved.showing).toBe('answers')
  })

  it('undoes Not interested after the page has been left and opened again', async () => {
    const { session, storage } = setup()
    await session.find('reading', 'set')
    const id = storage.saved.pools.reading!.shown[1]!
    const undo = await session.act('reading', id, 'no')
    session.open()
    undo!()
    expect(session.get().saved.pools.reading!.shown[1]).toBe(id)
    expect(declined(storage.saved)).toEqual([])
  })

  it('fills every place after three declines, with or without the AI', async () => {
    const { session, storage } = setup()
    await session.find('reading', 'set')
    for (let count = 0; count < 4; count++) await session.act('reading', storage.saved.pools.reading!.shown[0]!, 'no')
    expect(storage.saved.pools.reading!.shown).not.toContain(null)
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
    await createServices('test', undefined, blankBook, async () => {}).classify([{ workId: 'OL1W', book: blankBook }])
    expect([...store.keys()]).toEqual(['holster-mock-classifications-v1'])
  })
})
