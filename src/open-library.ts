import { authorMatches, blankBook, normalize, type Metadata } from './library.ts'

type Document = {
  key: string; title: string; subtitle?: string; author_name?: string[]; first_publish_year?: number
  cover_i?: number; isbn?: string[]; edition_key?: string[]; number_of_pages_median?: number; edition_count?: number
  author_alternative_name?: string[]; editions?: { docs?: { title?: string }[] }
}
type Work = { description?: string | { value?: string }; subjects?: string[]; covers?: number[] }
type Edition = {
  key?: string; title?: string; subtitle?: string; number_of_pages?: number; isbn_13?: string[]; isbn_10?: string[]
  works?: { key: string }[]; authors?: { key: string }[]; covers?: number[]; publish_date?: string
}
// `also` holds the title of the edition the search found and the author's other names: Open Library files Crime and
// Punishment under its Russian title and author.
export type Result = { book: Metadata; edition?: string; editions?: number; also?: { title?: string; authors: string[] } }

const origin = 'https://openlibrary.org'
const fields = 'key,title,subtitle,author_name,first_publish_year,cover_i,isbn,edition_key,number_of_pages_median,edition_count'
const otherNames = ',author_alternative_name,editions,editions.title'
const searches = new Map<string, Result[]>()
const details = new Map<string, Metadata>()

function cache<T>(map: Map<string, T>, key: string, value: T) {
  if (map.size >= 150) map.delete(map.keys().next().value!)
  map.set(key, value)
  return value
}

async function get<T>(path: string, signal?: AbortSignal): Promise<T>
async function get<T>(path: string, signal: AbortSignal | undefined, allowMissing: true): Promise<T | null>
async function get<T>(path: string, signal?: AbortSignal, allowMissing = false): Promise<T | null> {
  const timeout = AbortSignal.timeout(12000)
  const abort = signal ? AbortSignal.any([signal, timeout]) : timeout
  const response = await fetch(origin + path, { signal: abort })
  if (allowMissing && response.status === 404) return null
  if (!response.ok) throw new Error('Open Library is temporarily unavailable. Try again in a moment.')
  return response.json() as Promise<T>
}

export async function searchBooks(query: string, signal?: AbortSignal, withOtherNames = false): Promise<Result[]> {
  const input = query.trim().replace(/\s+/g, ' ')
  const isbnInput = input.replace(/^ISBN(?:-1[03])?\s*:?\s*/i, '').replace(/[\s-]/g, '').toUpperCase()
  const isbn = /^(?:\d{9}[\dX]|\d{13})$/.test(isbnInput) ? isbnInput : null
  const key = (isbn ?? input.toLowerCase()) + (withOtherNames ? '|names' : '')
  const existing = searches.get(key)
  if (existing) return existing
  const params = new URLSearchParams({ fields: fields + (withOtherNames ? otherNames : ''), limit: withOtherNames ? '8' : '12', q: isbn ? 'isbn:' + isbn : input })
  const data = await get<{ docs: Document[] }>('/search.json?' + params, signal)
  const results = resultsFrom(data.docs, isbn)
  if (isbn && !results.length) {
    const result = await lookupIsbn(isbn, signal)
    if (result) results.push(result)
  }
  return results.length ? cache(searches, key, results) : results
}

function resultsFrom(docs: Document[] = [], isbn: string | null = null): Result[] {
  return docs.filter(doc => doc.key && doc.title).map(doc => ({
    book: { ...blankBook, external_source: 'open_library', external_id: doc.key.split('/').at(-1) ?? null,
      title: doc.title, subtitle: doc.subtitle ?? null, authors: [...new Set(doc.author_name ?? [])], publication_year: doc.first_publish_year ?? null,
      isbn: isbn ?? doc.isbn?.[0] ?? null, page_count: doc.number_of_pages_median ?? null,
      cover_url: doc.cover_i ? cover(doc.cover_i) : null },
    edition: isbn ? undefined : doc.edition_key?.[0],
    editions: doc.edition_count,
    ...((doc.editions || doc.author_alternative_name) && { also: { title: doc.editions?.docs?.[0]?.title?.trim(), authors: doc.author_alternative_name ?? [] } }),
  }))
}

// One search for several books: their ISBNs, or titles and first authors' surnames, joined with OR. Open Library allows about
// one request a second, so this is how a long import list gets its covers quickly. Keep batches small: a popular title
// brings many results and can push a rarer book out of the 100 returned, and that book then needs its own search.
export const batchSize = 6
const phrase = (text: string) => '"' + text.replace(/["\\]/g, ' ').replace(/\s+/g, ' ').trim() + '"'
function clause(book: Metadata) {
  // An ISBN (from a Goodreads or StoryGraph export) finds the exact book; the title and author still have to agree.
  if (book.isbn) return 'isbn:' + book.isbn
  const title = phrase(book.title.split(/[:(\[]| - | — /)[0])
  const author = book.authors[0]?.split(',')[0].split(/\s+/).filter(word => /\p{L}{2}/u.test(word)).at(-1)
  return author ? '(title:' + title + ' AND author:' + phrase(author) + ')' : 'title:' + title
}

export async function searchMany(books: Metadata[], signal?: AbortSignal): Promise<Result[]> {
  const usable = books.filter(book => /[\p{L}\p{N}]/u.test(book.title))
  if (!usable.length) return []
  const params = new URLSearchParams({ fields, limit: '100', q: usable.map(clause).join(' OR ') })
  return resultsFrom((await get<{ docs: Document[] }>('/search.json?' + params, signal)).docs)
}

async function lookupIsbn(isbn: string, signal?: AbortSignal): Promise<Result | undefined> {
  const edition = await get<Edition>('/isbn/' + isbn + '.json', signal, true)
  if (!edition?.title) return
  const authors = await Promise.allSettled((edition.authors ?? [])
    .filter(({ key }) => /^\/authors\/OL\d+A$/.test(key))
    .map(({ key }) => get<AuthorRecord>(key + '.json', signal)))
  signal?.throwIfAborted()
  const coverId = edition.covers?.find(id => id > 0)
  const year = edition.publish_date?.match(/\b\d{4}\b/)?.[0]
  return {
    edition: edition.key?.split('/').at(-1),
    book: {
      ...blankBook, external_source: 'open_library', external_id: edition.works?.[0]?.key.split('/').at(-1) ?? null,
      title: edition.title, subtitle: edition.subtitle ?? null, isbn, page_count: edition.number_of_pages ?? null,
      authors: authors.flatMap(author => author.status === 'fulfilled' && author.value.name ? [author.value.name] : []),
      publication_year: year ? Number(year) : null, cover_url: coverId ? cover(coverId) : null,
    },
  }
}

function cover(id: number) {
  return 'https://covers.openlibrary.org/b/id/' + id + '-L.jpg?default=false'
}

export async function bookDetails(result: Result, signal?: AbortSignal): Promise<Metadata> {
  const { book, edition } = result
  if (!book.external_id) return book
  const key = [book.external_id, edition, book.isbn, book.title].join(':')
  const existing = details.get(key)
  if (existing) return existing
  const [workResponse, editionResponse] = await Promise.allSettled([
    get<Work>('/works/' + encodeURIComponent(book.external_id) + '.json', signal),
    edition ? get<Edition>('/books/' + encodeURIComponent(edition) + '.json', signal) : Promise.resolve(undefined),
  ])
  if (workResponse.status === 'rejected') throw workResponse.reason
  const work = workResponse.value
  const editionData = editionResponse.status === 'fulfilled' ? editionResponse.value : undefined
  const subjects = [...new Set(work.subjects ?? [])]
  const genres = genresFrom(subjects)
  const coverId = work.covers?.find(id => id > 0)
  return cache(details, key, { ...book, description: typeof work.description === 'string' ? work.description : work.description?.value ?? null,
    subjects, genres, cover_url: book.cover_url ?? (coverId ? cover(coverId) : null),
    page_count: editionData?.number_of_pages || book.page_count,
    isbn: editionData?.isbn_13?.[0] ?? editionData?.isbn_10?.[0] ?? book.isbn })
}

export function genresFrom(subjects: string[]) {
  return subjects.filter(subject => /^(?:fiction|history|biography|poetry|philosophy|fantasy|science fiction|psychology|memoir|drama|mystery|romance|essays|travel|science|classics|literature)$/i.test(subject))
}

// Matching picks the best search result automatically; the reader can change it during review.
// Only a low-confidence best result (weak title similarity, or a different author) is left unpicked.
const stopWords = new Set(['a', 'an', 'the', 'of', 'and', 'in', 'on', 'to', 'for', 'with', 'or', 'at', 'by', 'from'])
const titleWords = (title: string) => new Set(title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .split(/[^\p{L}\p{N}]+/u).filter(word => word && !stopWords.has(word)))
const mainTitle = (title: string) => normalize(title.split(/[:(\[]| - | — /)[0])

// Leading articles don't distinguish titles ("presentation of self…" is "The Presentation of Self…").
const withoutArticle = (title: string) => title.trim().replace(/^(?:the|a|an)\s+/i, '')

export function titleSimilarity(wanted: string, found: string) {
  wanted = withoutArticle(wanted); found = withoutArticle(found)
  const a = normalize(wanted), b = normalize(found)
  if (!a || !b) return 0
  if (a === b) return 1
  if (mainTitle(wanted) === mainTitle(found) && mainTitle(wanted).length >= 4) return 0.9   // subtitle differs or is missing
  if (a.length >= 6 && b.startsWith(a)) return 0.85   // the result adds to the title, like an untagged subtitle
  if (b.length >= 6 && a.startsWith(b)) return 0.7    // the result cuts the title short; likely a different or truncated record
  const left = titleWords(wanted), right = titleWords(found)
  const shared = [...left].filter(word => right.has(word)).length
  const union = new Set([...left, ...right]).size
  return union ? 0.8 * shared / union : 0
}

// null when the book has no author to compare.
function authorSimilarity(wanted: string[], found: string[]) {
  if (!wanted.length) return null
  if (!found.length) return 0.4
  return wanted.some(author => found.some(other => authorMatches(author, other))) ? 1 : 0
}

export function scoreMatch(book: Metadata, result: Result) {
  const title = titleSimilarity(book.title, result.book.title)
  const author = authorSimilarity(book.authors, result.book.authors)
  const score = author === null ? title * 0.9 : title * 0.6 + author * 0.4
  const confident = author === null ? title >= 0.9 : author >= 1 && title >= 0.6
  return { score, confident }
}

export function bestMatch(book: Metadata, results: Result[]) {
  const ranked = results.map((result, index) => ({ result, index, ...scoreMatch(book, result) }))
    .filter(candidate => candidate.confident)
    // Equal scores: the work with the most editions is usually the one meant, then one with a cover, then search order.
    .sort((a, b) => b.score - a.score || (b.result.editions ?? 0) - (a.result.editions ?? 0) ||
      Number(!!b.result.book.cover_url) - Number(!!a.result.book.cover_url) || a.index - b.index)
  return ranked[0]?.result
}

// Pasted lists are rougher than the books bestMatch expects: "Dune - Herbert", "Frank Herbert - Dune", "Lt. Col. Dave
// Grossman", "The Great Gatsbey". So where bestMatch finds nothing, the pasted words are compared with the result's title
// and authors together, wherever each one was written.
const ignoredWords = new Set(['a', 'an', 'the', 'and', 'by'])
const honorifics = new Set(['dr', 'prof', 'professor', 'sir', 'lt', 'col', 'gen', 'capt', 'maj', 'sgt', 'rev', 'mr', 'mrs', 'ms', 'phd', 'md', 'jr', 'sr'])
// Years, ratings and formats noted beside a book: "(1965)", "4/5", "[audiobook]".
const withoutNotes = (text: string) => text.replace(/[([](?:\d{4}|audio ?book|e-?book|kindle|hardcover|paperback)[)\]]/gi, ' ')
  .replace(/\b\d(?:\.\d)?\/(?:5|10)(?!\d)/g, ' ').replace(/\s+/g, ' ').trim()
const words = (text: string) => text.replace(/\bf\*+c?k/gi, 'fuck').replace(/\bsh\*+t/gi, 'shit').normalize('NFKD').replace(/[\p{M}'’]/gu, '').toLowerCase()
  .split(/[^\p{L}\p{N}]+/u).filter(word => word && !ignoredWords.has(word))
const nameWords = (name: string) => words(name).filter(word => !honorifics.has(word))

function withinEdits(a: string, b: string, limit: number) {
  if (Math.abs(a.length - b.length) > limit) return false
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length] <= limit
}
// The same word, allowing a typo in a longer one. Numbers have to be exact: they tell volumes apart.
function sameWord(a: string, b: string) {
  if (a === b) return true
  const length = Math.min(a.length, b.length)
  return length >= 5 && !/\d/.test(a + b) && withinEdits(a, b, length >= 10 ? 2 : 1)
}
const includesWord = (list: string[], word: string) => list.some(other => sameWord(other, word))
// Numbers, single letters and Roman numerals ("Henry V") are never let through as a stray word.
const distinguishing = (word: string) => /\d/.test(word) || word.length === 1 || /^[ivx]+$/.test(word)

// The same surname, and the same first initial where both names have one.
function sameAuthor(pasted: string, found: string) {
  const a = nameWords(pasted), b = nameWords(found)
  if (!a.length || !b.length || !sameWord(a.at(-1)!, b.at(-1)!)) return false
  return a.length === 1 || b.length === 1 || a[0][0] === b[0][0]
}

// Whether a pasted book is this title by these authors, reading its words wherever they were written.
function explains(book: Metadata, foundTitle: string, subtitle: string | null, foundAuthors: string[]) {
  const title = words(withoutNotes(book.title)), authors = book.authors.flatMap(author => nameWords(withoutNotes(author)))
  const pasted = [...title, ...authors]
  const main = words(foundTitle.split(/[:(\[]| - | — /)[0])
  if (!title.length || !main.length || !main.every(word => includesWord(pasted, word))) return false
  const names = foundAuthors.map(nameWords)
  // A book named after its author ("Homer") has to be the title that was pasted, not just the author.
  if (main.every(word => includesWord(names.flat(), word)) && !title.every(word => includesWord(main, word))) return false
  const initials = names.flatMap(name => {
    const letters = name.filter(word => word.length === 1)
    return [...letters, letters.join(''), ...name.slice(0, -1).map(word => word[0])]
  })
  const known = [...words(foundTitle + ' ' + (subtitle ?? '')), ...names.flat()]
  const explained = (word: string) => includesWord(known, word) || (initials.includes(word) && !title.includes(word))
  // Every word is accounted for, or the title and an author agree and only other authors differ.
  return pasted.every(explained) || (title.every(explained) &&
    book.authors.some(author => foundAuthors.some(other => sameAuthor(withoutNotes(author), other))))
}

// The commonest spelling among an author's other names ("Haruki Murakami", not "Kharuki"), with the pasted surname if possible.
function usualName(names: string[], pasted: string[]) {
  const written = names.filter(name => /^\p{Lu}\p{Ll}+(?: \p{Lu}[\p{L}.]*)* \p{Lu}\p{Ll}+$/u.test(name))
  const surname = written.filter(name => pasted.some(author => nameWords(author).at(-1) === nameWords(name).at(-1)))
  const spellings = names.map(normalize)
  const alike = (name: string) => spellings.reduce((sum, other) => sum + (other === name ? 100 : withinEdits(name, other, 2) ? 1 : 0), 0)
  return (surname.length ? surname : written).map(name => ({ name, count: alike(normalize(name)) })).sort((a, b) => b.count - a.count)[0]?.name
}

const latin = (text: string) => /\p{Script=Latin}/u.test(text)
// The result under the names the reader knows: the edition's title where the work's is another one, and the author in
// the alphabet they pasted.
function underPastedNames(book: Metadata, result: Result): Result {
  const { also, book: found } = result
  if (!also) return result
  const authors = [...found.authors, ...also.authors]
  const title = also.title && !explains(book, found.title, found.subtitle, authors) &&
    (explains(book, also.title, null, authors) || (latin(book.title) && !latin(found.title) && latin(also.title))) ? also.title : found.title
  const names = found.authors.map((name, index) => {
    if (latin(name) || !latin(book.title) || index > 0) return name
    const pasted = book.authors.find(author => nameWords(author).length > 1 && also.authors.some(other => sameAuthor(author, other)))
    return pasted ?? usualName(also.authors, book.authors) ?? name
  })
  return { ...result, book: { ...found, title, authors: names } }
}

export function pastedMatch(book: Metadata, results: Result[]) {
  // A volume's number has to be in the result: "The Dark Tower II" isn't "The Dark Tower". Series notes in brackets don't count.
  const volume = words(book.title.split(/[:(\[]/)[0]).filter(distinguishing)
  const possible = results.filter(({ book: found, also }) => {
    const known = words([found.title, found.subtitle, also?.title, ...found.authors, ...(also?.authors ?? [])].filter(Boolean).join(' '))
    return volume.every(word => known.includes(word))
  })
  // The work with the most editions is the one meant, rather than a study guide or a duplicate record of the same name.
  const match = possible.filter(({ book: found, also }) => {
    const authors = [...found.authors, ...(also?.authors ?? [])]
    return explains(book, found.title, found.subtitle, authors) || (!!also?.title && explains(book, also.title, null, authors))
  }).sort((a, b) => (b.editions ?? 0) - (a.editions ?? 0))[0] ?? bestMatch(book, possible)
  // With no author to go by, a rare namesake of a far better-known first result is left for the reader: a poster book
  // called Harry Potter and the Sorcerer's Stone, where Open Library has the novel as the Philosopher's Stone.
  const known = results[0]?.editions ?? 0
  if (match && !book.authors.length && known >= 50 && known > (match.editions ?? 0) * 20) return
  return match && underPastedNames(book, match)
}

// A shared search returns neither edition titles nor other names, so only a widely published match is taken from it. A
// rarer one may be a duplicate of a better-known work, and gets a search of its own. An ISBN already names the book.
export function pastedBatchMatch(book: Metadata, results: Result[]) {
  if (book.isbn) return bestMatch(book, results)
  const match = pastedMatch(book, results)
  return match && (match.editions ?? 0) >= 10 ? match : undefined
}

export const searchText = (book: Metadata) => withoutNotes([book.title, book.authors[0]].filter(Boolean).join(' ')) || book.title

// The search part of matching, for a book a batch search missed: its title and first author, then its title alone.
export async function findMatch(book: Metadata, signal?: AbortSignal): Promise<{ match?: Result; message: string }> {
  const { match, results } = await search(book, [book.title, book.authors[0]].filter(Boolean).join(' '), bestMatch, signal)
  return match ? { match, message: 'Matched' } : { message: results.length ? 'Review suggested' : 'No match found' }
}

// The same for a pasted book. Without a match, `guess` is the first result, for the reader to confirm.
export async function findPastedMatch(book: Metadata, signal?: AbortSignal): Promise<{ match?: Result; guess?: Result; message: string }> {
  const { match, results } = await search(book, searchText(book), pastedMatch, signal, true)
  return match ? { match, message: 'Matched' }
    : { guess: results[0] && underPastedNames(book, results[0]), message: results.length ? 'Review suggested' : 'No match found' }
}

async function search(book: Metadata, query: string, pick: (book: Metadata, results: Result[]) => Result | undefined, signal?: AbortSignal, withOtherNames = false) {
  let results = await searchBooks(query, signal, withOtherNames)
  let match = pick(book, results)
  if (!match && book.authors.length) {
    const titleResults = await searchBooks(book.title, signal, withOtherNames)
    match = pick(book, titleResults)
    results = results.length ? results : titleResults
  }
  return { match, results }
}

export async function matchBookMetadata(book: Metadata, signal?: AbortSignal, onDetails?: () => void) {
  if (book.external_source === 'open_library' && book.external_id) {
    onDetails?.()
    return { book: await bookDetails({ book }, signal), message: 'Matched' }
  }
  const query = [book.title, book.authors[0]].filter(Boolean).join(' ')
  let results = await searchBooks(query, signal)
  let match = bestMatch(book, results)
  if (!match && book.authors.length) {
    const titleResults = await searchBooks(book.title, signal)
    match = bestMatch(book, titleResults)
    results = results.length ? results : titleResults
  }
  if (!match) return { message: results.length ? 'Review suggested' : 'No match found' }
  onDetails?.()
  const details = await bookDetails(match, signal).catch(() => match.book)
  signal?.throwIfAborted()
  return { book: details, message: 'Matched' }
}

export function needsBookMetadata(book: Metadata) {
  return !book.cover_url || !book.description || !book.external_id
}

export function fillBookMetadata(original: Metadata, found: Metadata): Metadata {
  return {
    title: original.title,
    authors: original.authors.length ? original.authors : found.authors,
    external_source: original.external_source ?? found.external_source,
    external_id: original.external_id ?? found.external_id,
    subtitle: original.subtitle ?? found.subtitle,
    description: original.description ?? found.description,
    cover_url: original.cover_url ?? found.cover_url,
    publication_year: original.publication_year ?? found.publication_year,
    isbn: original.isbn ?? found.isbn,
    page_count: original.page_count ?? found.page_count,
    genres: original.genres.length ? original.genres : found.genres,
    subjects: original.subjects.length ? original.subjects : found.subjects,
  }
}

type AuthorRecord = { name?: string; alternate_names?: string[]; gender?: string; nationality?: string }
const authorDetails = new Map<string, AuthorRecord>()
const workAuthors = new Map<string, string[]>()

export async function lookupBookAuthor(book: Metadata, name: string) {
  if (book.external_source !== 'open_library' || !book.external_id)
    throw new Error('Link this book to Open Library from its edit form first.')
  const work = book.external_id
  let ids = workAuthors.get(work)
  if (!ids) {
    const result = await get<{ authors?: { author?: { key?: string } }[] }>('/works/' + encodeURIComponent(work) + '.json')
    ids = cache(workAuthors, work, [...new Set((result.authors ?? []).flatMap(({ author }) => {
      const id = author?.key
      return id && /^\/authors\/OL\d+A$/.test(id) ? [id] : []
    }))])
  }
  if (ids.length > 12) throw new Error('This work has too many contributors for a reliable match. Enter the author details manually.')
  const matches: { name: string; source: string; gender?: string; nationality?: string }[] = []
  for (const id of ids) {
    const author = authorDetails.get(id) ?? cache(authorDetails, id, await get<AuthorRecord>(id + '.json'))
    if (![author.name, ...(author.alternate_names ?? [])].some(value => value && normalize(value) === normalize(name))) continue
    const explicit = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined
    matches.push({ name: author.name ?? name, source: origin + id, gender: explicit(author.gender), nationality: explicit(author.nationality) })
  }
  if (matches.length !== 1) throw new Error('Open Library did not return a unique author for this book. You can enter details manually.')
  return matches[0]
}
