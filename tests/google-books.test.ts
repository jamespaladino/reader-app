// Google Books gap-filling, with a stand-in fetch: no request here reaches Google or Open Library.
import { describe, expect, it, vi } from 'vitest'
import { blankBook, type Metadata } from '../src/library'
import { coverUrl, enrichMetadata, isbnCandidates, openLibrarySources, plainText } from '../src/google-books'

const longText = 'A chess champion and martial artist reflects on the process of learning and performing under pressure, and what both taught him.'
const olCover = 'https://covers.openlibrary.org/b/id/123-L.jpg?default=false'
const book = (patch: Partial<Metadata> = {}): Metadata => ({
  ...blankBook, external_source: 'open_library', external_id: 'OL1W', title: 'The Art of Learning', authors: ['Josh Waitzkin'],
  isbn: '9780743277464', ...patch,
})
const volume = {
  title: 'The Art of Learning', subtitle: 'An Inner Journey to Optimal Performance', authors: ['Josh Waitzkin'],
  description: '<p>In his riveting new book, <b>The Art of Learning</b>, Waitzkin tells his remarkable story &amp; shares the principles.</p><p>Second&nbsp;paragraph.</p>',
  pageCount: 288, categories: ['Biography & Autobiography / Sports', 'Psychology'],
  imageLinks: { thumbnail: 'http://books.google.com/books/content?id=abc&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api' },
}

// Answers Google Books with `items` for the queries it's given, and Open Library cover checks with `cover`.
function fakeFetch(items: Record<string, unknown[]>, cover = 200) {
  return vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = new URL(String(input))
    if (url.host === 'covers.openlibrary.org') return new Response(null, { status: cover })
    return Response.json({ items: (items[url.searchParams.get('q') ?? ''] ?? []).map(volumeInfo => ({ volumeInfo })) })
  })
}
const queries = (fetch: ReturnType<typeof fakeFetch>) => fetch.mock.calls.map(([input]) => new URL(String(input)))
  .filter(url => url.host === 'www.googleapis.com').map(url => url.searchParams.get('q'))

describe('Google Books fallback', () => {
  it('asks nothing when Open Library already has everything', async () => {
    const complete = book({ description: longText, cover_url: olCover, page_count: 288, subjects: ['Chess'] })
    const fetch = fakeFetch({})
    expect(await enrichMetadata(complete, { fetch })).toBe(complete)
    expect(queries(fetch)).toEqual([])
  })

  it('fills only the gaps, cleaned up, and records where each value came from', async () => {
    const fetch = fakeFetch({ 'isbn:9780743277464': [volume] }, 404)
    const result = await enrichMetadata(openLibrarySources(book({ description: 'Short.', cover_url: olCover, page_count: 300, subjects: [] })), { fetch })
    expect(result.description).toBe('In his riveting new book, The Art of Learning, Waitzkin tells his remarkable story & shares the principles.\n\nSecond paragraph.')
    expect(result.cover_url).toBe('https://books.google.com/books/content?id=abc&printsec=frontcover&img=1&zoom=2&source=gbs_api')
    expect(result.page_count).toBe(300)
    expect(result.subjects).toEqual(['Biography', 'Autobiography', 'Sports', 'Psychology'])
    expect(result.genres).toEqual(['Biography', 'Psychology'])
    expect(result.metadata_sources).toMatchObject({ description: 'googlebooks', cover_url: 'googlebooks', page_count: 'openlibrary', subjects: 'googlebooks', genres: 'googlebooks' })
    expect(result.metadata_sources?.googlebooks_checked_at).toBeTruthy()
  })

  it('keeps an Open Library cover that exists', async () => {
    const fetch = fakeFetch({ 'isbn:9780743277464': [volume] }, 200)
    const result = await enrichMetadata(book({ cover_url: olCover }), { fetch })
    expect(result.cover_url).toBe(olCover)
    expect(result.description).toContain('riveting')
  })

  it('tries the ISBN-13, then the ISBN-10', async () => {
    expect(isbnCandidates('0743277465')).toEqual(['9780743277464', '0743277465'])
    expect(isbnCandidates('978-0-7432-7746-4')).toEqual(['9780743277464', '0743277465'])
    const fetch = fakeFetch({ 'isbn:0743277465': [volume] })
    const result = await enrichMetadata(book({ isbn: '0743277465' }), { fetch })
    expect(queries(fetch)).toEqual(['isbn:9780743277464', 'isbn:0743277465'])
    expect(result.page_count).toBe(288)
  })

  it('without an ISBN, accepts a title and author search only when both agree', async () => {
    const query = 'intitle:"The Art of Learning" inauthor:"Josh Waitzkin"'
    const agrees = await enrichMetadata(book({ isbn: null }), { fetch: fakeFetch({ [query]: [volume] }) })
    expect(agrees.page_count).toBe(288)
    const otherAuthor = await enrichMetadata(book({ isbn: null }), { fetch: fakeFetch({ [query]: [{ ...volume, authors: ['Someone Else'] }] }) })
    expect(otherAuthor.page_count).toBeNull()
    const otherTitle = await enrichMetadata(book({ isbn: null }), { fetch: fakeFetch({ [query]: [{ ...volume, title: 'The Art of War' }] }) })
    expect(otherTitle.page_count).toBeNull()
  })

  it('returns the book unchanged when Google Books fails', async () => {
    const original = book()
    const refused = vi.fn(async (input: RequestInfo | URL) => String(input).includes('googleapis')
      ? Response.json({ error: { message: 'Quota exceeded' } }, { status: 429 }) : new Response(null, { status: 404 }))
    expect(await enrichMetadata(original, { fetch: refused })).toBe(original)
    const offline = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    expect(await enrichMetadata(original, { fetch: offline })).toBe(original)
  })

  it('sends the API key when there is one', async () => {
    const fetch = fakeFetch({})
    await enrichMetadata(book(), { fetch, key: 'secret' })
    expect(fetch.mock.calls.some(([input]) => new URL(String(input)).searchParams.get('key') === 'secret')).toBe(true)
  })

  it('cleans up Google text and covers', () => {
    expect(plainText('One<br>Two &#8220;quoted&#8221; &amp; <i>more</i>')).toBe('One\nTwo “quoted” & more')
    expect(coverUrl({ smallThumbnail: 'http://books.google.com/x?id=1&zoom=5' })).toBe('https://books.google.com/x?id=1&zoom=2')
    expect(coverUrl(undefined)).toBeNull()
  })
})
