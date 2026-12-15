// One-off: fills missing or very short descriptions and missing covers from Google Books for books already in the
// library, using the same gap-filling as adding a book (src/google-books.ts). Signs in with the session saved by
// `npm run mcp:login`, and sends at most one request a second.
//   npm run metadata:backfill                 fill and save
//   npm run metadata:backfill -- --dry-run    show what would change, save nothing
//   npm run metadata:backfill -- --limit 20   stop after 20 books
//   npm run metadata:backfill -- --force      also ask again about books Google Books was already asked about
import { createClientWithSession } from '../server/library-data.ts'
import { coverMissing, enrichMetadata, shortDescription } from '../src/google-books.ts'
import type { Book, SourcedField } from '../src/library.ts'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const force = args.includes('--force')
const limitAt = args.indexOf('--limit')
const limit = limitAt >= 0 ? Number(args[limitAt + 1]) : Infinity

// Every request waits until a second has passed since the previous one.
let last = 0
const paced: typeof fetch = async (input, init) => {
  const wait = last + 1000 - Date.now()
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
  last = Date.now()
  return fetch(input, init)
}

const client = await createClientWithSession()
const { data: session } = await client.auth.getSession()
if (!session.session) {
  console.error('Not signed in. Run `npm run mcp:login` first.')
  process.exit(1)
}
const key = process.env.VITE_GOOGLE_BOOKS_API_KEY || undefined
if (!key) console.log('No VITE_GOOGLE_BOOKS_API_KEY: using keyless requests, which Google often refuses once a shared daily quota is spent.')

const books: Book[] = []
for (let offset = 0; ; offset += 500) {
  const { data, error } = await client.from('books').select('*').order('id').range(offset, offset + 499)
  if (error) throw new Error(error.message)
  books.push(...data as Book[])
  if (data.length < 500) break
}

const fields: SourcedField[] = ['description', 'cover_url', 'page_count', 'subjects', 'genres']
const labels: Record<SourcedField, string> = { description: 'description', cover_url: 'cover', page_count: 'page count', subjects: 'subjects', genres: 'genres' }
let asked = 0, filled = 0, failures = 0
console.log(`${books.length} books. ${dryRun ? 'Dry run: nothing will be saved.' : ''}`)

for (const book of books) {
  if (asked >= limit) break
  if (book.metadata_sources?.googlebooks_checked_at && !force) continue
  const shortText = (book.description?.trim().length ?? 0) < shortDescription
  const noCover = await coverMissing(book.cover_url, { fetch: paced })
  if (!shortText && !noCover) continue
  asked++
  const result = await enrichMetadata(book, { fetch: paced, key, noCover })
  if (result === book) {
    // Unchanged and not marked as asked: Google Books didn't answer.
    console.log(`  ! ${book.title}: Google Books didn't answer`)
    if (++failures >= 3) { console.error('Google Books keeps refusing requests. Set VITE_GOOGLE_BOOKS_API_KEY in .env.local, or try again later.'); break }
    continue
  }
  failures = 0
  const changed = fields.filter(field => result.metadata_sources?.[field] === 'googlebooks' && JSON.stringify(result[field]) !== JSON.stringify(book[field]))
  console.log(changed.length ? `  ✓ ${book.title}: ${changed.map(field => labels[field]).join(', ')}` : `  – ${book.title}: nothing more on Google Books`)
  if (changed.length) filled++
  if (dryRun) continue
  const patch = Object.fromEntries([...changed.map(field => [field, result[field]]), ['metadata_sources', result.metadata_sources]])
  const { error } = await client.from('books').update(patch).eq('id', book.id)
  if (error) console.error(`    Couldn't save ${book.title}: ${error.message}`)
}
console.log(`Asked about ${asked} book${asked === 1 ? '' : 's'}; filled in ${filled}.`)
