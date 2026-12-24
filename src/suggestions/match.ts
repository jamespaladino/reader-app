// Finds recommended books on Open Library. Shared by the page and the MCP server, so keep it free of browser- or Node-only code.
import { normalize, type Metadata } from '../library.ts'
import { batchSize, bestMatch, findMatch, searchMany } from '../open-library.ts'

export const workIdPattern = /^OL\d+W$/
export function linkedWorkId(book: Metadata) {
  return book.external_source === 'open_library' && workIdPattern.test(book.external_id ?? '') ? book.external_id : null
}

// By title and author rather than by entry, so a corrected book is looked up again.
export const matchKey = ({ title, authors }: Metadata) => [title, ...authors].map(normalize).join('|')

// Open Library allows about one request a second, so each search waits for its turn.
let nextSearch = 0
async function turn() {
  const now = Date.now(), at = Math.max(now, nextSearch)
  nextSearch = at + 1000
  if (at > now) await new Promise(resolve => setTimeout(resolve, at - now))
}

// Finds each book on Open Library: shared searches first, then one of its own for any they missed, until `enough` are
// found.
export async function findBooks(books: Metadata[], enough = books.length) {
  const found: (Metadata | undefined)[] = Array(books.length).fill(undefined)
  const count = () => found.filter(Boolean).length
  const accept = (book: Metadata | undefined) => book && linkedWorkId(book) ? book : undefined
  for (let start = 0; start < books.length; start += batchSize) {
    await turn()
    const batch = books.slice(start, start + batchSize)
    const results = await searchMany(batch)
    batch.forEach((book, index) => { found[start + index] = accept(bestMatch(book, results)?.book) })
  }
  for (const [index, book] of books.entries()) {
    if (count() >= enough) break
    if (found[index]) continue
    await turn()
    found[index] = accept((await findMatch(book)).match?.book)
  }
  return found
}

// Open Library's capitals and accents vary ("wind, sand and stars"), so where only those differ, the suggestion's are kept.
export function tidyNames(book: Metadata, { title, author }: { title: string; author: string }): Metadata {
  const tidy = (found: string, suggested: string) => normalize(found) === normalize(suggested) ? suggested : found
  return { ...book, title: tidy(book.title, title), authors: book.authors.map(name => tidy(name, author)) }
}

// Enough for the five showing and a few replacements without a slow search for every book the first pass missed.
export const enoughCandidates = 10
