// The Holster MCP server: tools that let an MCP client (Claude Desktop, Claude Code and others) search the reader's
// library, open a book with its highlights and conversations, summarize their reading, recommend what to read next, and save a
// note to a book.
// Saving a note is the only change it can make.
import { McpServer, type CallToolResult } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { normalize, selectLibrary, sorts, statuses, wholeStars, type Entry, type Sort, type Status } from '../src/library.ts'
import { notebookLimits } from '../src/notebook/types.ts'
import type { Highlight, LibraryData, LibrarySource } from './library-source.ts'
import { briefInput, guidedBriefInput, rankInput, rankRecommendations, recommendationBrief, stepBriefInput, stepRankInput, type Method } from './recommend-mcp.ts'

const statusNames = Object.keys(statuses) as [Status, ...Status[]]
const sortNames = Object.keys(sorts) as [Sort, ...Sort[]]
const readOnly = { readOnlyHint: true, openWorldHint: false } as const

const text = (value: string): CallToolResult => ({ content: [{ type: 'text', text: value }] })
const failure = (value: string): CallToolResult => ({ content: [{ type: 'text', text: value }], isError: true })

// Every word of `query` appears somewhere in `values`, ignoring case, accents and punctuation.
export function matchesWords(query: string, ...values: (string | null | undefined)[]) {
  const haystack = normalize(values.filter(Boolean).join(' '))
  return query.trim().split(/\s+/).map(normalize).filter(Boolean).every(word => haystack.includes(word))
}

const completion = (entry: Entry) => entry.finished_at ?? (entry.finished_year ? String(entry.finished_year) : null)

export function bookLine(entry: Entry) {
  const { book } = entry
  const title = book.subtitle ? `${book.title}: ${book.subtitle}` : book.title
  const parts = [
    book.authors.length ? `${title} — ${book.authors.join('; ')}` : title,
    book.publication_year ? `(${book.publication_year})` : '',
  ].filter(Boolean).join(' ')
  const details = [
    entry.status === 'finished' ? `Read${completion(entry) ? ' ' + completion(entry) : ''}` : statuses[entry.status],
    entry.rating ? `rated ${entry.rating}/5` : '',
    `id ${entry.id}`,
  ].filter(Boolean)
  return `- ${parts} · ${details.join(' · ')}`
}

function highlightLine(highlight: Highlight, book?: Entry) {
  const where = [book?.book.title, highlight.pageNumber ? `p. ${highlight.pageNumber}` : '', highlight.chapter ?? ''].filter(Boolean).join(', ')
  return `- "${highlight.text.trim().replace(/\s+/g, ' ')}"${where ? ` — ${where}` : ''} (saved ${highlight.createdAt.slice(0, 10)})`
}

function count<T>(items: T[], keys: (item: T) => string[]) {
  const counts = new Map<string, number>()
  for (const item of items) for (const key of new Set(keys(item))) counts.set(key, (counts.get(key) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

// Finds a book by its id, or by title: an exact title first, then every word of the title.
export function findBook(entries: Entry[], { id, title }: { id?: string; title?: string }): Entry[] {
  if (id) return entries.filter(entry => entry.id === id || entry.book_id === id)
  const wanted = normalize(title ?? '')
  const exact = entries.filter(entry => normalize(entry.book.title) === wanted)
  return exact.length ? exact : entries.filter(entry => matchesWords(title ?? '', entry.book.title, entry.book.subtitle))
}

export interface SearchOptions {
  query?: string
  status?: Status
  author?: string
  genre?: string
  finished_year?: number
  rating?: number
  sort?: Sort
  limit?: number
}

export function searchLibrary({ entries }: LibraryData, options: SearchOptions) {
  const found = selectLibrary(entries, { query: '', status: options.status ?? '', author: '', genre: '', year: '', rating: '' }, options.sort ?? 'added')
    .filter(({ book, ...entry }) =>
      (!options.query || matchesWords(options.query, book.title, book.subtitle, ...book.authors, book.isbn, ...book.genres, ...book.subjects)) &&
      (!options.author || book.authors.some(author => matchesWords(options.author!, author))) &&
      (!options.genre || [...book.genres, ...book.subjects].some(genre => matchesWords(options.genre!, genre))) &&
      (options.finished_year === undefined || entry.finished_year === options.finished_year) &&
      (options.rating === undefined || (entry.rating != null && wholeStars(entry.rating) === options.rating)))
  const limit = options.limit ?? 50
  if (!found.length) return 'No books match.'
  const heading = found.length > limit ? `${found.length} books match; showing the first ${limit}.` : `${found.length} book${found.length === 1 ? '' : 's'} match.`
  return [heading, ...found.slice(0, limit).map(bookLine)].join('\n')
}

export function describeBook(data: LibraryData, entry: Entry) {
  const { book } = entry
  const highlights = data.highlights.filter(item => item.bookId === entry.id)
    .sort((a, b) => (a.pageNumber ?? Infinity) - (b.pageNumber ?? Infinity) || a.createdAt.localeCompare(b.createdAt))
  const conversations = data.conversations.filter(item => item.bookId === entry.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const fields: [string, unknown][] = [
    ['Subtitle', book.subtitle],
    ['Authors', book.authors.join('; ')],
    ['Published', book.publication_year],
    ['Pages', book.page_count],
    ['ISBN', book.isbn],
    ['Genres', book.genres.join(', ')],
    ['Subjects', book.subjects.slice(0, 20).join(', ')],
    ['Status', statuses[entry.status]],
    ['Rating', entry.rating ? `${entry.rating}/5` : null],
    ['Started', entry.started_at],
    ['Finished', entry.status === 'finished' ? completion(entry) ?? 'date unknown' : null],
    ['Added', entry.created_at.slice(0, 10)],
    ['Id', entry.id],
  ]
  return [
    `# ${book.title}`,
    ...fields.filter(([, value]) => value !== null && value !== undefined && value !== '').map(([name, value]) => `${name}: ${value}`),
    book.description ? `\n## Description\n${book.description.trim()}` : '',
    `\n## Highlights (${highlights.length})`,
    ...(highlights.length ? highlights.map(item => highlightLine(item)) : ['None saved.']),
    `\n## Conversations with the reading companion (${conversations.length})`,
    ...(conversations.length
      ? conversations.map(item => `- ${item.title} (${item.updatedAt.slice(0, 10)}) · id ${item.id}`)
      : ['None.']),
  ].filter(line => line !== '').join('\n')
}

export function libraryStats({ entries }: LibraryData, year?: number) {
  const read = entries.filter(entry => entry.status === 'finished' && (year === undefined || entry.finished_year === year))
  const rated = read.filter(entry => entry.rating)
  const pages = read.reduce((total, entry) => total + (entry.book.page_count ?? 0), 0)
  const list = (rows: [string, number][], limit = 15) => rows.slice(0, limit).map(([name, n]) => `- ${name}: ${n}`)
  const lines = [
    year === undefined
      ? `Library: ${entries.length} books — ${statusNames.map(status => `${entries.filter(entry => entry.status === status).length} ${statuses[status]}`).join(', ')}.`
      : `Books read in ${year}: ${read.length}.`,
    `Pages read (where known): ${pages.toLocaleString('en-US')}.`,
    rated.length ? `Average rating: ${(rated.reduce((total, entry) => total + entry.rating!, 0) / rated.length).toFixed(2)}/5 across ${rated.length} rated books.` : 'No rated books.',
    rated.length ? `Ratings: ${[5, 4, 3, 2, 1].map(stars => `${stars}★ ${rated.filter(entry => wholeStars(entry.rating!) === stars).length}`).join(', ')}.` : '',
  ]
  if (year === undefined) {
    lines.push('\n## Books read by year', ...count(read, entry => [entry.finished_year ? String(entry.finished_year) : 'Year unknown'])
      .sort((a, b) => b[0].localeCompare(a[0])).map(([name, n]) => `- ${name}: ${n}`))
    const reading = entries.filter(entry => entry.status === 'reading')
    if (reading.length) lines.push('\n## Reading now', ...reading.map(bookLine))
  } else {
    lines.push('\n## Books', ...selectLibrary(read, undefined, 'finished').map(bookLine))
  }
  lines.push('\n## Most-read authors', ...list(count(read, entry => entry.book.authors)))
  const genres = count(read, entry => entry.book.genres)
  if (genres.length) lines.push('\n## Genres', ...list(genres))
  return lines.filter(line => line !== '').join('\n')
}

export function searchHighlights(data: LibraryData, { query, book_id, limit = 50 }: { query?: string; book_id?: string; limit?: number }) {
  const books = new Map(data.entries.map(entry => [entry.id, entry]))
  const found = data.highlights
    .filter(item => (!book_id || item.bookId === book_id) && (!query || matchesWords(query, item.text, item.chapter)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  if (!found.length) return 'No highlights match.'
  const heading = found.length > limit ? `${found.length} highlights match; showing the newest ${limit}.` : `${found.length} highlight${found.length === 1 ? '' : 's'} match.`
  return [heading, ...found.slice(0, limit).map(item => highlightLine(item, books.get(item.bookId)))].join('\n')
}

// The whole library as a compact outline, grouped by status and, for books read, by year.
export function libraryOutline({ entries }: LibraryData) {
  const line = (entry: Entry) => `- ${entry.book.title}${entry.book.authors.length ? ' — ' + entry.book.authors.join('; ') : ''}${entry.rating ? ` (${entry.rating}/5)` : ''}`
  const sections = [`# Reading library (${entries.length} books)`]
  for (const status of ['reading', 'finished', 'want'] as const) {
    const group = selectLibrary(entries.filter(entry => entry.status === status), undefined, status === 'finished' ? 'finished' : 'title')
    if (!group.length) continue
    sections.push(`\n## ${statuses[status]} (${group.length})`)
    if (status !== 'finished') { sections.push(...group.map(line)); continue }
    let year: string | undefined
    for (const entry of group) {
      const heading = entry.finished_year ? String(entry.finished_year) : 'Year unknown'
      if (heading !== year) sections.push(`\n### ${(year = heading)}`)
      sections.push(line(entry))
    }
  }
  return sections.join('\n')
}

const instructions = `Holster is the user's personal reading library. Each book has a status (To Read, Reading or Read), an optional
1–5 rating, completion dates, publisher metadata, saved highlights (passages) and conversations with Holster's reading
companion. Use search_library or library_stats to find books, then get_book with a book's id for its details,
highlights and conversations. When the user wants book recommendations or asks what to read next, always use
Holster's own method instead of recommending from memory: get_recommendation_brief, then rank_recommendations. The holster://library resource is the whole library as an outline. add_note saves text
to a book's Notebook, where it shows under Notes on the book's page; use it only when the user asks to save something,
and save what they asked for. Every other tool is read-only.`.replace(/\n/g, ' ')

// `method` is how recommendations are chosen: the one in use, or one of the two being tried beside it (see recommend-mcp.ts).
export function createLibraryServer(source: LibrarySource, { method = 'current' }: { method?: Method } = {}) {
  const server = new McpServer({ name: 'holster', title: 'Holster reading library', version: '0.1.0' }, { instructions })

  // Runs a tool against fresh (or briefly cached) data and turns errors into tool errors the model can read.
  const tool = <A>(run: (data: LibraryData, args: A) => string | Promise<string>) => async (args: A) => {
    try { return text(await run(await source.load(), args)) } catch (error) { return failure(error instanceof Error ? error.message : String(error)) }
  }

  server.registerTool('search_library', {
    title: 'Search library',
    description: 'Search and filter the books in the library. All filters are optional and combine; with none, lists the most recently added books. Returns one line per book with its id.',
    inputSchema: z.object({
      query: z.string().optional().describe('Words to find in the title, subtitle, authors, ISBN, genres or subjects.'),
      status: z.enum(statusNames).optional().describe('want = To Read, reading = Reading, finished = Read.'),
      author: z.string().optional().describe('Part of an author\'s name.'),
      genre: z.string().optional().describe('Part of a genre or subject, such as "history" or "science fiction".'),
      finished_year: z.number().int().optional().describe('Year the book was finished.'),
      rating: z.number().int().min(1).max(5).optional(),
      sort: z.enum(sortNames).optional().describe('added (default, newest first), finished (most recently read first), title, author, rating (highest first) or publication (newest first).'),
      limit: z.number().int().min(1).max(1000).optional().describe('Most books to list (default 50).'),
    }),
    annotations: readOnly,
  }, tool(searchLibrary))

  server.registerTool('get_book', {
    title: 'Get book',
    description: 'Everything Holster holds about one book: metadata, description, reading status, rating and dates, every saved highlight, and its reading-companion conversations. Give the id from search_library, or a title.',
    inputSchema: z.object({
      id: z.string().optional().describe('The book id from search_library.'),
      title: z.string().optional().describe('The book\'s title, used when no id is given.'),
    }),
    annotations: readOnly,
  }, tool((data, args: { id?: string; title?: string }) => {
    if (!args.id && !args.title) throw new Error('Give an id or a title.')
    const found = findBook(data.entries, args)
    if (found.length === 1) return describeBook(data, found[0])
    if (!found.length) return `No book in the library matches ${args.id ? `id ${args.id}` : `"${args.title}"`}.`
    return [`${found.length} books match; call get_book again with one of these ids:`, ...found.slice(0, 20).map(bookLine)].join('\n')
  }))

  server.registerTool('library_stats', {
    title: 'Reading statistics',
    description: 'Summarize reading: books by status, books read per year, pages read, ratings, most-read authors and genres, and what is being read now. Give a year to summarize just the books finished that year, with the list.',
    inputSchema: z.object({ year: z.number().int().optional().describe('Limit to books finished in this year.') }),
    annotations: readOnly,
  }, tool((data, { year }: { year?: number }) => libraryStats(data, year)))

  server.registerTool('search_highlights', {
    title: 'Search highlights',
    description: 'Search the passages the reader has saved as highlights, across all books or within one book. With no query, lists the newest.',
    inputSchema: z.object({
      query: z.string().optional().describe('Words to find in the passage or its chapter.'),
      book_id: z.string().optional().describe('Limit to one book, by its id from search_library.'),
      limit: z.number().int().min(1).max(500).optional().describe('Most highlights to list (default 50).'),
    }),
    annotations: readOnly,
  }, tool(searchHighlights))

  server.registerTool('get_conversation', {
    title: 'Get conversation',
    description: 'The transcript of a conversation the reader had with Holster\'s reading companion about a book. Conversation ids are listed by get_book.',
    inputSchema: z.object({ id: z.string().describe('The conversation id from get_book.') }),
    annotations: readOnly,
  }, tool(async (data, { id }: { id: string }) => {
    const conversation = data.conversations.find(item => item.id === id)
    if (!conversation) return `No conversation has id ${id}.`
    const book = data.entries.find(entry => entry.id === conversation.bookId)
    const messages = await source.messages(id)
    return [
      `# ${conversation.title}`,
      `About: ${book ? book.book.title : 'a book no longer in the library'} · started ${conversation.createdAt.slice(0, 10)}`,
      ...messages.map(message => `\n**${message.role === 'user' ? 'Reader' : 'Companion'}:** ${message.content.trim()}`),
    ].join('\n')
  }))

  server.registerTool('get_recommendation_brief', {
    title: 'Start recommendations',
    description: 'Start here whenever the user wants book recommendations or asks what to read next. Returns Holster\'s rules for choosing and what it knows about the reader. Choose candidates with them, then call rank_recommendations. Every argument is optional: fill in only what the user has said'
      + (method === 'guided' ? '. Call it before asking them anything: it may answer with a few questions to ask first.' : ', and don\'t quiz them first.'),
    inputSchema: method === 'guided' ? guidedBriefInput : method === 'steps' ? stepBriefInput : briefInput,
    annotations: readOnly,
  }, tool((_, args: Parameters<typeof recommendationBrief>[1]) => recommendationBrief(source, args, method)))

  server.registerTool('rank_recommendations', {
    title: 'Finish recommendations',
    description: 'The second step, after get_recommendation_brief. Give it the need behind what the user asked for, along with your candidates. Checks your candidates on Open Library, leaves out books the user has read, and returns the ones to recommend, in order. The user doesn\'t see the result: write the books out in your reply, before asking them anything. Can take up to a minute.',
    inputSchema: method === 'current' ? rankInput : stepRankInput,
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, tool((_, args: Parameters<typeof rankRecommendations>[1]) => rankRecommendations(source, args, method)))

  server.registerTool('add_note', {
    title: 'Add note',
    description: 'Save a note to a book in the library: it appears under Notes on the book\'s page in Holster, the same as a note written there. Use when the user asks to save or note something, such as an answer from this conversation or a passage. Give the book\'s id from search_library (or its title) and the note\'s text, in Markdown or plain text.',
    inputSchema: z.object({
      book_id: z.string().optional().describe('The book id from search_library.'),
      title: z.string().optional().describe('The book\'s title, used when no id is given.'),
      text: z.string().min(1).max(notebookLimits.text).describe('The note, as the user wants it saved.'),
      page: z.number().int().min(1).max(notebookLimits.page).optional().describe('The page it refers to, if any.'),
      chapter: z.string().max(notebookLimits.chapter).optional().describe('The chapter it refers to, if any.'),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, tool(async (data, args: { book_id?: string; title?: string; text: string; page?: number; chapter?: string }) => {
    if (!args.book_id && !args.title) throw new Error('Give the book\'s id or title.')
    const found = findBook(data.entries, { id: args.book_id, title: args.title })
    if (!found.length) throw new Error(`No book in the library matches ${args.book_id ? `id ${args.book_id}` : `"${args.title}"`}. Nothing was saved.`)
    if (found.length > 1) throw new Error([`${found.length} books match, so nothing was saved; call add_note again with one of these ids:`, ...found.slice(0, 20).map(bookLine)].join('\n'))
    const book = found[0]
    const note = await source.addNote({ bookId: book.id, text: args.text, pageNumber: args.page, chapter: args.chapter?.trim() || undefined })
    return `Saved a note to ${book.book.title}: "${note.title}". It's under Notes on the book's page in Holster.`
  }))

  server.registerResource('library', 'holster://library', {
    title: 'Reading library',
    description: 'Every book in the library, grouped by status and by year read, with ratings.',
    mimeType: 'text/markdown',
  }, async uri => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: libraryOutline(await source.load()) }] }))

  return server
}
