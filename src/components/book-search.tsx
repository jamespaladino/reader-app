import { BookOpen, PenLine } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { words } from '../insights/classification'
import type { Entry, Metadata } from '../library'
import { type Highlight, type HighlightStore, type NotebookMatch } from '../highlights'
import { Command, CommandEmpty, CommandInput } from '@/components/ui/command'
import { CommandMessage, CommandPage, CommandPalette, CommandResults, CommandRow, CommandSection } from '@/components/command'
import { Page } from '@/components/common'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Spinner } from '@/components/ui/spinner'

function excerpt(text: string, term: string) {
  const start = Math.max(0, text.toLowerCase().indexOf(term.toLowerCase()) - 24)
  const end = start + 120
  return (start ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '')
}

// A palette over the current page, or with `page`, the phone's Search page. The page starts from
// `initialQuery` and reports changes, so going back to it from a book keeps the search.
// Focusing the page's field slides it to the top in place of the title, with Cancel beside it, until Cancel is pressed.
// Before anything is typed, the books opened most recently (`recent`, newest first) come first, then the rest.
export default function BookSearch({ entries, recent, classifications, store, loading, openBook, close, page = false, initialQuery = '', onQueryChange }: {
  entries: Entry[]; recent: string[]; classifications: ReadonlyMap<string, Pick<Metadata, 'genres' | 'subjects'>>; store: HighlightStore; loading: boolean
  openBook: (id: string, match?: NotebookMatch) => void; close?: () => void
  page?: boolean; initialQuery?: string; onQueryChange?: (query: string) => void
}) {
  const [query, setQuery] = useState(initialQuery)
  const [active, setActive] = useState(Boolean(initialQuery))
  const input = useRef<HTMLInputElement>(null)
  const [reply, setReply] = useState<{ term: string; items: Highlight[]; failed?: boolean }>()
  const index = useMemo(() => [...entries]
    .sort((a, b) => a.book.title.localeCompare(b.book.title))
    .map(entry => {
      const { title, subtitle, authors, description, publication_year, isbn, page_count } = entry.book
      const { genres, subjects } = classifications.get(entry.id) ?? entry.book
      const isbnDigits = isbn?.replace(/[\s-]/g, '').toLowerCase() ?? ''
      const details = [
        subtitle,
        authors.join(', '),
        publication_year && (publication_year < 0 ? Math.abs(publication_year) + ' BCE' : String(publication_year)),
        isbn && 'ISBN ' + isbn,
        page_count && page_count + ' pages',
        genres.join(', '),
        subjects.join(', '),
        description,
      ].filter((value): value is string => Boolean(value))
      return {
        entry, title: words(title), isbnDigits, details,
        searchable: words([title, ...details, isbnDigits].join(' ')),
      }
    }), [entries, classifications])
  const booksById = useMemo(() => new Map(entries.map(entry => [entry.id, entry])), [entries])
  const deferredQuery = useDeferredValue(query)
  const term = deferredQuery.trim()
  const pending = loading || deferredQuery !== query
  const notebookPending = Boolean(term && reply?.term !== term)

  useEffect(() => {
    if (!term) {
      setReply(undefined)
      return
    }
    const controller = new AbortController()
    const timeout = setTimeout(() => {
      void store.search(term, controller.signal).then(items => {
        if (!controller.signal.aborted) setReply({ term, items })
      }).catch(() => {
        if (!controller.signal.aborted) setReply({ term, items: [], failed: true })
      })
    }, 200)
    return () => { clearTimeout(timeout); controller.abort() }
  }, [store, term])

  const results = useMemo(() => {
    const normalized = words(deferredQuery)
    const terms = normalized.split(' ').filter(Boolean)
    const isbnQuery = deferredQuery.trim().replace(/^ISBN(?:-1[03])?\s*:?\s*/i, '').replace(/[\s-]/g, '').toLowerCase()
    const isIsbn = /^(?:\d{9}[\dx]|\d{13})$/.test(isbnQuery)
    return index.filter(book => isIsbn ? book.isbnDigits === isbnQuery : terms.every(part => book.searchable.includes(part)))
      .map(book => {
        const titleMatch = terms.every(part => book.title.includes(part))
        const detail = isIsbn ? 'ISBN ' + book.entry.book.isbn
          : !titleMatch ? book.details.find(field => terms.every(part => words(field).includes(part))) : undefined
        return {
          entry: book.entry,
          context: detail ? excerpt(detail, deferredQuery.trim()) : book.entry.book.authors.join(', '),
          rank: book.title.startsWith(normalized) ? 0 : titleMatch ? 1 : 2,
        }
      }).sort((a, b) => a.rank - b.rank)
  }, [deferredQuery, index])
  const recentEntries = term ? [] : recent.flatMap(id => booksById.get(id) ?? [])
  const recentIds = new Set(recentEntries.map(item => item.id))
  const books = results.filter(({ entry }) => !recentIds.has(entry.id))
  const notebook = term && reply?.term === term ? reply.items : []
  const highlights = notebook.filter(item => booksById.has(item.entry_id))

  const command = { label: 'Search library', shouldFilter: false, loop: true, vimBindings: false }
  function changeQuery(value: string) {
    setQuery(value)
    onQueryChange?.(value)
    if (page) window.scrollTo(0, 0)
  }
  function cancel() {
    changeQuery('')
    setActive(false)
    input.current?.blur()
  }
  const field = <CommandInput ref={input} placeholder="Search books and notes…" value={query} onValueChange={changeQuery}
    autoFocus={!page} onFocus={() => setActive(true)} />
  const content = <CommandResults label="Library search results" fixed={!page} page={page}>
        {pending ? <CommandMessage role="status"><Spinner />Searching…</CommandMessage> : <>
          {!notebookPending && !reply?.failed && <CommandEmpty className="flex flex-1 items-center justify-center">{entries.length ? 'No matches found.' : 'Your library is empty.'}</CommandEmpty>}
          {recentEntries.length > 0 && <CommandSection heading="Recent">
            {recentEntries.map(item => <CommandRow key={item.id} value={'recent:' + item.id} onSelect={() => openBook(item.id)}>
              <BookOpen aria-hidden="true" />
              <span className="grid min-w-0"><span className="truncate font-medium">{item.book.title}</span>
                <small className="truncate text-xs text-muted-foreground">{item.book.authors.join(', ')}</small></span>
            </CommandRow>)}
          </CommandSection>}
          {books.length > 0 && <CommandSection heading="Books">
            {books.slice(0, 50).map(({ entry, context }) => <CommandRow key={entry.id} value={'book:' + entry.id} onSelect={() => openBook(entry.id)}>
              <BookOpen aria-hidden="true" />
              <span className="grid min-w-0"><span className="truncate font-medium">{entry.book.title}</span>
                {context && <small className="truncate text-xs text-muted-foreground">{context}</small>}</span>
            </CommandRow>)}
          </CommandSection>}
          {highlights.length > 0 && <CommandSection heading="Notes">
            {highlights.map(item => {
              const book = booksById.get(item.entry_id)!
              return <CommandRow key={item.id} value={'annotation:' + item.id} onSelect={() => openBook(book.id, { id: item.id, term })}>
                <PenLine aria-hidden="true" />
                <span className="grid min-w-0">
                  <span className="truncate font-medium">{book.book.title}</span>
                  <small className="truncate text-xs text-muted-foreground">
                    {item.page ? 'Page ' + item.page + ' · ' : ''}{excerpt(item.text, term)}
                  </small>
                </span>
              </CommandRow>
            })}
          </CommandSection>}
          {notebookPending && <p role="status" className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground"><Spinner /> Searching notes…</p>}
          {term && reply?.term === term && reply.failed && <p role="alert" className="px-3 py-2 text-xs text-destructive">Couldn’t search saved notes.</p>}
        </>}
      </CommandResults>
  const slide = 'duration-250 ease-out motion-reduce:transition-none'
  // While searching, the title gives up its space and the field moves to where Add book's search sits (FormSheet).
  if (page) return <Page title="Search" width="narrow" className="flex flex-1 flex-col"
    headerClassName={cn('max-h-9 transition-[max-height,margin,opacity]', slide, active && 'mb-0! max-h-0 opacity-0')}>
    <CommandPage {...command} searching={Boolean(query.trim())}>
      <div className={cn('flex items-center transition-[margin,padding]', slide,
        active && 'sticky top-0 z-10 -mt-[calc(var(--safe-top)_+_1.65rem)] bg-background pt-[calc(var(--safe-top)_+_.25rem)] pb-2')}>
        <div className="min-w-0 flex-1">{field}</div>
        <div inert={!active} className={cn('flex w-0 justify-end overflow-hidden pt-1 opacity-0 transition-[width,opacity]', slide, active && 'w-19 opacity-100')}>
          <Button variant="ghost" className="mr-1" onClick={cancel}>Cancel</Button>
        </div>
      </div>
      {content}
    </CommandPage>
  </Page>
  return <CommandPalette open onOpenChange={open => { if (!open) close?.() }} title="Search library"
    description="Search book details and highlights in your library.">
    <Command {...command}>{field}{content}</Command>
  </CommandPalette>
}
