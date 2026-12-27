// The Notebook: a book's notes, newest first, set in the body face. A book's AI conversation opens from Ask instead.
import { BookOpen, Copy, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { Entry } from '@/library'
import type { NotebookMatch } from '@/highlights'
import type { NotebookRepository } from '@/notebook'
import { type NotebookEntry, type Passage } from '@/notebook/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { plainText } from '@/notebook/markdown'
import { isDerivedTitle } from '@/notebook/repository'
import { EntryDialog } from './note-dialog'
import { BlankState, ConfirmDelete, Cover, Menu, PageLoader } from './common'
import { noteText } from './note-styles'
import { NoteText, loadNoteText } from './note-text-loader'

const errorText = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback

export function reference({ pageNumber, chapter }: { pageNumber?: number; chapter?: string }) {
  return [chapter, pageNumber && 'p. ' + pageNumber].filter(Boolean).join(' · ')
}

export function passageQuote(passage: Passage, title?: string) {
  const ref = reference(passage)
  return passage.correctedText + (title || ref ? '\n— ' + [title, ref].filter(Boolean).join(', ') : '')
}

// On a book's page (`collapsible`), nothing shows while the notes load or when there are none. The Notebook page groups
// every book's notes under the book, the one with the newest note first.
export function NotebookView({ notebook, entry, library, match, revision = 0, collapsible = false }: {
  notebook: NotebookRepository; match?: NotebookMatch; revision?: number; collapsible?: boolean
} & ({ entry: Entry; library?: never } | { library: Entry[]; entry?: never })) {
  const bookId = entry?.id
  const books = useMemo(() => new Map((library ?? [entry]).map(item => [item.id, item])), [library, entry])
  const panel = useRef<HTMLDivElement>(null)
  const [items, setItems] = useState<NotebookEntry[] | null>(null)
  const [passages, setPassages] = useState(new Map<string, Passage>())
  const [loadError, setLoadError] = useState('')
  const [editing, setEditing] = useState<NotebookEntry | null>(null)
  const [deleting, setDeleting] = useState<NotebookEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  function added(next: NotebookEntry, passage?: Passage) {
    if (passage) setPassages(current => new Map(current).set(passage.id, passage))
    setItems(current => current && [next, ...current])
  }

  async function load() {
    setLoadError('')
    try {
      // A book's conversation keeps a Notebook entry, but the Notebook doesn't list it.
      const entries = (await (bookId ? notebook.listEntries(bookId) : notebook.listAllEntries())).filter(item => item.type !== 'conversation')
      const [found] = await Promise.all([notebook.getPassages([...new Set(entries.flatMap(item => item.passageIds))]), entries.length ? loadNoteText() : undefined])
      setPassages(new Map(found.map(passage => [passage.id, passage])))
      setItems(entries)
    } catch (cause) { setLoadError(errorText(cause, 'Could not load the Notebook.')) }
  }
  // A new book or store starts from the loader; a new revision refreshes the list in place, without flashing it.
  useEffect(() => { setItems(null) }, [bookId, notebook])
  useEffect(() => { void load() }, [bookId, notebook, revision])

  useEffect(() => {
    if (!match) return
    const frame = requestAnimationFrame(() => panel.current?.querySelector('[data-notebook-match]')?.scrollIntoView({ block: 'center' }))
    return () => cancelAnimationFrame(frame)
  }, [match, items])

  function replace(next: NotebookEntry, passage?: Passage) {
    setItems(current => current?.map(item => item.id === next.id ? next : item) ?? null)
    if (passage) setPassages(current => new Map(current).set(passage.id, passage))
  }

  async function remove() {
    if (!deleting) return
    setBusy(true); setDeleteError('')
    try {
      await notebook.deleteEntry(deleting.id)
      setItems(current => current?.filter(item => item.id !== deleting.id) ?? null)
      setDeleting(null)
    } catch (cause) { setDeleteError(errorText(cause, 'Could not delete the entry.')) }
    finally { setBusy(false) }
  }

  const visible = items?.filter(item => !library || books.has(item.bookId))
  const groups = new Map<string, NotebookEntry[]>()
  for (const item of visible ?? []) groups.set(item.bookId, [...groups.get(item.bookId) ?? [], item])
  const notes = (id: string, found: NotebookEntry[]) => <NoteList key={id} items={found} passages={passages} book={books.get(id)!}
    match={match} edit={setEditing} remove={item => { setDeleteError(''); setDeleting(item) }} />

  if (collapsible && !loadError && !visible?.length) return null
  return <div ref={panel} className="flex flex-1 flex-col gap-4">
    {collapsible && <h3>Notes</h3>}
    {loadError ? <BlankState role="alert" title="Couldn't load the Notebook" description={loadError}>
      <Button variant="outline" onClick={() => void load()}>Retry</Button>
    </BlankState> : !visible ? <PageLoader label="Loading Notebook…" />
    : visible.length ? collapsible ? notes(entry!.id, visible) : <div className="grid gap-16">
      {[...groups].map(([id, found]) => <section key={id} className="grid gap-6" aria-label={books.get(id)!.book.title}>
        <BookHeading entry={books.get(id)!} />
        {notes(id, found)}
      </section>)}
    </div> : <BlankState icon={<BookOpen />} title="Nothing in the Notebook yet"
      description="Save passages and your thoughts as notes." />}

    {editing && <EntryDialog notebook={notebook} entries={library ?? (entry ? [entry] : [])} editing={editing}
      passage={editing.passageIds[0] ? passages.get(editing.passageIds[0]) : undefined}
      close={() => setEditing(null)} saved={replace}
      removed={id => setItems(current => current?.filter(item => item.id !== id) ?? null)} />}
    {deleting && <ConfirmDelete title="Delete note?"
      description="This note will be deleted from the Notebook."
      action="Delete note" busy={busy} error={deleteError} close={() => setDeleting(null)} confirm={() => void remove()} />}
  </div>
}


// The book a group of notes belongs to. All of it opens the book.
function BookHeading({ entry }: { entry: Entry }) {
  return <a href={'#book/' + entry.id} className="group flex min-w-0 items-center gap-4">
    <Cover book={entry.book} size="sm" className="shrink-0" />
    <span className="grid min-w-0">
      <h2 className="truncate text-xl leading-7 group-hover:underline">{entry.book.title}</h2>
      {entry.book.authors.length > 0 && <span className="truncate text-sm text-muted-foreground">{entry.book.authors.join(', ')}</span>}
    </span>
  </a>
}

const newestShown = 3

// A book's notes, newest first: three, then all of them with Show all. A search match in an older note shows them all.
function NoteList({ items, passages, book, match, edit, remove }: {
  items: NotebookEntry[]; passages: Map<string, Passage>; book: Entry; match?: NotebookMatch
  edit: (item: NotebookEntry) => void; remove: (item: NotebookEntry) => void
}) {
  const [all, setAll] = useState(false)
  const showAll = all || items.findIndex(item => item.id === match?.id) >= newestShown
  return <div className="grid gap-8">
    <ul aria-label={'Notes for ' + book.book.title} className="grid min-w-0 gap-12">
      {(showAll ? items : items.slice(0, newestShown)).map(item => <NoteCard key={item.id} item={item}
        passage={passages.get(item.passageIds[0])} bookTitle={book.book.title} term={match?.id === item.id ? match.term : undefined}
        edit={() => edit(item)} remove={() => remove(item)} />)}
    </ul>
    {!showAll && items.length > newestShown && <Button variant="outline" className="justify-self-start" onClick={() => setAll(true)}>
      Show all {items.length}</Button>}
  </div>
}

// A long note is cut to ten lines with a fade. One only a little longer is shown whole, since Show more would save nothing.
const cutHeight = 240, cutSlack = 96

function NoteCard({ item, passage, bookTitle, term, edit, remove }: {
  item: NotebookEntry; passage?: Passage; bookTitle: string; term?: string; edit: () => void; remove: () => void
}) {
  const textId = useId()
  const body = useRef<HTMLDivElement>(null)
  const [long, setLong] = useState(false)
  const [open, setOpen] = useState(Boolean(term))
  useEffect(() => { if (term) setOpen(true) }, [term])
  useLayoutEffect(() => {
    const node = body.current?.firstElementChild
    if (!node) return
    const measure = () => setLong(node.scrollHeight > cutHeight + cutSlack)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const cut = long && !open
  const date = new Date(item.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

  // Copies with styles for apps that take them, and as plain text for the rest.
  async function copy() {
    if (!passage) return
    const quote = passageQuote({ ...passage, correctedText: plainText(passage.correctedText) }, bookTitle)
    const source = quote.slice(plainText(passage.correctedText).length).trim()
    const html = (body.current?.firstElementChild?.innerHTML ?? '').replace(/ (class|data-[\w-]+|node|tabindex|role|aria-label)="[^"]*"/g, '')
      + (source ? '<p>' + source.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!) + '</p>' : '')
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([quote], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })])
      toast.success('Copied')
    } catch { toast.error('Could not copy to the clipboard.') }
  }

  return <li className="grid min-w-0">
    {/* The hidden first item is a line of note text, so this smaller text shares its baseline. */}
    <div className={cn(noteText, "mb-3 flex h-6 items-baseline gap-2 text-muted-foreground *:text-xs before:invisible before:-mr-2 before:w-0 before:content-['.']")}>
      <time dateTime={item.createdAt} className="shrink-0">{date}</time>
      {/* The icon button keeps its size but doesn't make the line taller. On wider screens its icon lines up with the text's
          right edge; on phones the button does, so its icon lines up with the page's icon-only Add button above. */}
      <div className="relative top-px -my-1 -mr-2 ml-auto shrink-0 self-center max-md:mr-0">
        <Menu label="Note actions" trigger={<MoreHorizontal />}>
          <DropdownMenuItem onSelect={edit}><Pencil /> Edit</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void copy()}><Copy /> Copy</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={remove}><Trash2 /> Delete</DropdownMenuItem>
        </Menu>
      </div>
    </div>
    {!isDerivedTitle(item, passage) && <h3 className="mb-3 font-sans text-lg leading-6 font-semibold tracking-tight wrap-anywhere">{item.title}</h3>}
    {passage && <div ref={body} id={textId} inert={cut} className={cn('min-w-0', cut && 'overflow-hidden mask-b-from-60%')} style={cut ? { maxHeight: cutHeight } : undefined}>
      <NoteText text={passage.correctedText} term={term} />
    </div>}
    {long && <Button variant="ghost" size="sm" className="mt-3 -ml-2.5 justify-self-start text-muted-foreground" aria-controls={textId} aria-expanded={open}
      onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Show more'}</Button>}
  </li>
}
