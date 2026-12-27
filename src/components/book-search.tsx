import { PenLine, Plus } from 'lucide-react'
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { words } from '../insights/classification'
import { duplicate, statuses, type Entry, type Metadata, type Reading, type Status } from '../library'
import { type Highlight, type HighlightStore, type NotebookMatch } from '../highlights'
import { plainText } from '../notebook/markdown'
import { searchBooks, type Result } from '../open-library'
import type { Way } from '../suggestions/types'
import { CommandInput } from '@/components/ui/command'
import { CommandPage, CommandResults, CommandRow, CommandSection } from '@/components/command'
import { BlankState, Cover, ListRow, Page, usePhone } from '@/components/common'
import { Button } from '@/components/ui/button'
import { ItemMedia } from '@/components/ui/item'
import { Spinner } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'
import { AddBook, searchError } from './book-forms'
import { statusIcons } from './status-icons'
import { ways } from './suggestions-page'

function excerpt(text: string, term: string) {
  const start = Math.max(0, text.toLowerCase().indexOf(term.toLowerCase()) - 24)
  const end = start + 120
  return (start ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '')
}

// The Search page (see SPEC-search.md). Before anything is typed: the books opened most recently (`recent`, newest first),
// the ways to ask for the next one, then the rest of the library. Typing shows matches in the library, then books
// from Open Library that aren't in it. It starts from `initialQuery` and reports changes, so going back to it from a
// book keeps the search.
// On phones, focusing the field slides it to the top in place of the title, with Cancel beside it, until Cancel is pressed.
export default function BookSearch({ entries, recent, classifications, store, openBook, addBook, ask, focus, focused, initialQuery = '', onQueryChange }: {
  entries: Entry[]; recent: string[]; classifications: ReadonlyMap<string, Pick<Metadata, 'genres' | 'subjects'>>; store: HighlightStore
  openBook: (id: string, match?: NotebookMatch) => void; addBook: (book: Metadata, reading: Reading) => Promise<unknown>
  ask: (way: Way) => void
  // Asks for the cursor, and says once the field has it.
  focus: boolean; focused: () => void
  initialQuery?: string; onQueryChange?: (query: string) => void
}) {
  const [query, setQuery] = useState(initialQuery)
  const phone = usePhone()
  const [focusedOnce, setActive] = useState(Boolean(initialQuery))
  const active = phone && focusedOnce
  const [adding, setAdding] = useState<Result>()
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
  const notebookPending = Boolean(term && reply?.term !== term)
  const more = useMoreBooks(term, entries)
  useEffect(() => {
    if (!focus) return
    input.current?.focus()
    focused()
  }, [focus])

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
  const recentEntries = recent.flatMap(id => booksById.get(id) ?? [])
  const recentIds = new Set(recentEntries.map(item => item.id))
  const rest = entries.filter(entry => !recentIds.has(entry.id)).sort((a, b) => b.created_at.localeCompare(a.created_at))
  // A book added from More books keeps its place there until the search changes.
  const books = results.filter(({ entry }) => !more.books.some(({ book }) => duplicate(entry.book, book)))
  const notebook = term && reply?.term === term ? reply.items : []
  const highlights = notebook.filter(item => booksById.has(item.entry_id))
  const nothing = !books.length && !highlights.length && !notebookPending && !reply?.failed && more.state === 'ready' && !more.books.length

  // The first match is the one Enter opens, also when a better one arrives. Moving to another row lasts until then.
  const first = books[0] ? 'book:' + books[0].entry.id : highlights[0] ? 'annotation:' + highlights[0].id
    : more.books[0] ? 'more:' + more.books[0].book.external_id : ''
  const [selected, setSelected] = useState(first)
  useEffect(() => setSelected(first), [term, first])

  function changeQuery(value: string) {
    setQuery(value)
    onQueryChange?.(value)
    window.scrollTo(0, 0)
  }
  function cancel() {
    changeQuery('')
    setActive(false)
    input.current?.blur()
  }
  const slide = 'duration-250 ease-out motion-reduce:transition-none'
  // While searching on a phone, the title gives up its space and the field moves to where Add book's search sits (FormSheet).
  return <Page title="Search" width="narrow" className="flex flex-1 flex-col"
    headerClassName={cn('max-h-9 transition-[max-height,margin,opacity]', slide, active && 'mb-0! max-h-0 opacity-0')}>
    <CommandPage label="Search" value={selected} onValueChange={setSelected} shouldFilter={false} loop vimBindings={false} searching={Boolean(term)} className={cn(!term && 'flex-none')}>
      <div className={cn('flex items-center transition-[margin,padding]', slide,
        active && 'sticky top-0 z-10 -mt-(--bar-top) bg-background pt-[calc(var(--bar-top)_-_.25rem)] pb-2')}>
        <div className="min-w-0 flex-1">
          <CommandInput ref={input} aria-label="Search" placeholder="Search books and notes…" value={query} onValueChange={changeQuery}
            onFocus={() => setActive(true)} onKeyDown={event => { if (event.key === 'Escape' && !phone) changeQuery('') }} />
        </div>
        <div inert={!active} className={cn('flex w-0 justify-end overflow-hidden pt-1 opacity-0 transition-[width,opacity]', slide, active && 'w-19 opacity-100')}>
          <Button variant="ghost" className="mr-1" onClick={cancel}>Cancel</Button>
        </div>
      </div>
      {term && <CommandResults label="Search results" page className="pt-6">
        {(books.length > 0 || highlights.length > 0) && <CommandSection heading="Your library" className={resultSection}>
          {books.slice(0, 50).map(({ entry, context }) => <ResultRow key={entry.id} value={'book:' + entry.id} book={entry.book} context={context}
            status={entry.status} onSelect={() => openBook(entry.id)} />)}
          {highlights.map(item => {
            const { id, book } = booksById.get(item.entry_id)!
            return <ResultRow key={item.id} value={'annotation:' + item.id} book={book} note
              context={(item.page ? 'Page ' + item.page + ' · ' : '') + excerpt(plainText(item.text), term)} onSelect={() => openBook(id, { id: item.id, term })} />
          })}
        </CommandSection>}
        {reply?.term === term && reply.failed && <p role="alert" className="px-3 py-3 text-sm">Couldn’t search your notes.</p>}
        {(more.books.length > 0 || more.state === 'loading' || more.error) && <CommandSection heading="More books" className={resultSection}>
          {more.state === 'loading' && <p role="status" className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground"><Spinner role={undefined} aria-hidden="true" />Searching Open Library…</p>}
          {more.error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 text-sm">
            {more.error}
            {/* Enter would otherwise open the first match. */}
            <Button variant="outline" onKeyDown={event => event.stopPropagation()} onClick={() => { more.retry(); if (!phone) input.current?.focus() }}>Try again</Button>
          </div>}
          {more.books.map(result => {
            const { book } = result
            const added = entries.find(entry => duplicate(entry.book, book))
            return <ResultRow key={book.external_id} value={'more:' + book.external_id} book={book} context={book.authors.join(', ')}
              onSelect={() => added ? openBook(added.id) : setAdding(result)}
              status={added?.status ?? 'new'} />
          })}
        </CommandSection>}
        {nothing && <BlankState role="status" className="flex-1" title="No matches" description="Try another title, author or ISBN." />}
      </CommandResults>}
    </CommandPage>
    {!term && entries.length > 0 && <div className="mt-8 grid grid-cols-1 gap-8">
      {recentEntries.length > 0 && <Section title="Recent">
        {/* It scrolls to the screen's edges on phones, with room for the covers' shadows. */}
        <ul className="-mx-7 -mt-2 -mb-8 flex gap-4 overflow-x-auto px-7 pt-2 pb-8 [scrollbar-width:none] md:mx-0 md:gap-5 md:px-0">
          {recentEntries.map(entry => <li key={entry.id} className="w-[calc((100%-2rem)/3)] shrink-0 md:w-[calc((100%-6.25rem)/6)]"><CoverLink entry={entry} /></li>)}
        </ul>
      </Section>}
      {entries.some(entry => entry.status === 'finished') && <Section title="Find your next book" data-section tabIndex={-1} className="gap-2 outline-none">
        {/* The rows' hover fill reaches past the page's edges, so their contents line up with the covers. The title, Guide me and
            Ask have baselines 36px apart, and the next section is 32px below. */}
        <div className="-mx-3 -mb-2 grid">
          {ways.map(({ way, icon: Icon, label }) => <ListRow key={way} data-way={way} button title={label} media={<ItemMedia variant="icon"><Icon /></ItemMedia>}
            className="min-h-9 rounded-lg px-3" onClick={() => ask(way)} />)}
        </div>
      </Section>}
      {rest.length > 0 && <Section title="Your library" className="gap-2">
        <ul className="books list book-rows -mx-3">{rest.map(entry => <li key={entry.id}>
          <a className="book-item" href={'#book/' + entry.id}><BookLine book={entry.book} context={entry.book.authors.join(', ')} status={entry.status} /></a>
        </li>)}</ul>
      </Section>}
    </div>}
    {adding && <AddBook chosen={adding} entries={entries} add={addBook} close={() => setAdding(undefined)} />}
  </Page>
}

function Section({ title, className, children, ...props }: ComponentProps<'section'> & { title: string }) {
  const id = useId()
  return <section aria-labelledby={id} className={cn('grid min-w-0 grid-cols-1 gap-3', className)} {...props}>
    <h2 id={id} className="font-sans text-base leading-6 font-medium tracking-normal">{title}</h2>
    {children}
  </section>
}

function CoverLink({ entry }: { entry: Entry }) {
  return <a className="book-cover-link" href={'#book/' + entry.id} aria-label={entry.book.title}><Cover book={entry.book} /></a>
}

// What a row shows, as in Library's list but in regular text sizes: the cover (or a pen for a note), the title, a line of detail and the status.
// 'new' is a book that isn't in the library.
function BookLine({ book, context, status, note = false }: { book: Metadata; context?: string; status?: Status | 'new'; note?: boolean }) {
  const Icon = status && (status === 'new' ? Plus : statusIcons[status])
  return <>
    {note ? <PenLine className="size-4 justify-self-center text-muted-foreground" aria-hidden="true" /> : <Cover book={book} size="sm" />}
    <span className="book-text"><span className="block text-sm font-medium wrap-anywhere">{book.title}</span>{context && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{context}</span>}</span>
    {Icon && <span className={cn('book-status', status !== 'new' && 'text-muted-foreground/50')}>
      <Icon className="size-4" aria-hidden="true" /><span className="sr-only">{status === 'new' ? 'Add to library' : statuses[status]}</span>
    </span>}
  </>
}

// Results look like the page they replace: the same headings and rows, lined up with the field.
const resultSection = 'books list book-rows -mx-3 overflow-visible [&+&]:mt-8 **:[[cmdk-group-heading]]:px-3 **:[[cmdk-group-heading]]:pt-0 **:[[cmdk-group-heading]]:pb-2 '
  + '**:[[cmdk-group-heading]]:text-base **:[[cmdk-group-heading]]:leading-6 **:[[cmdk-group-heading]]:text-foreground'

// Without the registry item's hidden tick, which would take a column.
function ResultRow({ value, onSelect, ...line }: ComponentProps<typeof BookLine> & Pick<ComponentProps<typeof CommandRow>, 'value' | 'onSelect'>) {
  return <CommandRow value={value} onSelect={onSelect} className="book-item [&>svg:last-child]:hidden"><BookLine {...line} /></CommandRow>
}

// Open Library's matches that weren't in the library when they arrived, looked up once typing pauses.
function useMoreBooks(term: string, entries: Entry[]) {
  const [found, setFound] = useState<{ term: string; books: Result[]; error?: string }>()
  const [attempt, setAttempt] = useState(0)
  const owned = useRef(entries)
  owned.current = entries
  const wanted = term.length >= 2
  useEffect(() => {
    setFound(undefined)
    if (!wanted) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      searchBooks(term, controller.signal).then(results => {
        if (controller.signal.aborted) return
        const books = results.filter(({ book }, index) => !owned.current.some(entry => duplicate(entry.book, book))
          && !results.slice(0, index).some(other => duplicate(other.book, book)))
        setFound({ term, books })
      }).catch(error => { if (!controller.signal.aborted) setFound({ term, books: [], error: searchError(error) }) })
    }, 350)
    return () => { clearTimeout(timer); controller.abort() }
  }, [term, wanted, attempt])
  const current = found?.term === term ? found : undefined
  return { books: current?.books ?? [], error: current?.error, state: !wanted || current ? 'ready' as const : 'loading' as const,
    retry: () => setAttempt(value => value + 1) }
}
