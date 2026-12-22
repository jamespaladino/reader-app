import { ChevronLeft, Barcode, Calendar, FileText, Hash, MessageCircle, MoreHorizontal, PenLine, Star, Tag, Trash2 } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { changeStatus, readingFields, statuses, type Entry, type Reading, type Status } from '../library'
import { zeroWeights, type classification } from '../insights/classification'
import { ArchetypeWeightRows } from './archetype-weights'
import { Completion, errorMessage } from './book-forms'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { PopoverAnchor } from '@/components/ui/popover'
import type { NotebookMatch } from '@/highlights'
import type { NotebookRepository } from '@/notebook'
import { NotebookView } from './notebook'
import { ConversationView } from './conversation-loader'
import { EntryDialog } from './capture'
import { statusIcons } from './status-icons'
import { BookInfo, ChoicePicker, Cover, CoverPicture, backdropCover, FormField, keepCover, Menu, MenuSub, useCoverColor } from './common'

const ratings = [1, 2, 3, 4, 5] as const

// The book page's main actions: the whole tile is the button, with the icon in a card and the label below it.
const tile = 'h-auto w-24 flex-col gap-1.5 p-0 hover:bg-transparent aria-expanded:bg-transparent focus-visible:border-transparent dark:hover:bg-transparent'
const tileCard = 'flex h-14 w-24 items-center justify-center rounded-xl border transition-colors group-focus-visible/button:border-ring'
// Note and Ask are a see-through, frosted version of the filled Status card, so Status stays first.
const glassCard = tileCard + ' border-primary/10 bg-primary/15 backdrop-blur-md group-hover/button:bg-primary/25 group-aria-expanded/button:bg-primary/25'
const filledCard = tileCard + ' border-primary bg-primary text-primary-foreground group-hover/button:bg-primary/80'

// A tile: its card, with the label under it. With `anchor`, a popover the tile opens is placed against the card, not
// the whole tile with its label.
function TileContent({ icon, label, filled = false, anchor = false }: { icon: ReactNode; label: string; filled?: boolean; anchor?: boolean }) {
  const card = <span className={filled ? filledCard : glassCard}>{icon}</span>
  return <>{anchor ? <PopoverAnchor asChild>{card}</PopoverAnchor> : card}<span className="font-normal">{label}</span></>
}

// The Artist, Warrior and Philosopher percentages on a book's page are hidden for now; set to true to show them again.
const showArchetypeWeights = false

export function BookDetail({ entry, back, backLabel = 'Library', remove, updateReading, classifiedMetadata, notebook, notebookRevision, notebookMatch }: {
  classifiedMetadata?: Pick<ReturnType<typeof classification>, 'genres' | 'subjects' | 'weights'>; entry: Entry; notebook: NotebookRepository; notebookRevision: number; notebookMatch?: NotebookMatch; back: () => void; backLabel?: string; remove: () => void; updateReading: (reading: Partial<Reading>) => Promise<void>
}) {
  const [adding, setAdding] = useState(false)
  // Whether the title heading has scrolled up behind the top bar.
  const topBar = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [titleHidden, setTitleHidden] = useState(false)
  useEffect(() => {
    const node = heading.current, bar = topBar.current
    if (!node || !bar) return
    // Measured against the bar as it is now, since it's taller on phones (where it also covers the safe area).
    // Checked on the next frame, once the page has laid out after a scroll or resize.
    let frame = 0
    const check = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setTitleHidden(node.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom))
    }
    check()
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', check); window.removeEventListener('resize', check) }
  }, [])
  // On phones the cover, blurred, colours the top of the page down to just past the Status, Note and Ask buttons, where
  // it fades out. Its height follows those buttons as the title wraps or the window changes.
  const backdrop = useRef<HTMLDivElement>(null)
  const actions = useRef<HTMLElement>(null)
  const [backdropHeight, setBackdropHeight] = useState<number>()
  useLayoutEffect(() => {
    const area = backdrop.current, end = actions.current
    if (!area || !end) return
    const measure = () => setBackdropHeight(end.getBoundingClientRect().bottom - area.getBoundingClientRect().top + 96)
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
  const coverColor = useCoverColor(backdropUrl)
  const hasInfo = Boolean(info.description || info.publication_year || info.isbn || info.page_count || genres.length || subjects.length)
  const StatusIcon = statusIcons[reading.status]
  function selectStatus(status: Status) {
    if (reading.status === status) return
    const { finished_at, finished_year } = changeStatus(reading, status)
    changeReading({ status, finished_at, finished_year })
  }
  // The shared page layout (the same width, centring and phone inset as every page); the book page brings its own
  // header, so it uses the class rather than Page.
  return <div className="page detail-page" style={coverColor ? { '--cover-color': coverColor } as CSSProperties : undefined}>
    {coverColor && !titleHidden && <div aria-hidden="true" className="detail-status-bar md:hidden" />}
    <div ref={backdrop} aria-hidden="true" className="detail-backdrop md:hidden" data-tinted={coverColor ? true : undefined} style={{ height: backdropHeight }}>
      {backdropUrl && <CoverPicture key={backdropUrl} url={backdropUrl} onLoad={event => keepCover(backdropUrl, event.currentTarget)} />}
    </div>
    <div ref={topBar} className="detail-top-bar" data-solid={titleHidden || undefined}>
      {/* On phones Back is the chevron alone, as in the app's other phone top bars. */}
      {/* Back returns to the page the book was opened from, and names it. */}
      <Button variant="ghost" className="back-button max-md:hidden" onClick={back}><ChevronLeft size={17} /> {backLabel}</Button>
      <Button variant="ghost" size="icon" className="-ml-2 justify-self-start md:hidden" aria-label={'Back to ' + backLabel} onClick={back}><ChevronLeft /></Button>
      {/* On phones, where the bar stays at the top, the title shows once the heading has scrolled by: the same type as Add a
          book's top bar. It's only for sighted readers; the page's h1 names the book for everyone. */}
      <p aria-hidden="true" className={cn('truncate text-center font-serif text-lg font-normal leading-tight transition-opacity duration-150 md:hidden',
        titleHidden ? 'opacity-100' : 'pointer-events-none opacity-0')}>{info.title}</p>
      <div className="detail-title-actions">
        {readingSave && !readingSave.startsWith('Could') && <p className="text-sm text-muted-foreground" role="status">{readingSave}</p>}
        <Menu trigger={<MoreHorizontal size={20} />} label="Book actions">
          <MenuSub icon={<Star />} label={reading.rating ? `Rating · ${reading.rating}/5` : 'Rating'}>
            <DropdownMenuRadioGroup value={String(reading.rating ?? 0)} onValueChange={value => changeReading({ rating: Number(value) || null })}>
              {ratings.map(rating => <DropdownMenuRadioItem key={rating} value={String(rating)}
                aria-label={rating + ' out of 5 stars'}>
                <span className="detail-rating-stars" aria-hidden="true">
                  {ratings.map(star => <Star key={star} size={14} fill={star <= rating ? 'currentColor' : 'none'} />)}
                </span>
                <span>{rating}</span>
              </DropdownMenuRadioItem>)}
              <DropdownMenuSeparator />
              <DropdownMenuRadioItem value="0">Clear rating</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </MenuSub>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={remove}><Trash2 /> Remove from library</DropdownMenuItem>
        </Menu>
      </div>
    </div>
    <div className="detail-layout">
      <header className="detail-header">
        <h1 ref={heading}>{info.title}</h1>
        {info.authors.length > 0 && <p className="muted">{info.authors.join(', ')}</p>}
        <section ref={actions} className="detail-section detail-reading" aria-label="Reading details">
          <div className="flex justify-center gap-4 md:@xl/detail:justify-start md:@xl/detail:gap-6" role="group" aria-label="Status, notes and questions">
            {/* The same status picker as Add book: radio rows, with the completion date under Read. */}
            <ChoicePicker label="Status" value={reading.status} options={statuses} icons={statusIcons} change={selectStatus}
              trigger={<Button variant="ghost" className={tile} aria-label={`Status: ${statuses[reading.status]}`}>
                <TileContent filled anchor icon={<StatusIcon className="size-5" aria-hidden="true" />} label={statuses[reading.status]} />
              </Button>}
              details={{ finished: <Completion reading={reading} change={changeReading} /> }} />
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

