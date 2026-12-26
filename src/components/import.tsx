// Import library: a full-page flow in five steps (add books, match, review, confirm, import). It opens on three choices of
// where the books come from, and a progress bar shows how far along it is.
// Open Library allows about one request a second, so the work is spread out instead of making you wait for it:
// - Match lists the books at once and matches them in batches of several titles per search, the books on screen first,
//   so covers, titles and authors fill in as you look. Continue waits for every book, since matches can't be changed later.
// - Once you leave Match, each matched book's description and details are fetched in the background, through Review,
//   Confirm and after the import. Books already saved get theirs written to the library as they arrive.
// - Importing saves every book in one request.
// The page stays mounted while any of this runs, so leaving it doesn't stop the work.
import { Check, ChevronDown, ChevronLeft, CircleAlert, ClipboardPaste, Command as CommandIcon, Info, FileText, Paperclip, Pause, Pen, Play, RotateCw, Search, X } from 'lucide-react'
import { flushSync } from 'react-dom'
import { Fragment, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react'
import { blankReading, duplicate, localToday, statuses, type Entry, type Metadata, type Reading, type Status } from '../library'
import { enrichMetadata, openLibrarySources } from '../google-books'
import { importIssues, importValues, parseList, type ImportRow } from '../markdown'
import { csvSources, readLibraryCsv, type CsvSource } from '../library-csv'
import { batchSize, bookDetails, findPastedMatch, pastedBatchMatch, searchMany, searchText, type Result } from '../open-library'
import { goodreadsLogo, storyGraphLogo } from './app-logos'
import { Completion, errorMessage, SearchResults } from './book-forms'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupTextarea } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { Choice, ChoicePicker, Choices, Cover, Modal, Page, SearchField, SelectionCheckbox, usePhone, useVisibleArea, WithTooltip } from './common'
import { statusIcons } from './status-icons'
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemSeparator, ItemTitle } from '@/components/ui/item'
import { Progress as ProgressBar } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import { Progress, type JobStatus } from './progress'
import { useJobPause } from './use-job-pause'
import { newId } from '../lib/id'
import { BulkActions } from './bulk-actions'

// A row's match. `match` is the Open Library search result, kept for fetching its details; `book` is what the row
// shows and imports, and `detailed` says whether it has its description and details yet.
// `guess` is the first search result for a book that wasn't matched, offered on its row for the reader to accept.
type Review = { book?: Metadata; match?: Result; guess?: Result; message: string; detailed?: boolean }
type Saving = { done: number; total: number }
type Step = 'source' | 'match' | 'review' | 'confirm' | 'import'
// Where the books come from: another app's export, or a pasted list.
type Origin = CsvSource | 'list'
type Attachment = {
  id: string; name: string; status: 'reading' | 'done' | 'error'; message?: string; rows: Omit<ImportRow, 'id'>[]
}
const steps: { id: Step; label: string }[] = [
  { id: 'source', label: 'Add books' }, { id: 'match', label: 'Match' }, { id: 'review', label: 'Review' }, { id: 'confirm', label: 'Confirm' }, { id: 'import', label: 'Import' },
]
const origins: { id: Origin; label: string; icon: ReactNode }[] = [
  { id: 'Goodreads', label: 'Goodreads', icon: goodreadsLogo },
  { id: 'StoryGraph', label: 'StoryGraph', icon: storyGraphLogo },
  { id: 'list', label: 'Paste a list', icon: <ClipboardPaste aria-hidden="true" /> },
]
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
// A matched book takes Open Library's details, title and authors included, so rough titles (say, from a
// imported file) are corrected. A book kept as entered stays exactly as typed.
// An ISBN from the import names the reader's own edition, so it's kept over the match's.
const matchedBook = (original: Metadata, match?: Metadata): Metadata => match
  ? { ...original, ...match, title: match.title || original.title, authors: match.authors.length ? match.authors : original.authors,
    isbn: original.isbn ?? match.isbn }
  : original
const plural = (count: number, word: string) => count + ' ' + word + (count === 1 ? '' : 's')

// A file's text. PDFs are read on this device, one line per line of text on the page.
async function fileText(file: File) {
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return file.text()
  const [pdfjs, { default: workerSrc }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const pdf = await task.promise
  try {
    const pages: string[] = []
    for (let number = 1; number <= pdf.numPages; number++) {
      const { items } = await (await pdf.getPage(number)).getTextContent()
      let text = '', lastY: number | undefined
      for (const item of items) {
        if (!('str' in item)) continue
        const y = item.transform[5]
        if (lastY !== undefined && Math.abs(y - lastY) > 2 && !text.endsWith('\n')) text += '\n'
        text += item.str + (item.hasEOL ? '\n' : '')
        lastY = y
      }
      pages.push(text)
    }
    return pages.join('\n')
  } finally { await task.destroy() }
}

// A row's status set the way the Library sets one: choosing Read with no completion year fills in this year.
function withStatus(row: ImportRow, status: Status): ImportRow {
  return status === 'finished' && !row.year ? { ...row, status, year: localToday().slice(0, 4), date: '' } : { ...row, status }
}

// A Review row's status: the book page's status picker, with the completion year or date under Read, as a small
// outline button with the status's icon.
function RowStatus({ row, name, disabled, setStatus, change }: {
  row: ImportRow; name: string; disabled: boolean; setStatus: (status: Status) => void; change: (update: Partial<ImportRow>) => void
}) {
  const status = row.status
  const Icon = status ? statusIcons[status] : undefined
  const reading: Reading = { status: status || 'finished', rating: null, started_at: null, finished_year: Number(row.year) || null, finished_at: row.date || null }
  return <ChoicePicker label={'Status for ' + name} value={status} options={statuses} icons={statusIcons} align="end"
    change={setStatus}
    trigger={<Button variant="outline" size="sm" disabled={disabled} aria-label={'Status for ' + name + ': ' + (status ? statuses[status] : 'mixed')}>
      {Icon && <Icon aria-hidden="true" />}{status ? statuses[status] : 'Status'}<ChevronDown className="text-muted-foreground" aria-hidden="true" />
    </Button>}
    details={{ finished: <Completion reading={reading} change={update => change({
      ...('finished_year' in update && { year: update.finished_year ? String(update.finished_year) : '' }),
      ...('finished_at' in update && { date: update.finished_at ?? '' }),
    })} /> }} />
}

// How far along the import is. Every screen moves it on: the opening choices come first, then the five steps, and it's
// full only once the import has finished.
function StepProgress({ current, started, complete, className }: { current: Step; started: boolean; complete: boolean; className?: string }) {
  const index = steps.findIndex(step => step.id === current)
  const total = steps.length + 1
  const screen = started ? index + 2 : 1
  const value = (complete ? total : Math.min(screen, total - 1)) / total * 100
  return <ProgressBar aria-label="Import progress" value={value} aria-valuenow={Math.round(value)} className={className}
    aria-valuetext={complete ? 'Finished' : `Step ${screen} of ${total}: ${steps[index].label}`} />
}

// A checkbox that slides in from the left when selecting starts on phones, pushing the row's content across, and
// slides out again when it ends. `gap` cancels the space after it while hidden: 12px beside headings, 10px in rows,
// where the checkbox also keeps 2px more so it sits 12px from the cover.
function SlideIn({ show, gap, children }: { show: boolean; gap: 'heading' | 'row'; children: ReactNode }) {
  return <span inert={!show} className={'grid shrink-0 transition-[grid-template-columns,opacity,margin] duration-200 ease-out motion-reduce:transition-none '
    + (show ? 'grid-cols-[1fr] opacity-100' + (gap === 'row' ? ' mr-0.5' : '') : 'grid-cols-[0fr] opacity-0 ' + (gap === 'row' ? '-mr-2.5' : '-mr-3'))}>
    <span className="flex min-w-0 items-center overflow-hidden p-0.5 -m-0.5">{children}</span>
  </span>
}

// Progress with the screen to itself: a title, the bar and a count, centred in the area beside the sidebar. Nothing
// overlays the page, so the bar's buttons still work.
function ScreenProgress({ title, label, done, total }: { title: string; label: string; done: number; total: number }) {
  return <ScreenCenter>
    <div role="status" className="grid w-full max-w-sm gap-3 text-center">
      <p className="font-medium">{title}</p>
      <Progress label={label} value={done} max={total} />
      <p className="text-sm text-muted-foreground tabular-nums">{done} of {total}</p>
    </div>
  </ScreenCenter>
}

// Centres its content in the screen beside the sidebar. Only the content takes taps, so the bars around it still work.
function ScreenCenter({ children }: { children: ReactNode }) {
  return <div className="pointer-events-none fixed inset-y-0 right-0 left-(--content-offset) grid place-items-center px-10 max-md:left-0 max-md:px-7">
    <div className="pointer-events-auto grid max-h-[70dvh] w-full justify-items-center overflow-y-auto">{children}</div>
  </div>
}

export function ImportBooks({ entries, addMany, fillDetails, close, report, done }: {
  entries: Entry[]
  // Saves the books in one request; each result is the saved entry, or the error that stopped that book.
  addMany: (items: { book: Metadata; reading: Reading }[]) => Promise<(Entry | Error)[]>
  // Writes details found after a book was saved.
  fillDetails: (entry: Entry, book: Metadata) => Promise<void>
  close: () => void; report: (status: JobStatus | null) => void; done: () => void
}) {
  const [step, setStep] = useState<Step>('source')
  // Nothing is chosen at first, so the page opens on the choices.
  const [origin, setOrigin] = useState<Origin | null>(null)
  const [source, setSource] = useState('')
  const [rows, setRows] = useState<ImportRow[]>([])
  const [review, setReviewState] = useState<Record<number, Review>>({})
  const [selection, setSelection] = useState<ImportRow | null>(null)
  // Books that needed review and were given a match by hand.
  const [resolved, setResolved] = useState<Set<number>>(new Set())
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState<Saving | null>(null)
  const { paused, togglePause, waitUntilResumed, resume } = useJobPause()
  const [openLibraryDown, setOpenLibraryDown] = useState(false)
  const [error, setError] = useState('')
  const [failures, setFailures] = useState<string[]>([])
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const attachInput = useRef<HTMLInputElement>(null)
  const csvInput = useRef<HTMLInputElement>(null)
  const listId = useId()
  const reading = attachments.some(item => item.status === 'reading')
  const [result, setResult] = useState('')
  const [saved, setSaved] = useState<number[]>([])
  const [selected, setSelected] = useState(() => new Set<number>())
  const [bulkActionsOpen, setBulkActionsOpen] = useState(false)
  // On phones the checkboxes stay hidden until Select is tapped; Done hides them again and clears the selection.
  const phone = usePhone()
  const visibleArea = useVisibleArea(phone)
  const [selecting, setSelecting] = useState(false)
  const showChecks = !phone || selecting
  const list = useRef<HTMLDivElement>(null)
  const sourceSection = useRef<HTMLElement>(null)
  const errorAlert = useRef<HTMLDivElement>(null)
  const listInput = useRef<HTMLTextAreaElement>(null)
  const disposed = useRef(false)
  // The background work reads these rather than the render's values, which may be a step behind.
  const reviewNow = useRef(review)
  const savedEntries = useRef(new Map<number, Entry>())
  const inFlight = useRef(new Set<number>())
  const searchAlone = useRef(new Set<number>())
  // Saved books from an earlier import whose details hadn't arrived when another import was started.
  const carried = useRef<{ entered: Metadata; match: Result; entry: Entry }[]>([])
  const visible = useRef(new Set<number>())
  const working = useRef(false)
  // Starting over bumps the generation, so answers for the previous list are dropped.
  const generation = useRef(0)
  const controller = useRef(new AbortController())
  useEffect(() => {
    disposed.current = false
    controller.current = new AbortController()
    return () => {
      disposed.current = true
      controller.current.abort()
    }
  }, [])
  // Each step starts at the top.
  useEffect(() => { window.scrollTo(0, 0) }, [step, origin])
  // An error shows below what caused it, so nothing moves. It's brought into view, clear of the bar of buttons.
  useEffect(() => { if (error) errorAlert.current?.scrollIntoView({ block: 'nearest' }) }, [error])

  // Choosing where the books come from, or going back to the choices. The button used is gone, so focus moves to what
  // replaced it. A pasted list and its files are kept.
  function chooseOrigin(next: Origin | null) {
    setError('')
    flushSync(() => setOrigin(next))
    // On larger screens the box is ready to paste into. On phones that would open the keyboard over the page.
    const target = next === 'list' && !phone ? listInput : sourceSection
    target.current?.focus({ preventScroll: true })
  }

  function setReview(update: Record<number, Review>) {
    reviewNow.current = update
    setReviewState(update)
  }
  function setOutcome(id: number, outcome: Review | undefined) {
    const { [id]: _, ...rest } = reviewNow.current
    setReview(outcome ? { ...rest, [id]: outcome } : rest)
  }

  // Markdown, text and PDF files are read as lists. Each attachment keeps its own books, so removing one removes them.
  async function addAttachments(files: File[]) {
    if (attachInput.current) attachInput.current.value = ''
    if (!files.length) return
    setError('')
    const added: Attachment[] = files.map(file => ({ id: newId(), name: file.name, status: 'reading', rows: [] }))
    setAttachments(current => [...current, ...added])
    const update = (id: string, patch: Partial<Attachment>) =>
      setAttachments(current => current.map(item => item.id === id ? { ...item, ...patch } : item))
    for (const [index, item] of added.entries()) {
      try {
        const rows = parseList(await fileText(files[index]))
        update(item.id, rows.length ? { status: 'done', rows } : { status: 'error', message: 'No books found. Use one book per line.' })
      } catch (cause) { update(item.id, { status: 'error', message: 'Could not read the file. ' + errorMessage(cause) }) }
    }
  }

  const removeAttachment = (id: string) => setAttachments(current => current.filter(entry => entry.id !== id))

  // A Goodreads or StoryGraph export goes straight to Match, with the statuses, dates and ratings it carries.
  async function importCsv(file: File | undefined) {
    if (csvInput.current) csvInput.current.value = ''
    if (!file) return
    // Cleared first, so a second wrong file is announced again.
    setError('')
    try {
      const { rows } = readLibraryCsv(await file.text())
      if (!rows.length) throw new Error('This export has no books in it.')
      begin(rows)
    } catch (cause) { setError(errorMessage(cause)) }
  }

  const books = useMemo(() => new Map(rows.map(row => {
    const { book } = importValues(row)
    return [row.id, matchedBook(book, review[row.id]?.book)]
  })), [rows, review])
  const duplicateIds = useMemo(() => {
    const seen: Metadata[] = entries.map(entry => entry.book)
    const duplicateIds = new Set<number>()
    for (const row of rows) {
      if (saved.includes(row.id)) continue
      const book = books.get(row.id)!
      if (seen.some(existing => duplicate(existing, book))) duplicateIds.add(row.id)
      else seen.push(book)
    }
    return duplicateIds
  }, [rows, books, entries, saved])
  const unsaved = rows.filter(row => !saved.includes(row.id))
  const selectedRows = unsaved.filter(row => selected.has(row.id))
  const candidates = unsaved.filter(row => !duplicateIds.has(row.id))
  const issues = new Map(candidates.map(row => [row.id, importIssues(row)]))
  const blocked = candidates.filter(row => issues.get(row.id)!.length > 0)
  const busy = !!saving
  // The books the background work is for: those still to import, and those this import saved.
  const workRows = rows.filter(row => saved.includes(row.id) || !duplicateIds.has(row.id))
  const toMatch = workRows.filter(row => row.title.trim())
  const checked = toMatch.filter(row => review[row.id]).length
  const toDetail = workRows.filter(row => review[row.id]?.match)
  const detailed = toDetail.filter(row => review[row.id].detailed).length
  const matching = step !== 'source' && !openLibraryDown && checked < toMatch.length
  const detailing = step !== 'source' && step !== 'match' && !openLibraryDown && detailed < toDetail.length
  const unavailable = toMatch.filter(row => review[row.id]?.message === 'Metadata unavailable')
  // Every book starts without a status, so this is guidance rather than an error.
  const reviewReason = blocked.length ? 'Fix the completion year for ' + plural(blocked.length, 'book') + ' to continue.'
    : candidates.length === 0 ? 'Nothing is eligible to import: every book is already in your library.' : ''

  const live = useRef({ step, selection, workRows, entries, openLibraryDown })
  live.current = { step, selection, workRows, entries, openLibraryDown }

  // Pause is only offered while matching, so the background details never stay paused once it's done.
  useEffect(() => { if (!matching && !saving && paused) resume() }, [matching, saving, paused, resume])

  useEffect(() => {
    if (saving) report({ label: paused ? 'Import paused' : 'Importing', done: saving.done, total: saving.total, running: true, paused, togglePause })
    // Book details arriving in the background aren't shown here; only matching, which the import waits for.
    else if (matching) report({
      label: paused ? 'Import paused' : 'Matching books', done: checked, total: toMatch.length, running: true, paused, togglePause,
    })
    else if (result) report({
      label: failures.length ? 'Import finished with issues' : 'Import complete',
      done: saved.length, total: saved.length, running: false, message: result,
    })
    else report(null)
  }, [saving, matching, checked, toMatch.length, result, saved.length, failures.length, report, paused, togglePause])

  // The books on screen are matched first. Rows carry their id in data-row.
  useEffect(() => {
    const root = list.current
    if (!root) return
    const observer = new IntersectionObserver(items => {
      for (const item of items) {
        const id = Number((item.target as HTMLElement).dataset.row)
        if (item.isIntersecting) visible.current.add(id)
        else visible.current.delete(id)
      }
    })
    root.querySelectorAll('[data-row]').forEach(row => observer.observe(row))
    return () => { observer.disconnect(); visible.current.clear() }
  }, [step, rows])

  // One piece of background work at a time, about a second apart, until there is none left. Any change that could
  // add work starts it again. It waits while paused and while a match is being edited.
  useEffect(() => { void work() }, [step, rows, review, selection, openLibraryDown, saved])

  async function work() {
    if (working.current) return
    working.current = true
    try {
      while (!disposed.current) {
        await waitUntilResumed()
        const task = nextTask()
        if (!task) break
        await task()
        await wait(1000)
      }
    } finally { working.current = false }
  }

  function nextTask(): (() => Promise<void>) | undefined {
    const { step, selection, workRows, openLibraryDown } = live.current
    if (selection) return
    if (step !== 'source' && !openLibraryDown) {
      const review = reviewNow.current
      const onScreenFirst = (list: ImportRow[]) => [...list.filter(row => visible.current.has(row.id)), ...list.filter(row => !visible.current.has(row.id))]
      const unchecked = onScreenFirst(workRows.filter(row => row.title.trim() && !review[row.id] && !inFlight.current.has(row.id)))
      const batch = unchecked.filter(row => !searchAlone.current.has(row.id)).slice(0, batchSize)
      if (batch.length) return () => matchBatch(batch)
      if (unchecked.length) return () => matchAlone(unchecked[0])
      const row = step === 'match' ? undefined
        : onScreenFirst(workRows.filter(row => review[row.id]?.match && !review[row.id].detailed && !inFlight.current.has(row.id)))[0]
      if (row) return () => addDetails(row)
    }
    const item = carried.current.shift()
    if (item) return () => fetchDetails(item.match, controller.current.signal).then(book => saveDetails(item.entry, item.entered, book)).catch(() => {})
  }

  // Runs one request's worth of work for some rows, dropping the answer if the list was started over meanwhile.
  async function run(ids: number[], request: (signal: AbortSignal) => Promise<void>) {
    const current = generation.current
    ids.forEach(id => inFlight.current.add(id))
    try { await request(controller.current.signal) }
    catch {
      if (current !== generation.current || controller.current.signal.aborted) return
      // Open Library didn't answer: mark these books and stop until Retry.
      for (const id of ids) setOutcome(id, { message: 'Metadata unavailable' })
      setOpenLibraryDown(true)
    } finally { ids.forEach(id => inFlight.current.delete(id)) }
  }

  // Several books in one search. A book the batch didn't find gets a search of its own later.
  const matchBatch = (batch: ImportRow[]) => run(batch.map(row => row.id), async signal => {
    const current = generation.current
    const results = await searchMany(batch.map(row => importValues(row).book), signal)
    if (current !== generation.current) return
    for (const row of batch) {
      const match = pastedBatchMatch(importValues(row).book, results)
      if (match) setOutcome(row.id, { book: match.book, match, message: 'Matched' })
      else searchAlone.current.add(row.id)
    }
  })

  const matchAlone = (row: ImportRow) => run([row.id], async signal => {
    const current = generation.current
    const { match, guess, message } = await findPastedMatch(importValues(row).book, signal)
    if (current === generation.current) setOutcome(row.id, { book: match?.book, match, guess, message })
  })

  // A matched book's description and details: Open Library's, then Google Books' for any gaps. A book that's already
  // saved gets them written to the library, unless they now make it a copy of another book there.
  const addDetails = (row: ImportRow) => run([row.id], async signal => {
    const current = generation.current
    const outcome = reviewNow.current[row.id]
    const match = outcome.match!
    const book = await fetchDetails(match, signal)
    if (current !== generation.current || reviewNow.current[row.id]?.match !== match) return
    setOutcome(row.id, { ...outcome, book, detailed: true })
    const entry = savedEntries.current.get(row.id)
    if (entry) await saveDetails(entry, importValues(row).book, book)
  })

  async function fetchDetails(match: Result, signal: AbortSignal) {
    const found = await bookDetails(match, signal).catch(cause => { if (signal.aborted) throw cause; return match.book })
    return enrichMetadata(openLibrarySources(found), { signal })
  }

  async function saveDetails(entry: Entry, entered: Metadata, book: Metadata) {
    const full = matchedBook(entered, book)
    if (live.current.entries.some(other => other.id !== entry.id && duplicate(other.book, full))) return
    await fillDetails(entry, full).catch(() => {})
  }

  function retry() {
    for (const row of unavailable) setOutcome(row.id, undefined)
    setOpenLibraryDown(false)
  }

  function toggleSelection(ids: number[]) {
    setSelected(current => {
      const next = new Set(current)
      const remove = ids.every(id => current.has(id))
      for (const id of ids) {
        if (remove) next.delete(id)
        else next.add(id)
      }
      return next
    })
  }

  // The selected rows' status, and the completion year or date of those marked Read, from the Actions menu. It shows
  // each when the selected rows share it.
  const shared = <K extends 'status' | 'year' | 'date'>(list: ImportRow[], key: K): ImportRow[K] | '' =>
    list.length && list.every(row => row[key] === list[0][key]) ? list[0][key] : ''
  const selectedRead = selectedRows.filter(row => row.status === 'finished')

  function setSelectedStatus(status: Status) {
    const ids = new Set(selectedRows.map(row => row.id))
    setRows(current => current.map(row => ids.has(row.id) ? withStatus(row, status) : row))
  }

  function setSelectedCompletion(update: Partial<ImportRow>) {
    const ids = new Set(selectedRows.filter(row => row.status === 'finished').map(row => row.id))
    setRows(current => current.map(row => ids.has(row.id) ? { ...row, ...update } : row))
  }

  // The pasted text and attached files, as one list.
  function startReview() {
    const parsed = [...attachments.flatMap(item => item.status === 'done' ? item.rows : []), ...parseList(source)]
    if (!parsed.length) { setError('No books found. Put one book per line, as Title — Author.'); return }
    begin(parsed)
  }

  function begin(parsed: Omit<ImportRow, 'id'>[]) {
    generation.current++
    searchAlone.current.clear()
    savedEntries.current.clear()
    setError('')
    // A book without a status (any pasted book, or an export's other shelves) starts as Read, and a Read book without
    // a completion year is set to this year.
    setRows(parsed.map((row, id) => withStatus({ ...row, id }, row.status || 'finished')))
    setReview({})
    setResolved(new Set())
    setSaved([])
    setSelected(new Set())
    setResult('')
    setFailures([])
    setOpenLibraryDown(false)
    resume()
    setStep('match')
  }

  function patch(id: number, update: Partial<ImportRow>) {
    setRows(current => current.map(row => row.id === id ? { ...row, ...update } : row))
    if ('title' in update || 'authors' in update) {
      searchAlone.current.delete(id)
      setOutcome(id, undefined)
    }
  }

  // A match chosen by hand. Its details are fetched with the others once you leave Match.
  function selectMatch(row: ImportRow, match: Result) {
    if (needsMatch(row)) setResolved(current => new Set(current).add(row.id))
    setOutcome(row.id, { book: match.book, match, guess: review[row.id]?.guess, message: 'Selected' })
    setSelection(null)
  }

  // Saves every book at once, 100 to a request. Each keeps what matching has found so far; details still on their way
  // are written to the library when they arrive.
  async function runImport() {
    if (reviewReason) return
    setStep('import')
    const batch = candidates
    const failed: string[] = []
    let count = 0
    setError('')
    setFailures([])
    setSaving({ done: 0, total: batch.length })
    for (let offset = 0; offset < batch.length; offset += 100) {
      const chunk = batch.slice(offset, offset + 100)
      const results = await addMany(chunk.map(row => ({
        book: matchedBook(importValues(row).book, reviewNow.current[row.id]?.book), reading: importValues(row).reading,
      }))).catch(cause => chunk.map(() => cause instanceof Error ? cause : new Error(String(cause))))
      if (disposed.current) return
      chunk.forEach((row, index) => {
        const item = results[index]
        if (item instanceof Error || !item) failed.push(row.title + ' — ' + errorMessage(item ?? 'Not saved.'))
        else { savedEntries.current.set(row.id, item); count++ }
      })
      setSaved([...savedEntries.current.keys()])
      setSaving({ done: offset + chunk.length, total: batch.length })
    }
    setSaving(null)
    setResult(plural(count, 'book') + ' imported.')
    setFailures(failed)
  }

  function restart() {
    // Books this import saved that are still waiting for their details keep their place in the queue.
    carried.current.push(...rows.flatMap(row => {
      const outcome = reviewNow.current[row.id], entry = savedEntries.current.get(row.id)
      return outcome?.match && !outcome.detailed && entry ? [{ entered: importValues(row).book, match: outcome.match, entry }] : []
    }))
    generation.current++
    setStep('source'); setOrigin(null); setSource(''); attachments.forEach(item => removeAttachment(item.id)); setRows([]); setReview({}); setSaved([])
    savedEntries.current.clear(); setResult(''); setFailures([]); setError(''); setOpenLibraryDown(false)
  }

  // Books that need a match chosen by hand: those without one, once they're checked or can't be.
  const needsMatch = (row: ImportRow) => !review[row.id]?.book && (!!review[row.id] || !row.title.trim() || openLibraryDown)
  // For the Match step's summary: books Open Library matched, and checked books it couldn't.
  const matchedRows = candidates.filter(row => review[row.id]?.book).length
  const needsReview = candidates.filter(needsMatch).length
  const byStatus = (Object.keys(statuses) as Status[]).map(status => ({ status, count: candidates.filter(row => row.status === status).length }))
  const finishedImport = step === 'import' && !busy && !!result

  // Buttons fixed to the bottom of a phone's screen are shadcn's large size.
  const size = phone ? 'lg' : 'default'
  // Details still on their way keep coming after Import more. Closing the page would stop them, so until they're in,
  // View library leaves it open in the background.
  const finishActions = <>
    <Button size={size} variant="outline" onClick={restart}>Import more</Button>
    {matching || detailing || carried.current.length > 0 ? <Button size={size} asChild><a href="#all">View library</a></Button>
      : <Button size={size} onClick={done}>View library</Button>}
  </>
  const chooseFile = <Button size={size} onClick={() => csvInput.current?.click()}><FileText /> Choose CSV file</Button>

  const back = step === 'source' ? origin && (() => chooseOrigin(null)) : step === 'match' ? () => setStep('source')
    : step === 'review' ? () => setStep('match') : step === 'confirm' ? () => setStep('review') : null
  const backDisabled = step === 'review' && busy

  // The main action, in a bar at the bottom. On larger screens Back (or Cancel, on the opening choices) is at its start;
  // on phones that's in the top bar, and this one also holds the actions that larger screens show in the page: choosing
  // the file, and what to do once finished.
  const action = step === 'source' && !origin ? null
    : step === 'source' && origin !== 'list' ? phone && chooseFile
    : step === 'source' ? <Button size={size} disabled={reading || (!source.trim() && !attachments.some(item => item.status === 'done'))} onClick={startReview}>Continue</Button>
    // Matches can only be changed on this step, so Continue waits until every book has been checked.
    : step === 'match' ? <Button size={size} disabled={matching} onClick={() => setStep('review')}>
      {matching && !paused ? <><Spinner role={undefined} aria-hidden="true" /> Matching <span className="tabular-nums">{checked} of {toMatch.length}</span></> : 'Continue'}
    </Button>
    : step === 'review' ? <Button size={size} disabled={busy || !!reviewReason} onClick={() => setStep('confirm')}>Continue</Button>
    : step === 'confirm' ? <Button size={size} disabled={!!reviewReason} onClick={() => void runImport()}>Start import</Button>
    : finishedImport ? phone && finishActions
    : <Button size={size} variant={phone ? 'outline' : 'ghost'} className="md:-ml-2.5" asChild><a href="#all">Keep browsing</a></Button>
  const leave = phone ? null : back ? <Button variant="outline" disabled={backDisabled} onClick={back}>Back</Button>
    : step === 'source' && <Button variant="ghost" className="-ml-2.5" onClick={close}>Cancel</Button>
  const progress = { current: step, started: step !== 'source' || !!origin, complete: finishedImport }

  // On phones a fixed top bar carries the title, so the page's own header is for screen readers only. The page starts
  // under that bar (its top padding, a 32px row, 16px, the 4px progress bar and 16px), 32px below the progress bar.
  return <Page title="Import library"
    headerClassName="max-md:sr-only"
    className="import-page flex flex-col max-md:-mt-(--bar-top) max-md:pt-[calc(var(--bar-top)_+_68px_+_1rem)]">
    {/* The progress bar sits in the top bar, lined up with the page's content, so it stays in view. */}
    {phone ? <div className="fixed inset-x-0 top-0 z-10 bg-background/95 px-7 pt-(--bar-top) pb-4 backdrop-blur">
      <div className="mb-4 grid h-8 grid-cols-[1fr_auto_1fr] items-center">
        {back ? <Button variant="ghost" size="icon" className="-ml-2" aria-label="Back" disabled={backDisabled} onClick={back}><ChevronLeft /></Button>
          : !progress.started && <Button variant="ghost" className="-ml-2.5 justify-self-start" onClick={close}>Cancel</Button>}
        <span aria-hidden="true" className="col-start-2 font-serif text-lg font-normal leading-tight">Import</span>
      </div>
      <StepProgress {...progress} />
    </div> : <StepProgress {...progress} className="mb-8 max-w-xl" />}

    <div className="flex flex-1 flex-col pb-6 md:pb-20">
      {step === 'source' && <div className="grid grid-cols-1 gap-4">
        {!origin && <ScreenCenter><section ref={sourceSection} tabIndex={-1} aria-label="Where are your books?" className="w-full max-w-xl outline-none">
          <Choices columns={3}>
            {origins.map(({ id, label, icon }) => <Choice key={id} onClick={() => chooseOrigin(id)}>{icon}{label}</Choice>)}
          </Choices>
        </section></ScreenCenter>}
        {/* Another app's library export: choosing the file starts matching straight away. */}
        {origin && origin !== 'list' && <section ref={sourceSection} tabIndex={-1} aria-label={'Import from ' + origin} className="grid justify-items-start gap-4 outline-none">
          <ol className="grid list-decimal gap-2 pl-5 text-sm text-muted-foreground">
            {csvSources[origin].steps.map(text => <li key={text}>{text}</li>)}
          </ol>
          <input ref={csvInput} type="file" hidden aria-label="Library export"
            accept=".csv,text/csv" onChange={event => void importCsv(event.target.files?.[0])} />
          {!phone && chooseFile}
        </section>}
        {origin === 'list' && <section ref={sourceSection} tabIndex={-1} aria-label="Paste a list" className="max-w-xl outline-none"><Field>
          <FieldLabel htmlFor={listId} className="sr-only">Paste a list</FieldLabel>
          <FieldDescription id={listId + '-hint'}>One book per line.</FieldDescription>
          <input ref={attachInput} type="file" multiple hidden aria-label="Files"
            accept=".md,.markdown,.txt,.pdf,text/markdown,text/plain,application/pdf" onChange={event => void addAttachments([...(event.target.files ?? [])])} />
          <InputGroup>
            {/* Attachments sit inside the box, above the pasted text, like files attached to a message. */}
            {attachments.length > 0 && <InputGroupAddon align="block-start" className="cursor-default pb-0 font-normal text-foreground select-auto">
              <ul className="flex w-full flex-wrap gap-2" aria-label="Attached files">
                {attachments.map(item => <li key={item.id} className="max-w-full">
                  <Item variant="outline" size="xs" className={'bg-background ' + (item.status === 'error' ? 'border-destructive/40' : '')}>
                    <ItemMedia variant="icon" role="status" aria-label={item.status === 'reading' ? 'Reading file' : item.status === 'error' ? "Couldn't read" : 'File'}>
                      {item.status === 'reading' ? <Spinner /> : item.status === 'error' ? <CircleAlert className="text-destructive" /> : <FileText />}
                    </ItemMedia>
                    <ItemContent className="min-w-0">
                      <ItemTitle className="block w-full truncate">{item.name}</ItemTitle>
                      {item.status === 'error' && <ItemDescription className="text-destructive">{item.message}</ItemDescription>}
                    </ItemContent>
                    <ItemActions>
                      <Tooltip><TooltipTrigger asChild><Button variant="ghost" size="icon-xs" aria-label={'Remove ' + item.name} disabled={item.status === 'reading'}
                        onClick={() => removeAttachment(item.id)}><X /></Button></TooltipTrigger><TooltipContent>Remove</TooltipContent></Tooltip>
                    </ItemActions>
                  </Item>
                </li>)}
              </ul>
            </InputGroupAddon>}
            {/* Tall enough to look like the place for a list. A long one scrolls inside the box, clear of its edges, and on
              phones the box stops above the button at the bottom, or the keyboard. */}
            <InputGroupTextarea id={listId} ref={listInput} aria-describedby={listId + '-hint'} value={source} className="mt-2 max-h-[50dvh] min-h-40 py-0"
              style={{ maxHeight: visibleArea && `calc(${visibleArea.height}px - var(--safe-top) - env(safe-area-inset-bottom) - 18rem)` }}
              onChange={event => { setSource(event.target.value); setError('') }}
              placeholder={'Walden — Henry David Thoreau\nBeloved — Toni Morrison'} />
            <InputGroupAddon align="block-end" className="pt-3">
              <InputGroupButton variant="outline" size="sm" onClick={() => attachInput.current?.click()}><Paperclip /> Add files</InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
        </Field></section>}
        {error && <div ref={errorAlert} className="max-w-xl scroll-mb-24"><Alert variant="destructive"><CircleAlert /><AlertDescription>{error}</AlertDescription></Alert></div>}
      </div>}

      {step === 'match' && <div className="grid gap-4">
        {/* Alerts are only for what the page doesn't show. The headings count the books, and the button at the bottom counts
          them as they're matched, so those are announced for screen readers alone. */}
        <p role="status" className="sr-only">{matching ? 'Matching books' : plural(matchedRows, 'book') + ' matched' + (needsReview ? `, ${needsReview} to review` : '')}</p>
        {matching && paused && <Alert role="status" className="has-data-[slot=alert-action]:pr-2.5"><Pause />
          <AlertTitle className="pr-24">Matching is paused</AlertTitle>
          <AlertAction className="top-0.5"><Button variant="ghost" onClick={togglePause}><Play /> Resume</Button></AlertAction>
        </Alert>}
        {openLibraryDown && <Alert className="has-data-[slot=alert-action]:pr-2.5"><CircleAlert />
          <AlertTitle className="pr-22">Open Library didn’t respond</AlertTitle>
          <AlertDescription>Retry, or continue and add unmatched books as you entered them.</AlertDescription>
          <AlertAction className="top-0.5"><Button variant="ghost" onClick={retry}><RotateCw /> Retry</Button></AlertAction>
        </Alert>}
        {duplicateIds.size > 0 && <Alert role="status"><Info />
          <AlertTitle>{plural(duplicateIds.size, 'book') + ' already in your library will be skipped'}</AlertTitle>
        </Alert>}
        {/* Books needing review come first, then those matched. While matching runs, the books not checked yet follow;
          if Open Library stops answering, they need review too. A book given a match by hand stays where it is. */}
        <div ref={list} className="grid gap-6">
        {([
          [needsReview ? 'Needs review' : 'Reviewed', candidates.filter(row => needsMatch(row) || resolved.has(row.id)), needsReview],
          ['Matched', candidates.filter(row => review[row.id]?.book && !resolved.has(row.id))],
          ['Matching', candidates.filter(row => !needsMatch(row) && !review[row.id])],
        ] as [string, ImportRow[], number?][]).map(([heading, group, count]) => group.length > 0 && <section key={heading === 'Reviewed' ? 'Needs review' : heading}>
        <div className="import-bulk border-b"><h2 className="font-sans text-sm font-medium">{heading} <span className="font-normal text-muted-foreground tabular-nums">({count || group.length})</span></h2></div>
        <ItemGroup className="gap-0 has-data-[size=sm]:gap-0">
          {group.map((row, index) => {
            const outcome = review[row.id]
            const entered = importValues(row).book
            const findMatch = () => { setSelection(row); setQuery(searchText(entered)) }
            const book = outcome?.book
            const guess = outcome?.guess
            const problem = needsMatch(row) && !guess && (!row.title.trim() ? 'Needs a match'
              : !outcome || outcome.message === 'Metadata unavailable' ? "Couldn't check"
              : outcome.message === 'No match found' ? 'No match found' : 'Needs a match')
            const shown = book ?? guess?.book ?? entered
            return <Fragment key={row.id}>{index > 0 && <ItemSeparator className="my-0" />}<Item size="sm" className="px-0" data-row={row.id}>
              <ItemMedia className="shrink-0 self-start"><Cover book={shown} size="sm" /></ItemMedia>
              <ItemContent className="min-w-0">
                <ItemTitle className="wrap-anywhere">{shown.title || 'Untitled'}</ItemTitle>
                <ItemDescription>{shown.authors.join(', ') || 'No author'}</ItemDescription>
                {guess && <ItemDescription className="wrap-anywhere">Your list: {[entered.title, entered.authors.join(', ')].filter(Boolean).join(' — ')}</ItemDescription>}
              </ItemContent>
              {/* Only a book with a problem is marked. A matched one is the normal state, so it only gets the pencil.
                A guess can be accepted here; its button keeps its space afterwards, so the row doesn't change height. */}
              <ItemActions className="-mr-1.5">
                {problem && <WithTooltip text={problem}><span role="img" aria-label={problem} className="grid size-7 place-items-center"><CircleAlert className="size-4 text-destructive" /></span></WithTooltip>}
                {guess && <Button variant="outline" size="sm" className={cn('mr-1', book && 'invisible')} aria-label={'Use ' + guess.book.title} onClick={() => selectMatch(row, guess)}>Use</Button>}
                {problem || guess || book ? <WithTooltip text="Edit match"><Button variant="ghost" size="icon-sm" aria-label={'Edit match for ' + (row.title || 'untitled book')} onClick={findMatch}><Pen /></Button></WithTooltip>
                  : <span className="grid size-7 place-items-center"><Spinner role="img" aria-label="Matching" className="text-muted-foreground" /></span>}
              </ItemActions>
            </Item></Fragment>
          })}
        </ItemGroup>
        </section>)}
        </div>
      </div>}

      {step === 'review' && <div className="grid gap-4">
        {reviewReason && !busy && <Alert><CircleAlert /><AlertDescription>{reviewReason}</AlertDescription></Alert>}
        {selectedRows.length > 0 && <div className="library-selection import-selection" role="group" aria-label="Bulk actions for selected books">
          <span role="status" className="muted mr-2">{selectedRows.length} selected</span>
          <Button variant="outline" disabled={busy} aria-haspopup="dialog" onClick={() => setBulkActionsOpen(true)}>
            <CommandIcon /> Actions
          </Button>
          {bulkActionsOpen && <BulkActions title="Import actions" count={selectedRows.length} close={() => setBulkActionsOpen(false)}
            status={shared(selectedRows, 'status')} setStatus={setSelectedStatus}
            completion={{ ...blankReading, status: 'finished', finished_year: Number(shared(selectedRead, 'year')) || null, finished_at: shared(selectedRead, 'date') || null }}
            changeCompletion={update => setSelectedCompletion({
              ...('finished_year' in update && { year: update.finished_year ? String(update.finished_year) : '' }),
              ...('finished_at' in update && { date: update.finished_at ?? '' }),
            })} />}
          <Button size="icon" variant="ghost" aria-label="Clear selection" title="Clear selection" disabled={busy} onClick={() => setSelected(new Set())}><X size={19} /></Button>
        </div>}
        <div>
        <div className="import-bulk border-b">
          <SlideIn show={showChecks} gap="heading"><SelectionCheckbox label="Select all rows" ids={candidates.map(row => row.id)} selected={selected} disabled={busy} toggle={toggleSelection} /></SlideIn>
          <h2 className="font-sans text-sm font-medium">Books <span className="font-normal text-muted-foreground tabular-nums">({candidates.length})</span></h2>
          {phone && <Button variant="ghost" className="-my-1.5 -mr-2.5 ml-auto" disabled={busy} aria-pressed={selecting}
            onClick={() => { if (selecting) setSelected(new Set()); setSelecting(!selecting) }}>{selecting ? 'Done' : 'Select books'}</Button>}
        </div>
        <div className="import-list" ref={list}>
          {/* Books already in the library are skipped, so they aren't listed here. */}
          <ItemGroup className="gap-0 has-data-[size=sm]:gap-0">
            {candidates.map((row, index) => {
              const shown = review[row.id]?.book ?? importValues(row).book
              const name = row.title || 'untitled book'
              return <Fragment key={row.id}>{index > 0 && <ItemSeparator className="my-0" />}<Item size="sm" className="px-0" data-row={row.id}>
                <SlideIn show={showChecks} gap="row"><SelectionCheckbox label={'Select ' + name} ids={[row.id]} selected={selected} disabled={busy} toggle={toggleSelection} /></SlideIn>
                <ItemMedia className="shrink-0 self-start"><Cover book={shown} size="sm" /></ItemMedia>
                <ItemContent className="min-w-0">
                  <ItemTitle className="wrap-anywhere">{shown.title || 'Untitled'}</ItemTitle>
                  <ItemDescription>{shown.authors.join(', ') || 'No author'}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <RowStatus row={row} name={name} disabled={busy} setStatus={status => patch(row.id, withStatus(row, status))} change={update => patch(row.id, update)} />
                </ItemActions>
              </Item></Fragment>
            })}
          </ItemGroup>
        </div>
        </div>
      </div>}

      {step === 'confirm' && <div className="grid gap-6">
        {/* A card for the total and one for each reading status; books already in the library are listed below. */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[{ label: 'Books to import', count: candidates.length }, ...byStatus.map(({ status, count }) => ({ label: statuses[status], count }))]
            .map(({ label, count }) => <Card key={label}><CardHeader><CardDescription>{label}</CardDescription>
              <CardTitle className="font-serif text-4xl font-normal tabular-nums">{count}</CardTitle></CardHeader></Card>)}
        </div>
        {/* Books already in the library: a card like the others, with an accordion below a divider that lists them. */}
        {duplicateIds.size > 0 && <Card>
          <CardHeader><CardDescription>Already in your library</CardDescription>
            <CardTitle className="font-serif text-4xl font-normal tabular-nums">{duplicateIds.size}</CardTitle></CardHeader>
          <CardFooter className="flex-col items-stretch bg-transparent py-0">
            <Accordion type="single" collapsible>
              <AccordionItem value="skipped">
                <AccordionTrigger className="items-center font-sans text-sm font-normal text-muted-foreground">Skipped</AccordionTrigger>
                <AccordionContent className="text-muted-foreground">
                  <ul className="grid gap-1">
                    {rows.filter(row => duplicateIds.has(row.id)).map(row => {
                      const author = importValues(row).book.authors[0]
                      return <li key={row.id}><span className="text-foreground">{row.title}</span>{author && ' · ' + author}</li>
                    })}
                  </ul>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </CardFooter>
        </Card>}
      </div>}

      {step === 'import' && <div className="grid gap-6">
        {saving && <ScreenProgress title={paused ? 'Paused' : 'Importing books'} label="Saving books" done={saving.done} total={saving.total} />}
        {finishedImport && <ScreenCenter>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">{failures.length ? <CircleAlert /> : <Check />}</EmptyMedia>
              <EmptyTitle>{result}</EmptyTitle>
              <EmptyDescription>{failures.length ? plural(failures.length, 'book') + " couldn't be imported. The rest are in your library."
                : 'Your books are in your library.'}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              {failures.length > 0 && <Alert variant="destructive" className="text-left"><AlertDescription>
                <ul className="list-disc pl-5">{failures.map(message => <li key={message}>{message}</li>)}</ul>
              </AlertDescription></Alert>}
              {!phone && <div className="flex flex-wrap justify-center gap-2">{finishActions}</div>}
            </EmptyContent>
          </Empty>
        </ScreenCenter>}
      </div>}
    </div>

    {/* The buttons sit in a bar fixed to the bottom, and the page scrolls under it. On phones they
      share the full width, and the bar rises above the keyboard. On larger screens the bar is beside the sidebar, lined
      up with the page's content. */}
    {(leave || action) && <div style={{ bottom: visibleArea?.below }}
      className="fixed right-0 bottom-0 left-(--content-offset) z-10 border-t bg-background/95 backdrop-blur max-md:left-0 max-md:px-7 md:px-[clamp(1.65rem,4vw,4.4rem)]">
      <div className={'mx-auto flex max-w-(--page-width) items-center justify-between gap-2 py-3 max-md:*:flex-1'
        + (visibleArea?.below ? '' : ' max-md:pb-[max(.75rem,env(safe-area-inset-bottom))]')}>
        {leave}{action}
      </div>
    </div>}

    {selection && <Modal title="Edit match" description={selection.title} close={() => setSelection(null)} className="h-[min(600px,90dvh)]">
      <SearchField aria-label="Search for a matching book" value={query} onChange={e => setQuery(e.target.value)} />
      <SearchResults query={query} select={match => selectMatch(selection, match)} fill />
    </Modal>}
  </Page>
}
