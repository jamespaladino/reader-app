import { exportProfile, profileMarkdown } from './insights/export'
import type { ProfileData } from './insights/classification'
import { blankBook, blankReading, statuses, type Entry, type Metadata, type Reading, type Status } from './library'

// A book to import. Books from a pasted list start with only a title and authors; library exports from other apps
// also bring a status, completion date, ISBN and rating.
export type ImportRow = {
  id: number; title: string; authors: string; status: Status | ''; year: string; date: string; isbn: string; rating: number | null
}
export const blankRow: Omit<ImportRow, 'id'> = { title: '', authors: '', status: '', year: '', date: '', isbn: '', rating: null }

export function splitAuthors(value: string) {
  const separator = value.includes(';') ? /;/ : /,| & | and /i
  return value.split(separator).map(author => author.trim()).filter(Boolean)
}

// A list of books, one per line, as `Title — Author` (a hyphen, en dash or "by" works too). When the text has a
// Markdown list, only its items are read, so headings and paragraphs around it are skipped; otherwise every line is.
// Statuses and years are chosen during Review.
export function parseList(source: string): Omit<ImportRow, 'id'>[] {
  let fenced = false
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => {
    if (/^\s*(?:```|~~~)/.test(line)) { fenced = !fenced; return false }
    return !fenced
  })
  const listItem = /^\s*(?:\d+[.)]|[-*+])\s+(?:\[[ xX]\]\s*)?/
  const items = lines.some(line => listItem.test(line)) ? lines.filter(line => listItem.test(line)) : lines.filter(line => !/^\s*#/.test(line))
  const clean = (value: string) => value.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*|__|^\*|\*$/g, '').trim()
  return items.flatMap(line => {
    // Bolster's own Markdown export adds "(read 2025-03-14)" to finished books.
    const content = line.replace(listItem, '').replace(/\s+\((?:read|finished) \d{4}-\d{2}-\d{2}\)\s*$/i, '').trim()
    if (!/\p{L}/u.test(content) || content.length > 160) return []
    const delimiter = content.match(/\s+[-–—]\s+/) ?? [...content.matchAll(/\s+by\s+/gi)].at(-1)
    const title = clean(delimiter ? content.slice(0, delimiter.index) : content)
    const authors = clean(delimiter ? content.slice(delimiter.index! + delimiter[0].length) : '')
    return title ? [{ ...blankRow, title, authors }] : []
  })
}

export function importIssues(row: ImportRow): string[] {
  const issues: string[] = []
  if (!row.title.trim()) issues.push('Enter a title.')
  if (!row.status) issues.push('Choose a reading status.')
  if (row.status === 'finished' && row.year && (!/^\d{1,4}$/.test(row.year) || Number(row.year) < 1)) {
    issues.push('Enter a completion year from 1 to 9999.')
  }
  return issues
}

export function importValues(row: ImportRow): { book: Metadata; reading: Reading } {
  const date = row.status === 'finished' ? row.date || null : null
  return {
    book: { ...blankBook, title: row.title.trim(), authors: splitAuthors(row.authors), isbn: row.isbn || null },
    reading: {
      ...blankReading, status: row.status || 'want', rating: row.rating, finished_at: date,
      finished_year: row.status === 'finished' ? Number(date?.slice(0, 4) || row.year) || null : null,
    },
  }
}

const statusOrder: Status[] = ['want', 'reading', 'finished']
const entryTitle = (entry: Entry) => entry.book.title.replace(/[\r\n]+/g, ' ')
const authorText = (entry: Entry) => entry.book.authors.join('; ').replace(/[\r\n]+/g, ' ')

export function exportMarkdown(entries: Entry[], concise = false, profile?: ProfileData) {
  const out = ['# Reading List']
  const line = (entry: Entry) => {
    const date = !concise && entry.finished_at ? ' (read ' + entry.finished_at + ')' : ''
    const rating = concise && entry.rating ? ' [' + entry.rating + '/5]' : ''
    return '- ' + entryTitle(entry) + (authorText(entry) ? ' — ' + authorText(entry) : '') + date + rating
  }
  for (const status of statusOrder) {
    const group = entries.filter(entry => entry.status === status)
    if (!group.length) continue
    out.push('', '## ' + statuses[status], '')
    if (status !== 'finished') {
      out.push(...group.map(line))
      continue
    }
    const years = [...new Set(group.map(entry => entry.finished_year ?? 0))].sort((a, b) => b - a)
    for (const year of years) {
      out.push('### ' + (year || 'Unknown year'), '', ...group.filter(entry => (entry.finished_year ?? 0) === year).map(line), '')
    }
  }
  return out.join('\n').trimEnd() + '\n' + (profile ? '\n' + profileMarkdown(entries, profile) : '')
}

export function exportJson(entries: Entry[], profile?: ProfileData) {
  return JSON.stringify({ version: profile ? 2 : 1, library: entries, ...(profile && { profile: exportProfile(entries, profile) }) }, null, 2)
}

export function exportCsv(entries: Entry[]) {
  const columns = ['title', 'subtitle', 'authors', 'publication_year', 'isbn', 'page_count', 'genres', 'subjects', 'description', 'cover_url', 'status', 'rating', 'started_at', 'finished_at', 'finished_year'] as const
  const cell = (value: unknown) => {
    const raw = Array.isArray(value) ? value.join('; ') : String(value ?? '')
    const safe = typeof value === 'string' && /^(?:\s*[=+@-]|[\t\r\n])/.test(raw) ? "'" + raw : raw
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  return [columns.join(','), ...entries.map(({ book, ...reading }) => {
    const fields = { ...book, ...reading, status: statuses[reading.status] }
    return columns.map(key => cell(fields[key])).join(',')
  })].join('\r\n') + '\r\n'
}
