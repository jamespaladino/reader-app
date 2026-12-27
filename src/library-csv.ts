// Library exports from other reading apps. Each app's CSV has fixed column names, so the file is recognised by its
// header row and read without asking which column is which.
import type { Status } from './library'
import { blankRow, type ImportRow } from './markdown'

export const csvSources = {
  Goodreads: {
    columns: { title: 'Title', authors: ['Author', 'Additional Authors'], isbn: ['ISBN13', 'ISBN'], status: 'Exclusive Shelf', rating: 'My Rating', date: 'Date Read' },
    steps: ['On goodreads.com, open My Books.', 'Choose Import and export, then Export library.'],
  },
  StoryGraph: {
    columns: { title: 'Title', authors: ['Authors'], isbn: ['ISBN/UID'], status: 'Read Status', rating: 'Star Rating', date: 'Last Date Read' },
    steps: ['On thestorygraph.com, open Manage account.', 'Choose Export StoryGraph library.'],
  },
}
export type CsvSource = keyof typeof csvSources

// Shelves without a Holster status (did-not-finish, paused, custom shelves) are left for Review.
const shelves: Record<string, Status> = { read: 'finished', 'currently-reading': 'reading', 'to-read': 'want' }

// RFC 4180: quoted fields may hold commas, doubled quotes and line breaks.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', quoted = false
  text = text.replace(/^﻿/, '')
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char !== '"') field += char
      else if (text[i + 1] === '"') { field += '"'; i++ }
      else quoted = false
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(field); field = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      row.push(field); rows.push(row); row = []; field = ''
    } else field += char
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return rows.filter(cells => cells.some(cell => cell.trim()))
}

// Goodreads writes ISBNs as ="0140328726" so spreadsheets keep their leading zeros. StoryGraph's ISBN/UID column
// holds its own ids for books without one.
const isbnFrom = (value = '') => {
  const digits = value.replace(/[^\dXx]/g, '').toUpperCase()
  return /^(?:\d{9}[\dX]|\d{13})$/.test(digits) ? digits : ''
}
// Both apps write dates as 2025/03/14.
const dateFrom = (value = '') => {
  const match = value.trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/)
  return match ? match[1] + '-' + match[2].padStart(2, '0') + '-' + match[3].padStart(2, '0') : ''
}
// 0 means unrated. Holster rates in whole stars, so StoryGraph's quarter stars are rounded.
const ratingFrom = (value = '') => {
  // StoryGraph rates in quarter stars, as Holster does. Goodreads writes 0 for no rating.
  const rating = Math.round(Number(value) * 4) / 4
  return rating > 0 ? Math.min(rating, 5) : null
}
// Goodreads adds the series to the title, as in "The Hunger Games (The Hunger Games, #1)".
const titleFrom = (value = '') => value.replace(/\s*\([^()]*#\d+(?:\.\d+)?\)\s*$/, '').trim()

export function readLibraryCsv(text: string): { source: CsvSource; rows: Omit<ImportRow, 'id'>[] } {
  const [header = [], ...lines] = parseCsv(text)
  const names = header.map(name => name.trim())
  for (const [source, { columns }] of Object.entries(csvSources) as [CsvSource, typeof csvSources[CsvSource]][]) {
    if (![columns.title, columns.status, columns.authors[0]].every(name => names.includes(name))) continue
    const rows = lines.map(cells => {
      const cell = (name: string) => cells[names.indexOf(name)]?.trim() ?? ''
      const status = shelves[cell(columns.status).toLowerCase()] ?? ''
      const date = status === 'finished' ? dateFrom(cell(columns.date)) : ''
      const authors = columns.authors.flatMap(name => cell(name).split(',')).map(author => author.trim()).filter(Boolean)
      return {
        ...blankRow, title: titleFrom(cell(columns.title)), authors: [...new Set(authors)].join('; '), status, date, year: date.slice(0, 4),
        isbn: columns.isbn.map(name => isbnFrom(cell(name))).find(Boolean) ?? '', rating: ratingFrom(cell(columns.rating)),
      }
    }).filter(row => row.title)
    return { source, rows }
  }
  throw new Error('This file isn’t a Goodreads or StoryGraph library export. Export your library from the app, then choose that file.')
}
