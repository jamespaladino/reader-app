// Home: a quiet welcome that puts the books you're reading front and centre.
import { ArrowDownToLine, Plus } from 'lucide-react'
import { type CSSProperties, type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { selectLibrary, emptyFilters, type Entry } from '@/library'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Cover } from './common'

const upNextCount = 3
// How far a fan spreads from its first book to its last, in degrees, however many books it holds.
const fanSpread = 30

export function Home({ entries, matching, addBook, importLibrary, raised, raise }: {
  entries: Entry[]
  // An import is matching or saving books, so choosing Import goes back to it.
  matching: boolean
  addBook: () => void; importLibrary: () => void
  // The id of the book raised from the fan. Empty until one is picked.
  raised: string; raise: (id: string) => void
}) {
  if (!entries.length) return <HomePage title="Welcome to Holster" subtitle={matching ? 'Your import is still running.' : 'Add books you’ve read or want to read.'}>
    <div className="home-actions">
      <Button size="lg" onClick={importLibrary}><ArrowDownToLine /> {matching ? 'Continue import' : 'Import books'}</Button>
      <Button size="lg" variant="outline" onClick={addBook}><Plus /> Add book</Button>
    </div>
  </HomePage>

  // Newest first, as the Library lists them.
  const withStatus = (status: Entry['status']) => selectLibrary(entries, { ...emptyFilters, status })
  const reading = withStatus('reading')
  const shelf = reading.length ? reading : withStatus('want').slice(0, upNextCount)

  if (!shelf.length) return <HomePage title="Welcome back!" subtitle="What are you reading next?">
    <div className="home-actions">
      <Button size="lg" onClick={addBook}><Plus /> Add book</Button>
    </div>
  </HomePage>

  return <HomePage title="Welcome back!" subtitle={reading.length
    ? `You're reading ${reading.length} ${reading.length === 1 ? 'book' : 'books'} right now` : 'What are you reading next?'}>
    <Shelf books={shelf} label={reading.length ? 'Currently reading' : 'Up next'} raised={raised} raise={raise} />
  </HomePage>
}

// Every version of Home: a greeting, then the books or choices, centred on the screen.
function HomePage({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return <section className="home" aria-labelledby="home-title">
    <header className="home-header">
      <h1 id="home-title">{title}</h1>
      <p className="home-subtitle">{subtitle}</p>
    </header>
    {children}
  </section>
}

// The books, held in a fan like a hand of cards. Picking one raises it, and picking it again opens it. It goes back to its
// place when another is picked, or on a press anywhere outside the books. Dragging across the fan raises each in turn. From
// the keyboard, moving to a book raises it and Enter opens it. One book has nothing to fan, so it opens straight away.
function Shelf({ books, label, raised, raise }: { books: Entry[]; label: string; raised: string; raise: (id: string) => void }) {
  const last = books.length - 1
  const step = Math.min(last < 3 ? 11 : 8, fanSpread / last)
  const list = useRef<HTMLUListElement>(null)
  // Where a press started, and once it's a drag, the middle of the fan and how far it reaches to either side.
  const press = useRef<{ x: number; middle?: number; reach?: number } | null>(null)
  const dragged = useRef(false)

  // A press rather than a click, because Safari on iPhone sends no click from an empty part of the page.
  useEffect(() => {
    if (!raised) return
    const lower = (event: globalThis.PointerEvent) => {
      if (event.isPrimary && event.button === 0 && !(event.target as Element).closest('.home-book')) raise('')
    }
    document.addEventListener('pointerdown', lower)
    return () => document.removeEventListener('pointerdown', lower)
  }, [raised, raise])

  function drag(event: PointerEvent) {
    const from = press.current
    if (!from || !last) return
    if (from.middle === undefined) {
      if (Math.abs(event.clientX - from.x) < 8) return
      const { left, width } = list.current!.getBoundingClientRect()
      from.middle = left + width / 2
      from.reach = Math.max(...[...list.current!.children].map(item => item.getBoundingClientRect().right - from.middle!),
        ...[...list.current!.children].map(item => from.middle! - item.getBoundingClientRect().left))
      dragged.current = true
      list.current!.setPointerCapture(event.pointerId)
    }
    // Each book has an equal share of the fan's width, so the ones that barely show are as easy to reach.
    const along = (event.clientX - from.middle + from.reach!) / (from.reach! * 2)
    const { id } = books[Math.max(0, Math.min(last, Math.floor(along * books.length)))]
    if (id !== raised) raise(id)
  }

  return <ul ref={list} className="home-shelf" data-fan={last > 0 || undefined} aria-label={label}
    onPointerDown={event => { dragged.current = false; press.current = event.isPrimary && event.button === 0 ? { x: event.clientX } : null }}
    onPointerMove={drag} onPointerUp={() => { press.current = null }} onPointerCancel={() => { press.current = null }}
    onDragStart={event => event.preventDefault()}
    // Letting go after a drag isn't a click on the book underneath. Enter still is, and has no clicks to count.
    onClickCapture={event => { if (dragged.current && event.detail) { event.preventDefault(); event.stopPropagation() } }}>
    {books.map((entry, i) => <ShelfBook key={entry.id} entry={entry} raised={!last || entry.id === raised} raise={() => raise(entry.id)} style={{
      zIndex: entry.id === raised ? books.length + 1 : books.length - i,
      // How far this book is turned from upright.
      '--angle': `${last ? (i - last / 2) * step : 0}deg`,
    } as CSSProperties} />)}
  </ul>
}

function ShelfBook({ entry: { id, book }, raised, raise, style }: { entry: Entry; raised: boolean; raise: () => void; style: CSSProperties }) {
  const [named, setNamed] = useState(false)
  return <li data-raised={raised || undefined} style={style}>
    <Tooltip open={named} onOpenChange={setNamed}>
      <TooltipTrigger asChild>
        <a className="home-book" href={'#book/' + id} aria-label={book.title + (book.authors.length ? ' by ' + book.authors.join(', ') : '')}
          onFocus={event => { if (!raised && event.currentTarget.matches(':focus-visible')) raise() }}
          onClick={event => {
            setNamed(false)
            // Opening in a new tab still works from any book.
            if (raised || event.metaKey || event.ctrlKey || event.shiftKey) return
            event.preventDefault()
            raise()
          }}>
          <Cover book={book} className="home-cover" />
        </a>
      </TooltipTrigger>
      {/* Clear of the other books: above the raised one, and below the fan. */}
      <TooltipContent side={raised ? 'top' : 'bottom'}>
        <span className="font-medium">{book.title}</span>
        {book.authors.length > 0 && <span className="text-muted-foreground"> · {book.authors.join(', ')}</span>}
      </TooltipContent>
    </Tooltip>
  </li>
}
