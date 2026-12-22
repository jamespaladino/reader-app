// The Notebook: a book's notes, newest first, set in the body face. A book's AI conversation opens from Ask instead.
import { BookOpen, Copy, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import type { Entry } from '@/library'
import type { NotebookMatch } from '@/highlights'
import type { NotebookRepository } from '@/notebook'
import { type EntryType, type NotebookEntry, type Passage } from '@/notebook/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { EntryDialog, isDerivedTitle, noteText } from './capture'
import { BlankState, ConfirmDelete, Menu, PageLoader } from './common'

const errorText = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback
const entryLabels: Record<EntryType, string> = { conversation: 'Conversation', highlight: 'Note' }

function NotebookText({ text, term }: { text: string; term?: string }) {
  if (!term) return text
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text.split(new RegExp('(' + escaped + ')', 'iu')).map((part, index) =>
    index % 2 ? <mark key={index} data-notebook-match="" className="rounded-sm bg-primary/25 text-foreground">{part}</mark> : part)
}

export function reference({ pageNumber, chapter }: { pageNumber?: number; chapter?: string }) {
  return [chapter, pageNumber && 'p. ' + pageNumber].filter(Boolean).join(' · ')
}

export function passageQuote(passage: Passage, title?: string) {
  const ref = reference(passage)
  return passage.correctedText + (title || ref ? '\n— ' + [title, ref].filter(Boolean).join(', ') : '')
}

// On a book's page the notes are collapsible: nothing shows while they load or when there are none, and a long list is
// cut short with a fade and Show more. A search match opens the list so the matching note can be shown.
export function NotebookView({ notebook, entry, library, match, revision = 0, collapsible = false }: {
  notebook: NotebookRepository; match?: NotebookMatch; revision?: number; collapsible?: boolean
} & ({ entry: Entry; library?: never } | { library: Entry[]; entry?: never })) {
  const bookId = entry?.id
  const books = useMemo(() => new Map(library?.map(item => [item.id, item.book.title])), [library])
  const panel = useRef<HTMLDivElement>(null)
  const [items, setItems] = useState<NotebookEntry[] | null>(null)
  const [passages, setPassages] = useState(new Map<string, Passage>())
  const [loadError, setLoadError] = useState('')
  const [editing, setEditing] = useState<NotebookEntry | null>(null)
  const [deleting, setDeleting] = useState<NotebookEntry | null>(null)
  const [busy, setBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const listId = useId()
  const list = useRef<HTMLUListElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [truncated, setTruncated] = useState(false)

  function added(next: NotebookEntry, passage?: Passage) {
    if (passage) setPassages(current => new Map(current).set(passage.id, passage))
    setItems(current => current && [next, ...current])
  }

  async function load() {
    setLoadError('')
    try {
      // A book's conversation keeps a Notebook entry, but the Notebook doesn't list it.
      const entries = (await (bookId ? notebook.listEntries(bookId) : notebook.listAllEntries())).filter(item => item.type !== 'conversation')
      const found = await notebook.getPassages([...new Set(entries.flatMap(item => item.passageIds))])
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
  const deletingLabel = deleting ? entryLabels[deleting.type].toLowerCase() : ''
  const collapsed = collapsible && !expanded

  useEffect(() => { if (match) setExpanded(true) }, [match])
  useLayoutEffect(() => {
    const node = list.current
    if (!node || !collapsed) return
    const measure = () => setTruncated(node.scrollHeight > node.clientHeight + 1)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [collapsed, visible?.length])

  if (collapsible && !loadError && !visible?.length) return null
  return <div ref={panel} className="flex flex-1 flex-col gap-4">
    {collapsible && <h3>Notes</h3>}
    {loadError ? <BlankState role="alert" title="Couldn't load the Notebook" description={loadError}>
      <Button variant="outline" onClick={() => void load()}>Retry</Button>
    </BlankState> : !visible ? <PageLoader label="Loading Notebook…" />
    // Collapsed, the list clips its overflow; its padding (offset by a negative margin) keeps room for each entry's menu
    // button, which reaches a little past the text.
    : visible.length ? <ul ref={list} id={listId} aria-label={entry ? 'Notebook for ' + entry.book.title : 'Notebook entries'}
      className={'grid gap-12' + (collapsed ? ' -mx-2 -mt-2 max-h-160 overflow-hidden px-2 pt-2' : '') + (collapsed && truncated ? ' mask-b-from-50%' : '')}>
      {visible.map(item => <EntryCard key={item.id} item={item} passages={passages} bookTitle={books.get(item.bookId)}
        term={match?.id === item.id ? match.term : undefined}
        edit={() => setEditing(item)} remove={() => { setDeleteError(''); setDeleting(item) }} />)}
    </ul> : <BlankState icon={<BookOpen />} title="Nothing in the Notebook yet"
      description="Save passages and your thoughts as notes." />}
    {collapsible && (truncated || expanded) && <Button variant="outline" className="self-start max-md:self-center"
      aria-controls={listId} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'Show more'}</Button>}

    {editing && <EntryDialog notebook={notebook} entries={library ?? (entry ? [entry] : [])} editing={editing}
      passage={editing.passageIds[0] ? passages.get(editing.passageIds[0]) : undefined}
      close={() => setEditing(null)} saved={replace} />}
    {deleting && <ConfirmDelete title={`Delete ${deletingLabel}?`}
      description={`This ${deletingLabel} will be deleted from the Notebook.`}
      action={`Delete ${deletingLabel}`} busy={busy} error={deleteError} close={() => setDeleting(null)} confirm={() => void remove()} />}
  </div>
}


// The line at the top of an entry: the book (on pages that show more than one), the date, and any actions.
function EntryMeta({ bookId, bookTitle, createdAt, children }: {
  bookId: string; bookTitle?: string; createdAt?: string; children?: ReactNode
}) {
  const date = createdAt && new Date(createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
  // The hidden first item is a line of note text, so this smaller text shares its baseline.
  return <div className={cn(noteText, "mb-3 flex h-6 items-baseline gap-2 text-muted-foreground *:text-xs before:invisible before:-mr-2 before:w-0 before:content-['.']")}>
    {bookTitle && <a className="min-w-0 truncate hover:underline" href={'#book/' + bookId}>{bookTitle}</a>}
    {bookTitle && date && <span aria-hidden="true">·</span>}
    {date && <time dateTime={createdAt} className="shrink-0">{date}</time>}
    {/* The icon button keeps its size but doesn't make the line taller. On wider screens its icon lines up with the text's
        right edge; on phones the button does, so its icon lines up with the page's icon-only Add button above. */}
    {children && <div className="relative top-px -my-1 -mr-2 ml-auto shrink-0 self-center max-md:mr-0">{children}</div>}
  </div>
}

function EntryCard({ item, passages, bookTitle, term, edit, remove }: {
  item: NotebookEntry; passages: Map<string, Passage>; bookTitle?: string; term?: string
  edit: () => void; remove: () => void
}) {
  const passage = item.type === 'highlight' ? passages.get(item.passageIds[0]) : undefined
  const showTitle = !isDerivedTitle(item, passage)

  async function copy() {
    const text = passage ? passageQuote(passage, bookTitle) : item.title
    try { await navigator.clipboard.writeText(text); toast.success('Copied') }
    catch { toast.error('Could not copy to the clipboard.') }
  }

  // Entries sit straight on the page, separated only by space. Every line is 24px, so baselines are one line apart in the
  // text, one and a half under the book's line (its 12px margin), two across a blank line, and three between entries (the
  // list's 48px gap and the next line).
  return <li className="grid">
      <EntryMeta bookId={item.bookId} bookTitle={bookTitle} createdAt={item.createdAt}>
        <Menu label={entryLabels[item.type] + ' actions'} trigger={<MoreHorizontal />}>
          <DropdownMenuItem onSelect={edit}><Pencil /> Edit</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void copy()}><Copy /> Copy</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={remove}><Trash2 /> Delete</DropdownMenuItem>
        </Menu>
      </EntryMeta>
      {showTitle && <h3 className="font-serif text-lg leading-6 wrap-anywhere"><NotebookText text={item.title} term={term} /></h3>}
      {passage && <blockquote className={cn(noteText, 'preserve-lines min-w-0')}>
        <NotebookText text={passage.correctedText} term={term} />
      </blockquote>}
  </li>
}

