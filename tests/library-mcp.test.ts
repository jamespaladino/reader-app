// The Holster MCP server's tools, run against the demo library with an in-memory transport: no Supabase involved.
import { InMemoryTransport, type JSONRPCMessage } from '@modelcontextprotocol/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LibraryData, LibrarySource, NewNote } from '../server/library-source.ts'
import { createLibraryServer, findBook, libraryOutline, libraryStats, searchHighlights, searchLibrary } from '../server/library-mcp.ts'
import { rankRecommendations, recommendationBrief } from '../server/recommend-mcp.ts'
import { demoEntries } from '../src/demo'

const entries = demoEntries()
const learning = entries.find(entry => entry.book.title === 'The Art of Learning')!
const data: LibraryData = {
  entries,
  highlights: [
    { id: 'h1', bookId: learning.id, text: 'The moment we believe that success is determined by an ingrained level of ability…', pageNumber: 30, createdAt: '2026-01-02T00:00:00Z' },
    { id: 'h2', bookId: learning.id, text: 'Investment in loss.', chapter: 'Investment in Loss', createdAt: '2026-02-02T00:00:00Z' },
  ],
  conversations: [{ id: 'c1', bookId: learning.id, title: 'Investment in loss', createdAt: '2026-02-03T00:00:00Z', updatedAt: '2026-02-04T00:00:00Z' }],
}
const notes: NewNote[] = []
const source: LibrarySource = {
  load: async () => data,
  classifications: async () => ({}),
  addNote: async note => { notes.push(note); return { id: 'n' + notes.length, title: note.text.slice(0, 20) } },
  messages: async () => [
    { role: 'user', content: 'What does investment in loss mean?', createdAt: '2026-02-03T00:00:00Z' },
    { role: 'assistant', content: 'Accepting short-term losses to learn.', createdAt: '2026-02-03T00:00:01Z' },
  ],
}

describe('library queries', () => {
  it('searches by words, status, author and rating', () => {
    expect(searchLibrary(data, { query: 'art learning' })).toContain('The Art of Learning — Josh Waitzkin')
    expect(searchLibrary(data, { author: 'waitzkin', rating: 5 })).toContain(`id ${learning.id}`)
    expect(searchLibrary(data, { author: 'nobody by this name' })).toBe('No books match.')
    const reading = searchLibrary(data, { status: 'reading' })
    expect(reading).toContain('The Creative Act')
    expect(reading).not.toContain('The Art of Learning')
    expect(searchLibrary(data, { limit: 1 })).toMatch(/^\d+ books match; showing the first 1\./)
  })

  it('finds a book by id or title', () => {
    expect(findBook(entries, { id: learning.id })).toEqual([learning])
    expect(findBook(entries, { title: 'the art of learning' })).toEqual([learning])
    expect(findBook(entries, { title: 'art learning' })).toContain(learning)
  })

  it('summarizes reading', () => {
    const stats = libraryStats(data)
    expect(stats).toMatch(new RegExp(`^Library: ${entries.length} books`))
    expect(stats).toContain('## Books read by year')
    expect(stats).toContain('## Reading now')
    const year = learning.finished_year!
    expect(libraryStats(data, year)).toContain(`Books read in ${year}:`)
  })

  it('searches highlights', () => {
    expect(searchHighlights(data, { query: 'ingrained ability' })).toContain('The Art of Learning, p. 30')
    expect(searchHighlights(data, { query: 'investment loss' })).toContain('Investment in Loss')
    expect(searchHighlights(data, { book_id: 'missing' })).toBe('No highlights match.')
  })

  it('outlines the library by status and year', () => {
    const outline = libraryOutline(data)
    expect(outline).toContain(`# Reading library (${entries.length} books)`)
    expect(outline).toContain('## Read')
    expect(outline).toContain(`### ${learning.finished_year}`)
    expect(outline).toContain('- The Art of Learning — Josh Waitzkin (5/5)')
  })
})

describe('recommendations', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  const candidate = (title: string, artist: number, warrior: number, over = {}) => ({ title, author: 'Ann Writer', fiction: false, genres: ['Essays'],
    artist, warrior, philosopher: 100 - artist - warrior, benefits: ['courage', 'empathy', 'wisdom'], rationale: 'Because.', reason: 'Suits you.', ...over })
  // Open Library knows every title asked about except Made Up.
  const openLibrary = (titles: string[]) => vi.stubGlobal('fetch', vi.fn(async () => Response.json({ docs: titles.map((title, index) =>
    ({ key: `/works/OL${index + 1}W`, title, author_name: ['Ann Writer', 'Tess Translator'], cover_i: 7 })) })))

  it('gives the page’s rules, the target and the reader, shaped by what was asked', async () => {
    const reader = async (args: Parameters<typeof recommendationBrief>[1]) => JSON.parse((await recommendationBrief(source, args)).split('# The reader\n\n')[1])
    const plain = await reader({})
    expect(plain.read.map((book: { title: string }) => book.title)).toContain('The Art of Learning')
    const asked = await reader({ prompt: 'Something brave', develop: ['Courage'], type: 'Fiction', already_suggested: ['Wild'] })
    expect(asked).toMatchObject({ prompt: 'Something brave', type: 'fiction', benefits: ['courage', 'confidence', 'assertiveness'] })
    expect(asked.avoid).toContain('Wild')
    expect(asked.target.Warrior).toBeGreaterThan(plain.target.Warrior)
    expect(await recommendationBrief(source, { prompt: 'Something brave' })).toContain('Every book must fit prompt')
  })

  it('keeps the order it’s given, and says which candidates it left out', async () => {
    openLibrary(['Brave', 'Calm', 'Wild'])
    const answer = await rankRecommendations(source, { develop: ['Courage'], type: 'Nonfiction', already_suggested: ['Wild'], candidates: [
      candidate('Calm', 5, 5), candidate('Brave', 10, 80), candidate('Wild', 10, 80), candidate('Made Up', 10, 80),
      candidate('A Novel', 10, 80, { fiction: true }), candidate('Bad Sums', 90, 80), candidate('The Art of Learning', 10, 80, { author: 'Josh Waitzkin' }),
    ] })
    expect(answer).toMatch(/1\. Calm[\s\S]*2\. Brave/)
    expect(answer).toContain('1. Calm — Ann Writer\n')
    expect(answer).not.toContain('3. ')
    expect(answer).toContain('only 2 of the 5 needed')
    // Enough for an AI that knows nothing about the reader to say why, and to offer what's next.
    // Claude once asked its follow-up question in a box of its own, and never wrote the books in a message.
    expect(answer.startsWith('Now write your reply to the user. They can\'t see this result')).toBe(true)
    expect(answer).toContain('don\'t ask anything through a question or options tool')
    for (const part of ['Why this list', 'your first pick', 'Which direction appeals to you?', 'Reading now: The Creative Act', 'Genre: Essays', 'Cover: https://covers.openlibrary.org/b/id/7-L.jpg'])
      expect(answer).toContain(part)
    expect(answer).toContain('They want: courage, confidence, assertiveness')
    expect(answer).toContain('The aim was books that build courage, discipline and action')
    expect(answer).not.toContain('has mostly fed')
    for (const left of ['Wild (already suggested)', 'Made Up (not found on Open Library)', 'A Novel (not nonfiction)', 'Bad Sums (its weights', 'The Art of Learning (already read'])
      expect(answer).toContain(left)
  })

  it('uses the need behind a prompt, and says when it can’t use it', async () => {
    openLibrary(['Brave', 'Close'])
    const args = { prompt: 'More intimacy', candidates: [candidate('Brave', 10, 80), candidate('Close', 65, 5, { benefits: ['wisdom', 'empathy', 'intimacy'] })] }
    const need = { artist: 65, warrior: 5, philosopher: 30, benefits: ['intimacy', 'presence'] }
    const answer = await rankRecommendations(source, { ...args, need })
    expect(answer).toMatch(/1\. Brave[\s\S]*2\. Close[\s\S]*Develops: intimacy, wisdom, empathy/)
    expect(answer).toContain('They want: intimacy, presence')
    expect(answer).toContain('never that they lack something')
    expect(answer).not.toContain('The need was ignored')
    expect(await rankRecommendations(source, { ...args, need: { ...need, artist: 5 } })).toContain('The need was ignored')
  })

  it('lets the two best earlier books come back for a new direction, but none when more are asked for', async () => {
    const titles = ['One', 'Two', 'Three', 'Fresh', 'Other']
    openLibrary(titles)
    const args = { already_suggested: ['One', 'Two', 'Three'], candidates: titles.map(title => candidate(title, 35, 35)) }
    const turned = await rankRecommendations(source, { ...args, new_direction: true })
    expect(turned).toMatch(/1\. One — Ann Writer · suggested earlier[\s\S]*2\. Two[\s\S]*3\. Fresh — Ann Writer\n[\s\S]*4\. Other/)
    expect(turned).toContain('Left out: Three (already suggested)')
    const more = await rankRecommendations(source, args)
    expect(more).toMatch(/1\. Fresh[\s\S]*2\. Other/)
    expect(more).not.toContain('3. ')
    const brief = await recommendationBrief(source, { already_suggested: ['One'], new_direction: true })
    expect(brief).toContain('already been shown: One.')
    expect(JSON.parse(brief.split('# The reader\n\n')[1]).avoid).not.toContain('One')
  })

  it('starts from where the reader is, when trying the step method', async () => {
    const read = entries.filter(entry => entry.status === 'finished')
    const ids = new Map(read.map((entry, index) => [entry, `OL90${index}W`]))
    const linked = { ...data, entries: entries.map(entry => ids.has(entry) ? { ...entry, rating: 5, book: { ...entry.book, page_count: 200, external_source: 'open_library', external_id: ids.get(entry)! } } : entry) }
    const artist = { weights: { Artist: 80, Warrior: 5, Philosopher: 15 }, benefits: ['empathy', 'beauty', 'play'], rationale: 'r', model: 'm' }
    const reader: LibrarySource = { ...source, load: async () => linked, classifications: async wanted => Object.fromEntries(wanted.filter(id => id.startsWith('OL90')).map(id => [id, artist])) }
    const about = async (method: 'current' | 'steps') => JSON.parse((await recommendationBrief(reader, {}, method)).split('# The reader\n\n')[1])
    const [now, step] = [await about('current'), await about('steps')]
    expect(now.target.Artist).toBe(10)
    expect(step.target.Artist).toBeGreaterThan(40)
    expect(step).toMatchObject({ standing: { Artist: 80 }, light: 'courage, discipline and action', pages: { usual: 200 } })
    openLibrary(['Leap', 'Bridge', 'Second', 'Third', 'Fourth', 'Fifth'])
    const candidates = [candidate('Leap', 5, 85), ...['Bridge', 'Second', 'Third', 'Fourth', 'Fifth'].map(title => candidate(title, 50, 35, { keeps: 'The voice' }))]
    expect(await rankRecommendations(reader, { candidates })).toMatch(/1\. Leap/)
    const steps = await rankRecommendations(reader, { candidates }, 'steps')
    expect(steps).toMatch(/1\. Bridge[\s\S]*use these next[\s\S]*6\. Leap/)
    expect(steps).toContain('Keeps: The voice')
  })

  it('asks a few questions first when guided, once, and not what was already said', async () => {
    const first = await recommendationBrief(source, {}, 'guided')
    expect(first).toContain('What do you want from your next book?')
    expect(first).not.toContain('# Rules')
    const said = await recommendationBrief(source, { prompt: 'Something brave', distance: 'Somewhere new' }, 'guided')
    expect(said).not.toContain('What do you want from your next book?')
    expect(said).not.toContain('How far from your usual?')
    expect(await recommendationBrief(source, { asked: true, puts_off: ['Too slow'] }, 'guided')).toContain('"putsOff":["Too slow"]')
    expect(await recommendationBrief(source, { already_suggested: ['Wild'] }, 'guided')).toContain('# Rules')
  })

  it('trusts a saved classification over the one it’s given', async () => {
    openLibrary(['Brave', 'Calm'])
    const saved = { weights: { Artist: 5, Warrior: 90, Philosopher: 5 }, benefits: ['resolve', 'grit', 'nerve'], rationale: 'Saved.', model: 'test' }
    const answer = await rankRecommendations({ ...source, classifications: async ids => Object.fromEntries(ids.filter(id => id === 'OL2W').map(id => [id, saved])) },
      { develop: ['Courage'], candidates: [candidate('Brave', 20, 60), candidate('Calm', 5, 5)] })
    expect(answer).toContain('resolve, grit, nerve')
  })
})

describe('MCP protocol', () => {
  async function connect() {
    const [client, serverSide] = InMemoryTransport.createLinkedPair()
    await createLibraryServer(source).connect(serverSide)
    const pending = new Map<number, (message: JSONRPCMessage) => void>()
    client.onmessage = message => { if ('id' in message) pending.get(message.id as number)?.(message) }
    await client.start()
    let next = 1
    const request = (method: string, params: Record<string, unknown> = {}) => {
      const id = next++
      return new Promise<any>(done => {
        pending.set(id, message => done((message as { result?: unknown }).result ?? message))
        void client.send({ jsonrpc: '2.0', id, method, params })
      })
    }
    await request('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
    await client.send({ jsonrpc: '2.0', method: 'notifications/initialized' })
    return request
  }

  it('lists the tools, read-only except add_note, and the library resource', async () => {
    const request = await connect()
    const { tools } = await request('tools/list')
    expect(tools.map((tool: { name: string }) => tool.name).sort())
      .toEqual(['add_note', 'get_book', 'get_conversation', 'get_recommendation_brief', 'library_stats', 'rank_recommendations', 'search_highlights', 'search_library'])
    const writes = tools.filter((tool: { annotations?: { readOnlyHint?: boolean } }) => !tool.annotations?.readOnlyHint)
    expect(writes.map((tool: { name: string }) => tool.name)).toEqual(['add_note'])
    expect(writes[0].annotations.destructiveHint).toBe(false)
    const { resources } = await request('resources/list')
    expect(resources[0].uri).toBe('holster://library')
  })

  it('calls tools', async () => {
    const request = await connect()
    const book = await request('tools/call', { name: 'get_book', arguments: { title: 'The Art of Learning' } })
    expect(book.isError).toBeFalsy()
    expect(book.content[0].text).toContain('## Highlights (2)')
    expect(book.content[0].text).toContain('Investment in loss (2026-02-04) · id c1')

    const conversation = await request('tools/call', { name: 'get_conversation', arguments: { id: 'c1' } })
    expect(conversation.content[0].text).toContain('**Companion:** Accepting short-term losses to learn.')

    const missing = await request('tools/call', { name: 'get_book', arguments: {} })
    expect(missing.isError).toBe(true)

    const { contents } = await request('resources/read', { uri: 'holster://library' })
    expect(contents[0].text).toContain('The Art of Learning')
  })

  it('starts recommendations, and refuses an option that isn’t one of the page’s', async () => {
    const request = await connect()
    const brief = await request('tools/call', { name: 'get_recommendation_brief', arguments: { experience: ['Surprise'] } })
    expect(brief.isError).toBeFalsy()
    expect(brief.content[0].text).toContain('"novelty":true')
    expect((await request('tools/call', { name: 'get_recommendation_brief', arguments: { develop: ['Money'] } })).isError).toBe(true)
  })

  it('saves a note to one book, and nothing when the book is unclear', async () => {
    const request = await connect()
    notes.length = 0
    const saved = await request('tools/call', { name: 'add_note', arguments: { title: 'The Art of Learning', text: 'Losing well is how you learn.', page: 30 } })
    expect(saved.isError).toBeFalsy()
    expect(saved.content[0].text).toContain('Saved a note to The Art of Learning')
    expect(notes).toEqual([{ bookId: learning.id, text: 'Losing well is how you learn.', pageNumber: 30, chapter: undefined }])

    const unknown = await request('tools/call', { name: 'add_note', arguments: { title: 'No such book anywhere', text: 'x' } })
    expect(unknown.isError).toBe(true)
    expect(unknown.content[0].text).toContain('Nothing was saved')
    const unnamed = await request('tools/call', { name: 'add_note', arguments: { text: 'x' } })
    expect(unnamed.isError).toBe(true)
    const empty = await request('tools/call', { name: 'add_note', arguments: { book_id: learning.id, text: '' } })
    expect(empty.isError).toBe(true)
    expect(notes).toHaveLength(1)
  })
})
