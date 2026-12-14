// The Bolster MCP server's tools, run against the demo library with an in-memory transport: no Supabase involved.
import { InMemoryTransport, type JSONRPCMessage } from '@modelcontextprotocol/server'
import { describe, expect, it } from 'vitest'
import type { LibraryData, LibrarySource } from '../server/library-source.ts'
import { createLibraryServer, findBook, libraryOutline, libraryStats, searchHighlights, searchLibrary } from '../server/library-mcp.ts'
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
const source: LibrarySource = {
  load: async () => data,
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

  it('lists read-only tools and the library resource', async () => {
    const request = await connect()
    const { tools } = await request('tools/list')
    expect(tools.map((tool: { name: string }) => tool.name).sort())
      .toEqual(['get_book', 'get_conversation', 'library_stats', 'search_highlights', 'search_library'])
    expect(tools.every((tool: { annotations?: { readOnlyHint?: boolean } }) => tool.annotations?.readOnlyHint)).toBe(true)
    const { resources } = await request('resources/list')
    expect(resources[0].uri).toBe('bolster://library')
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

    const { contents } = await request('resources/read', { uri: 'bolster://library' })
    expect(contents[0].text).toContain('The Art of Learning')
  })
})
