// Home: a quiet welcome that puts the books you're reading front and centre.
import { ArrowDownToLine, Library, Plus } from 'lucide-react'
import { type CSSProperties, type MouseEvent, type ReactNode, useLayoutEffect, useRef } from 'react'
import { selectLibrary, emptyFilters, type Entry } from '@/library'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Cover } from './common'

const upNextCount = 3
// The most books a closed fan shows. The rest wait behind the last one.
const fanCount = 5

export function Home({ entries, matching, addBook, importLibrary, opened, open }: {
  entries: Entry[]
  // An import is matching or saving books, so choosing Import goes back to it.
  matching: boolean
  addBook: () => void; importLibrary: () => void
  // Whether the fan of books has been opened.
  opened: boolean; open: () => void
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
      <Button size="lg" variant="outline" asChild><a href="#all"><Library /> Browse your library</a></Button>
    </div>
  </HomePage>

  return <HomePage title="Welcome back!" subtitle={reading.length
    ? `You're reading ${reading.length} ${reading.length === 1 ? 'book' : 'books'} right now` : 'What are you reading next?'}>
    <Shelf books={shelf} label={reading.length ? 'Currently reading' : 'Up next'} opened={opened} open={open} />

    {!reading.length && <div className="home-actions">
      <Button variant="ghost" asChild><a href="#all"><Library /> Browse your library</a></Button>
    </div>}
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

// The books, held in a fan like a hand of cards. Tapping it deals them out into rows, where each opens its book. One
// book has nothing to fan, so it opens straight away.
function Shelf({ books, label, opened, open }: { books: Entry[]; label: string; opened: boolean; open: () => void }) {
  const list = useRef<HTMLUListElement>(null)
  // Where everything on the page was when the fan was tapped, so it can move from there.
  const from = useRef<{ element: HTMLElement; x: number; y: number; transform: string }[]>([])
  const fanned = books.length > 1 && !opened
  const shown = Math.min(books.length, fanCount)

  function deal(event: MouseEvent) {
    const items = [...list.current!.children] as HTMLElement[]
    const others = [...list.current!.closest('.home')!.children].filter((item): item is HTMLElement => !item.contains(list.current))
    from.current = [...items, ...others].map(element => {
      const { a, b } = new DOMMatrix(getComputedStyle(element).transform)
      return { element, ...centre(element), transform: `rotate(${Math.atan2(b, a)}rad)` }
    })
    open()
    // From the keyboard, move on to the first book, since the button is gone.
    if (event.detail === 0) requestAnimationFrame(() => list.current?.querySelector('a')?.focus({ preventScroll: true }))
  }

  useLayoutEffect(() => {
    if (fanned) return
    const moves = from.current
    from.current = []
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Measured before any of them starts to move.
    const to = moves.map(({ element }) => centre(element))
    moves.forEach(({ element, x, y, transform }, i) => element.animate(
      [{ transform: `translate(${x - to[i].x}px, ${y - to[i].y}px) ${transform}` }, { transform: 'none' }],
      { duration: 450, easing: 'cubic-bezier(.2, .8, .2, 1)' }))
  }, [fanned])

  return <div className="home-books">
    <ul ref={list} className="home-shelf" data-fan={fanned || undefined} aria-label={label} inert={fanned}>
      {books.map((entry, i) => <li key={entry.id} style={{
        zIndex: books.length - i,
        // How far this book is from the middle of the fan, in steps.
        '--fan-place': Math.min(i, shown - 1) - (shown - 1) / 2, '--fan-step': shown < 4 ? '11deg' : '8deg',
      } as CSSProperties}>
        <Tooltip>
          <TooltipTrigger asChild>
            <a className="home-book" href={'#book/' + entry.id}
              aria-label={entry.book.title + (entry.book.authors.length ? ' by ' + entry.book.authors.join(', ') : '')}>
              <Cover book={entry.book} className="home-cover" />
            </a>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            <span className="font-medium">{entry.book.title}</span>
            {entry.book.authors.length > 0 && <span className="text-muted-foreground"> · {entry.book.authors.join(', ')}</span>}
          </TooltipContent>
        </Tooltip>
      </li>)}
    </ul>
    {fanned && <button type="button" className="home-fan" aria-label={`Show ${books.length} books`} onClick={deal} />}
  </div>
}

function centre(element: HTMLElement) {
  const { left, top, width, height } = element.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
}
