// Home: a quiet welcome that puts the books you're reading front and centre.
import { ArrowDownToLine, Library, Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { selectLibrary, emptyFilters, type Entry } from '@/library'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Choice, Choices, Cover } from './common'

const upNextCount = 3

export function Home({ entries, matching, addBook, importLibrary }: {
  entries: Entry[]
  // An import is matching or saving books, so choosing Import goes back to it.
  matching: boolean
  addBook: () => void; importLibrary: () => void
}) {
  if (!entries.length) return <HomePage title="Welcome to Holster" subtitle={matching ? 'Your import is still running.' : 'Add books you’ve read or want to read.'}>
    <Choices>
      <Choice onClick={importLibrary}><ArrowDownToLine aria-hidden="true" />{matching ? 'Continue import' : 'Import books'}</Choice>
      <Choice onClick={addBook}><Plus aria-hidden="true" />Add book</Choice>
    </Choices>
  </HomePage>

  // Newest first, as the Library lists them.
  const withStatus = (status: Entry['status']) => selectLibrary(entries, { ...emptyFilters, status })
  const reading = withStatus('reading')
  const shelf = reading.length ? reading : withStatus('want').slice(0, upNextCount)

  if (!shelf.length) return <HomePage title="Welcome back!" subtitle="What are you reading next?">
    <Choices>
      <Choice onClick={addBook}><Plus aria-hidden="true" />Add book</Choice>
      <Choice asChild><a href="#all"><Library aria-hidden="true" />Browse your library</a></Choice>
    </Choices>
  </HomePage>

  return <HomePage title="Welcome back!" subtitle={reading.length
    ? `You're reading ${reading.length} ${reading.length === 1 ? 'book' : 'books'} right now` : 'What are you reading next?'}>
    {/* On phones, three to a row unless two fill the rows evenly. */}
    <ul className="home-shelf" data-row={shelf.length === 3 || shelf.length > 4 ? 3 : 2} aria-label={reading.length ? 'Currently reading' : 'Up next'}>
      {shelf.map(entry => <li key={entry.id}>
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
