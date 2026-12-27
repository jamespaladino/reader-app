import { ChevronLeft, Barcode, Calendar, FileText, Hash, MessageCircle, MoreHorizontal, PenLine, Star, Tag, Trash2 } from 'lucide-react'
import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { markStatus, ratingText, readingFields, statuses, type Entry, type Reading } from '../library'
import { zeroWeights, type classification } from '../insights/classification'
import { ArchetypeWeightRows } from './archetype-weights'
import { errorMessage } from './book-forms'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { PopoverAnchor } from '@/components/ui/popover'
import type { NotebookMatch } from '@/highlights'
import type { NotebookRepository } from '@/notebook'
import { NotebookView } from './notebook'
import { ConversationView } from './conversation-loader'
import { EntryDialog } from './capture'
import { StatusPicker } from './mark-book'
import { statusIcons } from './status-icons'
import { BookInfo, Cover, CoverBlur, backdropCover, FormField, Menu, useCoverTint } from './common'

// The book page's main actions: the whole tile is the button, with the icon in a card and the label below it.
const tile = 'h-auto w-24 flex-col gap-1.5 p-0 hover:bg-transparent aria-expanded:bg-transparent focus-visible:border-transparent dark:hover:bg-transparent'
const tileCard = 'flex h-14 w-24 items-center justify-center rounded-xl border transition-colors group-focus-visible/button:border-ring'
// Note and Ask are a see-through, frosted version of the filled Status card, so Status stays first.
const glassCard = tileCard + ' border-primary/10 bg-primary/15 backdrop-blur-md group-hover/button:bg-primary/25 group-aria-expanded/button:bg-primary/25'
const filledCard = tileCard + ' border-primary bg-primary text-primary-foreground group-hover/button:bg-primary/80'

// A tile: its card, with the label under it. A popover that a filled tile opens is placed against the card, not the whole
// tile with its label.
function TileContent({ icon, label, filled = false }: { icon: ReactNode; label: string; filled?: boolean }) {
  const card = <span className={filled ? filledCard : glassCard}>{icon}</span>
  return <>{filled ? <PopoverAnchor asChild>{card}</PopoverAnchor> : card}<span className="font-normal">{label}</span></>
}

function TileRating({ rating }: { rating: number }) {
  return <span className="flex items-center gap-1.5 text-base font-medium tabular-nums" aria-hidden="true">
    <Star className="size-4" fill="currentColor" />{ratingText(rating)}
  </span>
}

// The Artist, Warrior and Philosopher percentages on a book's page are hidden for now; set to true to show them again.
const showArchetypeWeights = false

export function BookDetail({ entry, back, backLabel = 'Library', remove, updateReading, classifiedMetadata, notebook, notebookRevision, notebookMatch }: {
  classifiedMetadata?: Pick<ReturnType<typeof classification>, 'genres' | 'subjects' | 'weights'>; entry: Entry; notebook: NotebookRepository; notebookRevision: number; notebookMatch?: NotebookMatch; back: () => void; backLabel?: string; remove: () => void; updateReading: (reading: Partial<Reading>) => Promise<void>
}) {
  const [adding, setAdding] = useState(false)
  // On phones the cover, blurred, colours the top of the page down to just past the Status, Note and Ask buttons, where
  // it fades out. Its height follows those buttons as the title wraps or the window changes.
  const actions = useRef<HTMLElement>(null)
  const [backdropHeight, setBackdropHeight] = useState<number>()
  useLayoutEffect(() => {
    const end = actions.current
    if (!end) return
    const measure = () => setBackdropHeight(end.getBoundingClientRect().bottom + window.scrollY + 96)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(document.body)
    return () => observer.disconnect()
  }, [])
  const [asking, setAsking] = useState(false)
  const [notebookVersion, setNotebookVersion] = useState(0)
  const [readingDraft, setReadingDraft] = useState<Partial<Reading>>({})
  const [readingSave, setReadingSave] = useState('')
  const reading = { ...readingFields(entry), ...readingDraft }
  const queuedReading = useRef<Partial<Reading>>({})
  const savingReading = useRef(false)
  const updateRef = useRef(updateReading)
  updateRef.current = updateReading
  async function saveReading() {
    if (savingReading.current || !Object.keys(queuedReading.current).length) return
    savingReading.current = true
    setReadingSave('Saving…')
    try {
      while (Object.keys(queuedReading.current).length) {
        const patch = queuedReading.current
        queuedReading.current = {}
        try { await updateRef.current(patch) }
        catch (cause) {
          queuedReading.current = { ...patch, ...queuedReading.current }
          throw cause
        }
      }
      setReadingDraft({})
      setReadingSave('')
    } catch (cause) {
      setReadingSave('Could not save reading details. ' + errorMessage(cause))
    } finally { savingReading.current = false }
  }

  function changeReading(patch: Partial<Reading>) {
    if (patch.finished_at && !/^\d{4}-\d{2}-\d{2}$/.test(patch.finished_at)) return
    if (patch.finished_year != null && (!Number.isInteger(patch.finished_year) || patch.finished_year < 1 || patch.finished_year > 9999)) return
    setReadingDraft(current => ({ ...current, ...patch }))
    queuedReading.current = { ...queuedReading.current, ...patch }
    void saveReading()
  }

  const info = entry.book
  const { genres, subjects } = classifiedMetadata ?? info
  // About is left out when there's nothing to say about the book.
  const aboutId = useId()
  // Chosen once per cover, so the backdrop doesn't change when the large cover loads.
  const backdropUrl = useMemo(() => info.cover_url && /^https?:\/\//i.test(info.cover_url) ? backdropCover(info.cover_url) : '', [info.cover_url])
  const tint = useCoverTint(backdropUrl)
  // On phones it also shows above the page, behind the status bar (see styles.css), so it goes on <html>.
  useLayoutEffect(() => {
    if (!tint) return
    const root = document.documentElement
    const properties = { '--cover-color': tint.color, '--cover-light': String(tint.light), '--cover-dark': String(tint.dark) }
    root.dataset.cover = ''
    Object.entries(properties).forEach(([name, value]) => root.style.setProperty(name, value))
    return () => { delete root.dataset.cover; Object.keys(properties).forEach(name => root.style.removeProperty(name)) }
  }, [tint])
  const hasInfo = Boolean(info.description || info.publication_year || info.isbn || info.page_count || genres.length || subjects.length)
  const StatusIcon = statusIcons[reading.status]
  const rated = reading.status === 'finished' ? reading.rating : null
  // The shared page layout (the same width, centring and phone inset as every page); the book page brings its own
  // header, so it uses the class rather than Page.
  return <div className="page detail-page">
    <div aria-hidden="true" className="detail-backdrop md:hidden" style={{ height: backdropHeight }}>
      {backdropUrl && <CoverBlur url={backdropUrl} height={backdropHeight} />}
    </div>
    <div className="detail-top-bar">
      {/* On phones Back is the chevron alone, as in the app's other phone top bars. */}
      {/* Back returns to the page the book was opened from. */}
      <Button variant="ghost" className="back-button max-md:hidden" onClick={back}><ChevronLeft size={17} /> Back</Button>
      <Button variant="ghost" size="icon" className="-ml-2 md:hidden" aria-label={'Back to ' + backLabel} onClick={back}><ChevronLeft /></Button>
      <div className="detail-title-actions">
        {readingSave && !readingSave.startsWith('Could') && <p className="text-sm text-muted-foreground" role="status">{readingSave}</p>}
        <Menu trigger={<MoreHorizontal size={20} />} label="Book actions">
          <DropdownMenuItem variant="destructive" onSelect={remove}><Trash2 /> Remove from library</DropdownMenuItem>
        </Menu>
      </div>
    </div>
    <div className="detail-layout">
      <header className="detail-header">
        <h1>{info.title}</h1>
        {info.authors.length > 0 && <p className="muted">{info.authors.join(', ')}</p>}
        <section ref={actions} className="detail-section detail-reading" aria-label="Reading details">
          <div className="flex justify-center gap-4 md:@xl/detail:justify-start md:@xl/detail:gap-6" role="group" aria-label="Status, notes and questions">
            <StatusPicker status={reading.status} reading={reading} change={changeReading}
              setStatus={status => changeReading(markStatus(reading, status))}
              trigger={<Button variant="ghost" className={tile} aria-label={`Status: ${statuses[reading.status]}${rated ? `, ${rated} out of 5 stars` : ''}`}>
                {/* A rated book shows its rating in place of the tick. */}
                <TileContent filled icon={rated ? <TileRating rating={rated} /> : <StatusIcon className="size-5" aria-hidden="true" />} label={statuses[reading.status]} />
              </Button>} />
            <Button variant="ghost" className={tile} onClick={() => setAdding(true)}>
              <TileContent icon={<PenLine className="size-5" aria-hidden="true" />} label="Note" />
            </Button>
            <Button variant="ghost" className={tile} onClick={() => setAsking(true)}>
              <TileContent icon={<MessageCircle className="size-5" aria-hidden="true" />} label="Ask" />
            </Button>
          </div>
          {readingSave.startsWith('Could') && <div className="notes-status">
            <p className="error" role="alert">{readingSave}</p><Button variant="outline" onClick={() => void saveReading()}>Retry</Button>
          </div>}
        </section>
      </header>
      <div className="detail-sidebar">
        <Cover book={info} />
      </div>
      <div className="detail-body">
        {showArchetypeWeights && <section className="detail-section" aria-label="Archetype classification">
          <div className="classification-summary">
            <ArchetypeWeightRows weights={classifiedMetadata?.weights ?? zeroWeights()} />
          </div>
        </section>}
        {/* The book's notes, if it has any, then its details. */}
        <NotebookView collapsible revision={notebookRevision + notebookVersion} entry={entry} notebook={notebook} match={notebookMatch} />
        {hasInfo && <section className="flex flex-col gap-4" aria-labelledby={aboutId}>
          <h3 id={aboutId}>About</h3>
          <BookInfo book={info} genres={genres} subjects={subjects} />
        </section>}
      </div>
    </div>
    {adding && <EntryDialog notebook={notebook} entries={[entry]} close={() => setAdding(false)}
      saved={item => {
        setNotebookVersion(version => version + 1)
        toast.success('Note saved')
      }} />}
    {asking && <ConversationView notebook={notebook} book={entry} close={() => setAsking(false)}
      changed={() => setNotebookVersion(version => version + 1)} />}
  </div>
}

