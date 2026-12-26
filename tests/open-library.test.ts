import { afterEach, expect, it, vi } from 'vitest'
import { blankBook } from '../src/library'
import { importValues, parseList } from '../src/markdown'
import { bestMatch, fillBookMetadata, findPastedMatch, matchBookMetadata, pastedBatchMatch, pastedMatch, searchBooks, searchMany } from '../src/open-library'

afterEach(() => vi.unstubAllGlobals())

it('looks up an imported title and fills its cover and work details without replacing custom fields', async () => {
  const original = { ...blankBook, title: 'Example of an Imported Book', authors: ['A. Test'], publication_year: 1997 }
  const fetch = vi.fn(async (url: string) => Response.json(url.includes('/search.json')
    ? { docs: [{ key: '/works/OL979W', title: original.title, author_name: ['Alex Test'], cover_i: 42, first_publish_year: 1998 }] }
    : { description: 'A catalog description', subjects: ['Fiction'] }))
  vi.stubGlobal('fetch', fetch)

  const match = await matchBookMetadata(original)
  expect(match.book).toBeDefined()
  expect(fillBookMetadata(original, match.book!)).toMatchObject({
    external_id: 'OL979W', cover_url: expect.stringContaining('/42-L.jpg'),
    description: 'A catalog description', genres: ['Fiction'],
    authors: ['A. Test'], publication_year: 1997,
  })
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('keeps an uncertain match available for review', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    docs: [{ key: '/works/OL980W', title: 'Uncertain Imported Book', author_name: ['Another Author'] }],
  })))
  const original = { ...blankBook, title: 'Uncertain Imported Book', authors: ['Alex Test'] }
  expect(await matchBookMetadata(original)).toEqual({ message: 'Review suggested' })
})

it('searches for formatted ISBNs using the ISBN field in the query', async () => {
  const fetch = vi.fn(async (_url: string) => Response.json({
    docs: [{ key: '/works/OL45804W', title: 'Fantastic Mr. Fox' }],
  }))
  vi.stubGlobal('fetch', fetch)
  const [result] = await searchBooks('ISBN-13: 978-0-140-32872-1')
  expect(new URL(fetch.mock.calls[0][0]).searchParams.get('q')).toBe('isbn:9780140328721')
  expect(result.book.isbn).toBe('9780140328721')
})

it('looks up an edition directly if it is missing from the search index', async () => {
  const fetch = vi.fn(async (url: string) => Response.json(url.includes('/search.json') ? { docs: [] }
    : url.includes('/authors/') ? { name: 'Example Author' }
    : { key: '/books/OL123M', title: 'Example Edition', works: [{ key: '/works/OL123W' }],
      authors: [{ key: '/authors/OL123A' }], number_of_pages: 312 }))
  vi.stubGlobal('fetch', fetch)
  expect(await searchBooks('0-8044-2957-x')).toMatchObject([{
    edition: 'OL123M',
    book: { title: 'Example Edition', isbn: '080442957X', external_id: 'OL123W', authors: ['Example Author'], page_count: 312 },
  }])
  expect(fetch.mock.calls[1][0]).toBe('https://openlibrary.org/isbn/080442957X.json')
})

it('matches several books with one search, each to its own result', async () => {
  const fetch = vi.fn(async (_url: string) => Response.json({ docs: [
    { key: '/works/OL1W', title: 'The Left Hand of Darkness', author_name: ['Ursula K. Le Guin'], cover_i: 7, edition_count: 90 },
    { key: '/works/OL2W', title: 'Open', author_name: ['Andre Agassi'], cover_i: 8, edition_count: 5 },
    { key: '/works/OL3W', title: 'Dune Messiah', author_name: ['Frank Herbert'], edition_count: 100 },
  ] }))
  vi.stubGlobal('fetch', fetch)
  const books = [
    { ...blankBook, title: 'Open', authors: ['Andre Agassi'] },
    { ...blankBook, title: 'The Left Hand of Darkness: A Novel', authors: ['Ursula K. Le Guin'] },
    { ...blankBook, title: 'Dune', authors: ['Frank Herbert'] },
  ]
  const results = await searchMany(books)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(new URL(fetch.mock.calls[0][0]).searchParams.get('q')).toBe(
    '(title:"Open" AND author:"Agassi") OR (title:"The Left Hand of Darkness" AND author:"Guin") OR (title:"Dune" AND author:"Herbert")')
  expect(bestMatch(books[0], results)?.book).toMatchObject({ external_id: 'OL2W', cover_url: expect.stringContaining('/8-L.jpg') })
  expect(bestMatch(books[1], results)?.book.external_id).toBe('OL1W')
  // Dune Messiah isn't Dune: that book is left for a search of its own.
  expect(bestMatch(books[2], results)).toBeUndefined()
})

const pasted = (line: string) => importValues({ ...parseList(line)[0], id: 0 }).book
const found = (title: string, author: string, editions = 1) =>
  ({ book: { ...blankBook, title, authors: [author], external_id: title + author }, editions })

it.each([
  ['Dune - Herbert', 'Dune', 'Frank Herbert'],
  ['Frank Herbert - Dune', 'Dune', 'Frank Herbert'],
  ['Dune, Frank Herbert', 'Dune', 'Frank Herbert'],
  ['Dune Frank Herbert', 'Dune', 'Frank Herbert'],
  ['Dune - Herbert, Frank', 'Dune', 'Frank Herbert'],
  ['Dune - Frank Herbert (1965)', 'Dune', 'Frank Herbert'],
  ['The Hobbit - Tolkien', 'The Hobbit', 'J.R.R. Tolkien'],
  ['The Great Gatsbey', 'The Great Gatsby', 'F. Scott Fitzgerald'],
  ['Zen and the Art of Motorcycle Maintenence - Pirsig', 'Zen and the Art of Motorcycle Maintenance', 'Robert M. Pirsig'],
  ['On Killing - Lt. Col. Dave Grossman', 'On Killing', 'Dave Grossman'],
  ['Stand by Me', 'Stand by Me', 'Raynold Gideon'],
  ['A Practical Handbook for the Actor - Bruder, Cohn, Olnek', 'A Practical Handbook for the Actor', 'Melissa Bruder'],
])('matches the pasted line "%s"', (line, title, author) => {
  expect(pastedMatch(pasted(line), [found(title, author)])?.book.title).toBe(title)
})

it.each([
  ['Persuasion - Robert Cialdini', 'Persuasion', 'Jane Austen'],
  ['Dune - Brian Herbert', 'Dune', 'Frank Herbert'],
  ['Dune - Frank Herbert', 'Dune Messiah', 'Frank Herbert'],
  ['Dune', 'Summary of Dune', 'Quick Reads'],
  ['The Odyssey - Homer', 'Homer', 'Homer Odyssey English'],
  ['Henry IV - Shakespeare', 'Henry V', 'William Shakespeare'],
  ['The Dark Tower II - Stephen King', 'The Dark Tower', 'Stephen King'],
  ['The Art of Learning - Josh Waitzkin', 'The Art of Learning', 'Josh Kaufman'],
  ['Harry Potter and the Chamber of Secrets - Rowling', 'Harry Potter and the Goblet of Fire', 'J. K. Rowling'],
])('leaves "%s" for the reader when the result is another book', (line, title, author) => {
  expect(pastedMatch(pasted(line), [found(title, author)])).toBeUndefined()
})

it('offers the first result as a guess when none is a match', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    docs: [{ key: '/works/OL981W', title: 'Guessed Book', author_name: ['Another Author'] }],
  })))
  expect(await findPastedMatch({ ...blankBook, title: 'Guessed Book', authors: ['Alex Test'] })).toMatchObject({
    guess: { book: { external_id: 'OL981W' } }, message: 'Review suggested',
  })
})

it('finds a translated book by its edition and shows it under the pasted names', () => {
  const original = { book: { ...blankBook, title: 'Преступление и наказание', authors: ['Фёдор Достоевский'], external_id: 'OL1W' }, editions: 1181,
    also: { title: 'Crime and punishment', authors: ['F Dostoevsky', 'Fyodor Dostoevsky'] } }
  const duplicate = found('Crime and Punishment', 'Fyodor Dostoevsky', 2)
  expect(pastedMatch(pasted('Crime & Punishment - Dostoevsky'), [duplicate, original])?.book)
    .toMatchObject({ external_id: 'OL1W', title: 'Crime and punishment', authors: ['Fyodor Dostoevsky'] })
})

it('prefers the widely published work to a namesake', () => {
  const novel = { ...found("Harry Potter and the Philosopher's Stone", 'J. K. Rowling', 405), also: { title: "Harry Potter and the Sorcerer's Stone", authors: [] } }
  const score = found("Harry Potter and the Sorcerer's Stone", 'John Williams')
  expect(pastedMatch(pasted("Harry Potter and the Sorcerer's Stone"), [score, novel])?.book.authors).toEqual(['J. K. Rowling'])
  // The shared search can't see edition titles, so the rare namesake isn't taken from it.
  expect(pastedBatchMatch(pasted("Harry Potter and the Sorcerer's Stone"), [score])).toBeUndefined()
})

it('leaves a rare namesake for the reader when the first result is far better known', () => {
  const novel = found("Harry Potter and the Philosopher's Stone", 'J. K. Rowling', 405)
  expect(pastedMatch(pasted("Harry Potter and the Sorcerer's Stone"), [novel, found("Harry Potter and the Sorcerer's Stone", 'Drew Struzan')])).toBeUndefined()
})

it('uses the commonest spelling of an author filed under another alphabet', () => {
  const book = { ...found('ノルウェイの森', '村上春樹', 57), also: { title: 'Norwegian Wood', authors: ['Kharuki Murakami', 'HARUKI MURAKAMI', 'Haruki Murakami'] } }
  expect(pastedMatch(pasted('Norwegian Wood - Murakami'), [book])?.book).toMatchObject({ title: 'Norwegian Wood', authors: ['Haruki Murakami'] })
})
