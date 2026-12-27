// Notes: a book's, on its page, and every book's in the Notebook. A book's AI conversation opens from Ask instead.
import { BookOpen, ChevronLeft, Copy, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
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
import { BlankState, ConfirmDelete, Cover, Menu, Page, PageLoader, useMediaQuery } from './common'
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

// The notes for one book, or for all of `library`, with the dialogs that edit and delete them.
function useNotes({ notebook, library, bookId, revision }: { notebook: NotebookRepository; library: Entry[]; bookId?: string; revision: number }) {
  const [items, setItems] = useState<NotebookEntry[] | null>(null)
  const [passages, setPassages] = useState(new Map<string, Passage>())
  const [loadError, setLoadError] = useState('')
  const [editing, setEditing] = useState<NotebookEntry | null>(null)
  const [deleting, setDeleting] = useState<NotebookEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')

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

  const removed = (id: string) => setItems(current => current?.filter(item => item.id !== id) ?? null)
  function replace(next: NotebookEntry, passage?: Passage) {
    setItems(current => current?.map(item => item.id === next.id ? next : item) ?? null)
    if (passage) setPassages(current => new Map(current).set(passage.id, passage))
  }
  async function remove() {
    if (!deleting) return
    setBusy(true); setDeleteError('')
    try {
      await notebook.deleteEntry(deleting.id)
      removed(deleting.id)
      setDeleting(null)
    } catch (cause) { setDeleteError(errorText(cause, 'Could not delete the entry.')) }
    finally { setBusy(false) }
  }

  const dialogs = <>
    {editing && <EntryDialog notebook={notebook} entries={library} editing={editing}
      passage={editing.passageIds[0] ? passages.get(editing.passageIds[0]) : undefined}
      close={() => setEditing(null)} saved={replace} removed={removed} />}
    {deleting && <ConfirmDelete title="Delete note?"
      description="This note will be deleted from the Notebook."
      action="Delete note" busy={busy} error={deleteError} close={() => setDeleting(null)} confirm={() => void remove()} />}
  </>
  const failed = loadError && <BlankState role="alert" title="Couldn't load the Notebook" description={loadError}>
    <Button variant="outline" onClick={() => void load()}>Retry</Button>
  </BlankState>
  return { items, failed, dialogs, list: { passages, edit: setEditing, remove: (item: NotebookEntry) => { setDeleteError(''); setDeleting(item) } } }
}

// A book's notes on its page: the newest three, then Show all. Nothing shows while they load or when there are none.
export function BookNotes({ notebook, entry, match, revision }: { notebook: NotebookRepository; entry: Entry; match?: NotebookMatch; revision: number }) {
  const panel = useRef<HTMLDivElement>(null)
  const { items, failed, dialogs, list } = useNotes({ notebook, library: [entry], bookId: entry.id, revision })
  const [all, setAll] = useState(false)
  // A search match in an older note shows them all.
  const showAll = all || (items ?? []).findIndex(item => item.id === match?.id) >= newestShown

  useEffect(() => {
    if (!match) return
    const frame = requestAnimationFrame(() => panel.current?.querySelector('[data-notebook-match]')?.scrollIntoView({ block: 'center' }))
    return () => cancelAnimationFrame(frame)
  }, [match, items])

  if (!failed && !items?.length) return null
  return <div ref={panel} className="flex flex-1 flex-col gap-4">
    <h3>Notes</h3>
    {failed || <div className="grid gap-8">
      <NoteList {...list} items={showAll ? items! : items!.slice(0, newestShown)} book={entry} match={match} cut />
      {!showAll && items!.length > newestShown && <Button variant="outline" className="justify-self-start" onClick={() => setAll(true)}>
        Show all {items!.length}</Button>}
    </div>}
    {dialogs}
  </div>
}

// The Notebook page: the books that have notes, the one with the newest note first, and the notes of `bookId`. Side by
// side on wide screens, each scrolling by itself, where a book is always open. Otherwise the books are one page and a
// book's notes the next.
export function NotebookPage({ notebook, library, bookId, revision, actions }: {
  notebook: NotebookRepository; library: Entry[]; bookId?: string; revision: number; actions: ReactNode
}) {
  const wide = useMediaQuery('(min-width: 1024px)')
  const { items, failed, dialogs, list } = useNotes({ notebook, library, revision })
  const books = new Map(library.map(item => [item.id, item]))
  const groups = new Map<string, NotebookEntry[]>()
  for (const item of items ?? []) if (books.has(item.bookId)) groups.set(item.bookId, [...groups.get(item.bookId) ?? [], item])
  const openId = bookId && groups.has(bookId) ? bookId : wide ? groups.keys().next().value : undefined
  const open = openId ? books.get(openId) : undefined

  // Keeps the address on the book that's open, including after its last note is deleted.
  const address = 'notebook' + (openId ? '/' + openId : '')
  useEffect(() => {
    if (items && address !== 'notebook' + (bookId ? '/' + bookId : '')) window.location.replace('#' + address)
  }, [items, address, bookId])

  const pane = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { pane.current?.scrollTo(0, 0) }, [openId])

  if (open && !wide) return <div className="page" data-width="narrow">
    {/* Equal side columns keep the title centred, as in the phone forms' top bar. */}
    <header className="mb-6 grid grid-cols-[minmax(2.25rem,1fr)_minmax(0,auto)_minmax(2.25rem,1fr)] items-center gap-2 md:grid-cols-[minmax(5rem,1fr)_minmax(0,auto)_minmax(5rem,1fr)]">
      <Button variant="ghost" size="icon" className="-ml-2" aria-label="Back to Notebook" asChild><a href="#notebook"><ChevronLeft /></a></Button>
      <h1 className="truncate text-center font-serif text-lg leading-tight font-normal"><BookLink entry={open} /></h1>
      <div className="justify-self-end">{actions}</div>
    </header>
    <NoteList {...list} items={groups.get(open.id)!} book={open} />
    {dialogs}
  </div>

  const bookList = <ul aria-label="Books" className="grid content-start gap-1">
    {[...groups].map(([id, notes]) => <BookRow key={id} entry={books.get(id)!} count={notes.length} current={id === openId} />)}
  </ul>
  // On wide screens the page is exactly the height of the window, less .main-content's top padding, and covers its bottom one.
  return <Page title="Notebook" width={wide ? 'wide' : 'narrow'} actions={actions}
    className={cn('flex flex-1 flex-col', wide && open && '-mb-16 h-[calc(100svh-3.55rem)] flex-none')}>
    {failed || (!items ? <PageLoader label="Loading Notebook…" />
    : !groups.size ? <BlankState icon={<BookOpen />} title="Nothing in the Notebook yet" description="Save passages and your thoughts as notes." />
    : !wide || !open ? <div className="-mx-3">{bookList}</div>
    : <div className="-ml-3 grid min-h-0 flex-1 grid-cols-[17rem_minmax(0,1fr)] gap-10">
      <nav aria-label="Books with notes" className="overflow-y-auto pb-16">{bookList}</nav>
      <div ref={pane} className="overflow-y-auto pt-2 pr-4 pb-16">
        <div className="grid max-w-2xl gap-8">
          <h2 className="truncate text-xl leading-7"><BookLink entry={open} /></h2>
          <NoteList key={open.id} {...list} items={groups.get(open.id)!} book={open} />
        </div>
      </div>
    </div>)}
    {dialogs}
  </Page>
}

function BookRow({ entry, count, current }: { entry: Entry; count: number; current: boolean }) {
  return <li><a href={'#notebook/' + entry.id} aria-current={current ? 'page' : undefined}
    className={cn('flex min-w-0 items-center gap-3 rounded-lg px-3 py-2 outline-none hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-inset', current && 'bg-muted')}>
    <Cover book={entry.book} size="sm" className="shrink-0" />
    <span className="grid min-w-0 flex-1 text-sm">
      <span className="line-clamp-2 font-medium">{entry.book.title}</span>
      {entry.book.authors.length > 0 && <span className="truncate text-muted-foreground">{entry.book.authors.join(', ')}</span>}
    </span>
    <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{count}<span className="sr-only">{count === 1 ? ' note' : ' notes'}</span></span>
  </a></li>
}

// The title of the book whose notes are open, which opens the book's page.
function BookLink({ entry }: { entry: Entry }) {
  return <a href={'#book/' + entry.id} className="hover:underline">{entry.book.title}</a>
}

const newestShown = 3

// `cut` shortens long notes, on a book's own page. The Notebook shows them whole.
function NoteList({ items, passages, book, match, cut = false, edit, remove }: {
  items: NotebookEntry[]; passages: Map<string, Passage>; book: Entry; match?: NotebookMatch; cut?: boolean
  edit: (item: NotebookEntry) => void; remove: (item: NotebookEntry) => void
}) {
  return <ul aria-label={'Notes for ' + book.book.title} className="grid min-w-0 gap-12">
    {items.map(item => <NoteCard key={item.id} item={item} canCut={cut}
      passage={passages.get(item.passageIds[0])} bookTitle={book.book.title} term={match?.id === item.id ? match.term : undefined}
      edit={() => edit(item)} remove={() => remove(item)} />)}
  </ul>
}

// A long note is cut to ten lines with a fade. One only a little longer is shown whole, since Show more would save nothing.
const cutHeight = 240, cutSlack = 96

function NoteCard({ item, passage, bookTitle, term, canCut, edit, remove }: {
  item: NotebookEntry; passage?: Passage; bookTitle: string; term?: string; canCut: boolean; edit: () => void; remove: () => void
}) {
  const textId = useId()
  const body = useRef<HTMLDivElement>(null)
  const [long, setLong] = useState(false)
  const [open, setOpen] = useState(Boolean(term))
  useEffect(() => { if (term) setOpen(true) }, [term])
  useLayoutEffect(() => {
    const node = body.current?.firstElementChild
    if (!node || !canCut) return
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
