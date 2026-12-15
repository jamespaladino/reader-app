// Google Books, used only to fill gaps Open Library leaves: a missing or very short description, a missing cover,
// page count or subjects. Open Library's values always win when present. Every failure (no network, no key and the
// shared keyless quota spent, no match) returns the book unchanged, so adding a book never depends on Google.
// Runs in the browser (when a book is added) and in Node (scripts/backfill-metadata.ts), so it imports with .ts.
import { authorMatches, type Metadata, type MetadataSources, type SourcedField } from './library.ts'
import { genresFrom, titleSimilarity } from './open-library.ts'

type Volume = {
  title?: string; subtitle?: string; authors?: string[]; description?: string; pageCount?: number; categories?: string[]
  imageLinks?: { thumbnail?: string; smallThumbnail?: string }
}
// `noCover`: whether the book lacks a cover, when the caller has already checked.
export type EnrichOptions = { signal?: AbortSignal; fetch?: typeof fetch; key?: string; noCover?: boolean }

const api = 'https://www.googleapis.com/books/v1/volumes'
// A description shorter than this is usually a tagline or a stub, not a description.
export const shortDescription = 100
const envKey = () => import.meta.env?.VITE_GOOGLE_BOOKS_API_KEY as string | undefined

const timeout = (signal: AbortSignal | undefined, ms: number) => signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms)

export function isbnCandidates(isbn: string | null) {
  const digits = (isbn ?? '').replace(/[^0-9Xx]/g, '').toUpperCase()
  if (digits.length === 13) {
    if (!digits.startsWith('978')) return [digits]
    const body = digits.slice(3, 12)
    const sum = [...body].reduce((total, n, i) => total + Number(n) * (10 - i), 0)
    const check = (11 - sum % 11) % 11
    return [digits, body + (check === 10 ? 'X' : String(check))]
  }
  if (digits.length === 10) {
    const body = '978' + digits.slice(0, 9)
    const sum = [...body].reduce((total, n, i) => total + Number(n) * (i % 2 ? 3 : 1), 0)
    return [body + ((10 - sum % 10) % 10), digits]
  }
  return []
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' }

// Google descriptions carry light HTML (<p>, <br>, <b>, <i>): keep the paragraphs, drop the tags.
export function plainText(html: string) {
  return html
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p\s*>|<\/li\s*>/gi, '\n\n').replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, code: string) => code[0] === '#'
      ? String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)))
      : entities[code.toLowerCase()] ?? match)
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

// Google's thumbnails come over http, with a page-curl effect, at the smallest size.
export function coverUrl(links: Volume['imageLinks']) {
  const link = links?.thumbnail ?? links?.smallThumbnail
  if (!link) return null
  const url = new URL(link.replace(/^http:/, 'https:'))
  url.searchParams.delete('edge')
  url.searchParams.set('zoom', '2')
  return url.href
}

// Open Library cover URLs carry ?default=false, so a book without a cover answers 404 instead of a blank image.
export async function coverMissing(url: string | null, { signal, fetch: fetcher = fetch }: EnrichOptions = {}) {
  if (!url) return true
  if (!url.includes('covers.openlibrary.org')) return false
  const checked = new URL(url)
  checked.searchParams.set('default', 'false')
  try { return (await fetcher(checked.href, { method: 'HEAD', signal: timeout(signal, 8000) })).status === 404 }
  catch { return false }
}

async function volumes(query: string, { signal, fetch: fetcher = fetch, key = envKey() }: EnrichOptions) {
  const params = new URLSearchParams({ q: query, maxResults: '5', printType: 'books' })
  if (key) params.set('key', key)
  const response = await fetcher(api + '?' + params, { signal: timeout(signal, 8000) })
  if (!response.ok) throw new Error('Google Books answered ' + response.status)
  const data = await response.json() as { items?: { volumeInfo?: Volume }[] }
  return (data.items ?? []).flatMap(item => item.volumeInfo ? [item.volumeInfo] : [])
}

// By ISBN-13, then ISBN-10. Without an ISBN, by title and author, accepted only when both closely agree.
export async function findVolume(book: Metadata, options: EnrichOptions = {}) {
  const isbns = isbnCandidates(book.isbn)
  for (const isbn of isbns) {
    const [volume] = await volumes('isbn:' + isbn, options)
    if (volume) return volume
  }
  if (isbns.length || !book.title.trim() || !book.authors.length) return undefined
  const found = await volumes(`intitle:"${book.title.trim()}" inauthor:"${book.authors[0]}"`, options)
  return found.find(volume => volume.title && titleSimilarity(book.title, volume.title) >= 0.9 &&
    (volume.authors ?? []).some(author => book.authors.some(wanted => authorMatches(wanted, author))))
}

export function gaps(book: Metadata, noCover: boolean) {
  return {
    description: (book.description?.trim().length ?? 0) < shortDescription,
    cover_url: noCover,
    page_count: !book.page_count,
    subjects: !book.subjects.length,
  }
}

// Fills only the gaps, recording that each filled value came from Google Books.
export function fillFromVolume(book: Metadata, volume: Volume, noCover: boolean, checkedAt = new Date().toISOString()): Metadata {
  const missing = gaps(book, noCover)
  const sources: MetadataSources = { ...book.metadata_sources, googlebooks_checked_at: checkedAt }
  const filled: Partial<Metadata> = {}
  const use = <K extends SourcedField>(field: K, value: Metadata[K]) => { filled[field] = value; sources[field] = 'googlebooks' }
  const description = volume.description ? plainText(volume.description) : ''
  if (missing.description && description.length > (book.description?.trim().length ?? 0)) use('description', description)
  const cover = coverUrl(volume.imageLinks)
  if (missing.cover_url && cover) use('cover_url', cover)
  if (missing.page_count && volume.pageCount && volume.pageCount > 0) use('page_count', volume.pageCount)
  // Google categories look like "Fiction / Science Fiction / General".
  const subjects = [...new Set((volume.categories ?? []).flatMap(category => category.split(/\s+[/&]\s+/)).map(part => part.trim())
    .filter(part => part && !/^general$/i.test(part)))]
  if (missing.subjects && subjects.length) {
    use('subjects', subjects)
    if (!book.genres.length && genresFrom(subjects).length) use('genres', genresFrom(subjects))
  }
  return { ...book, ...filled, metadata_sources: sources }
}

// Marks the values a book already has as Open Library's, when that's where the book came from.
export function openLibrarySources(book: Metadata): Metadata {
  if (book.external_source !== 'open_library') return book
  const sources: MetadataSources = { ...book.metadata_sources }
  const present: Record<SourcedField, boolean> = {
    description: !!book.description, cover_url: !!book.cover_url, page_count: !!book.page_count,
    subjects: book.subjects.length > 0, genres: book.genres.length > 0,
  }
  for (const field of Object.keys(present) as SourcedField[]) if (present[field]) sources[field] ??= 'openlibrary'
  return { ...book, metadata_sources: sources }
}

// The book with Google's values in its gaps. Asks Google only when there is a gap, and never throws.
export async function enrichMetadata(book: Metadata, options: EnrichOptions = {}): Promise<Metadata> {
  try {
    const noCover = options.noCover ?? (book.metadata_sources?.cover_url === 'googlebooks' ? false : await coverMissing(book.cover_url, options))
    if (!Object.values(gaps(book, noCover)).some(Boolean)) return book
    const volume = await findVolume(book, options)
    if (!volume) return { ...book, metadata_sources: { ...book.metadata_sources, googlebooks_checked_at: new Date().toISOString() } }
    return fillFromVolume(book, volume, noCover)
  } catch {
    return book
  }
}
