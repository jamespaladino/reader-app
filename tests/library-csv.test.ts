import { expect, it } from 'vitest'
import { parseCsv, readLibraryCsv } from '../src/library-csv'
import { importValues } from '../src/markdown'

// Header rows as the apps write them; rows trimmed to the columns Holster reads plus a few around them.
const goodreads = [
  'Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies',
  '2767052,"The Hunger Games (The Hunger Games, #1)",Suzanne Collins,"Collins, Suzanne",,"=""0439023483""","=""9780439023481""",4,4.33,Scholastic Press,Hardcover,374,2008,2008,2023/05/14,2023/01/02,,,read,"Loved it, ""truly""",,,1,0',
  '12067,Good Omens,Terry Pratchett,"Pratchett, Terry",Neil Gaiman,"=""""","=""""",0,4.25,,,,,,,2024/02/01,to-read,to-read (#3),to-read,,,,0,0',
  '1,Dune,Frank Herbert,"Herbert, Frank",,,,0,4.2,,,,,,,2024/02/01,did-not-finish,,did-not-finish,,,,0,0',
].join('\r\n')

const storygraph = [
  'Title,Authors,Contributors,ISBN/UID,Format,Read Status,Date Added,Last Date Read,Dates Read,Read Count,Moods,Pace,Character- or Plot-Driven?,Strong Character Development?,Loveable Characters?,Diverse Characters?,Flawed Characters?,Star Rating,Review,Content Warnings,Content Warning Description,Tags,Owned?',
  'Middlemarch,George Eliot,,9780141439549,paperback,read,2024/01/01,2024/3/9,2024/02/01-2024/03/09,1,,,,,,,,4.5,"A review\nover two lines",,,,No',
  'Piranesi,Susanna Clarke,,b1c2d3e4-uid,ebook,currently-reading,2024/05/01,,,0,,,,,,,,,,,,,No',
].join('\n')

it('parses quoted fields with commas, doubled quotes and line breaks', () => {
  expect(parseCsv('a,"b, c","d ""e"""\n"f\ng",h\n')).toEqual([['a', 'b, c', 'd "e"'], ['f\ng', 'h']])
})

it('reads a Goodreads export', () => {
  const { source, rows } = readLibraryCsv(goodreads)
  expect(source).toBe('Goodreads')
  expect(rows[0]).toMatchObject({ title: 'The Hunger Games', authors: 'Suzanne Collins', status: 'finished', date: '2023-05-14', year: '2023', isbn: '9780439023481', rating: 4 })
  expect(rows[1]).toMatchObject({ title: 'Good Omens', authors: 'Terry Pratchett; Neil Gaiman', status: 'want', isbn: '', rating: null, date: '' })
  // Shelves Holster has no status for are left to choose in Review.
  expect(rows[2]).toMatchObject({ title: 'Dune', status: '' })
  expect(importValues({ ...rows[0], id: 0 })).toMatchObject({
    book: { isbn: '9780439023481', authors: ['Suzanne Collins'] }, reading: { status: 'finished', rating: 4, finished_at: '2023-05-14', finished_year: 2023 },
  })
})

it('reads a StoryGraph export', () => {
  const { source, rows } = readLibraryCsv(storygraph)
  expect(source).toBe('StoryGraph')
  expect(rows[0]).toMatchObject({ title: 'Middlemarch', authors: 'George Eliot', status: 'finished', date: '2024-03-09', isbn: '9780141439549', rating: 4.5 })
  expect(rows[1]).toMatchObject({ title: 'Piranesi', status: 'reading', isbn: '', rating: null })
})

it('rejects a CSV that is not a known export', () => {
  expect(() => readLibraryCsv('Name,Writer\nWalden,Thoreau')).toThrow(/Goodreads or StoryGraph/)
})
