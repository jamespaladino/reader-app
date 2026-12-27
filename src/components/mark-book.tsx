// Marking a book, the same way everywhere: a sheet on phones and a popover on larger screens, from a button showing the
// book's status. To Read and Reading apply and close it. Read applies, then asks for the date and rating in the same
// place. Each change applies as it's made. The bulk Actions menus show the same Read step.
import { format, parse } from 'date-fns'
import { Check, ChevronDown, ChevronLeft } from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { localToday, ratingText, statuses, type Reading, type Status } from '@/library'
import { cn } from '@/lib/utils'
import { Modal, PartStar, usePhone } from './common'
import { statusIcons } from './status-icons'

const ratings = [1, 2, 3, 4, 5] as const
const inRange = (rating: number) => Math.max(0, Math.min(ratings.length, rating))

// The sheet's content. Its title is part of each step, so it moves up into the space a sheet without a header leaves.
export const markSheet = 'shrink-0 pb-[env(safe-area-inset-bottom)] max-md:-mt-2'

// The chosen date is quieter than Done. The others have no fill, so it still stands out from them.
const pill = (chosen: boolean) => ({
  size: 'lg', variant: chosen ? 'secondary' : 'outline',
  className: cn('w-full rounded-full px-1', !chosen && 'bg-transparent font-normal dark:bg-transparent'),
} as const)

// A pill that opens the device's own picker: the picker's control lies over it, unseen, and takes the tap and focus. The
// control keeps focus after its picker closes, so the focus border shows only for the keyboard. The press stops here so
// that the sheet doesn't take it as the start of a drag.
function PickerPill({ chosen, label, children }: { chosen: boolean; label: string; children: ReactNode }) {
  const [tapped, setTapped] = useState(false)
  const look = pill(chosen)
  return <div className="group/pill relative" onPointerDown={event => { event.stopPropagation(); setTapped(true) }}
    onKeyDown={() => setTapped(false)} onBlur={() => setTapped(false)}>
    <Button asChild {...look} className={cn(look.className, !tapped && 'group-has-focus-visible/pill:border-ring')}>
      <span aria-hidden="true">{label}</span>
    </Button>
    {children}
  </div>
}
const picker = 'absolute inset-0 size-full cursor-pointer opacity-0'

// Asks for the date picker outright, as some browsers only focus the field when it's tapped. It's refused where the
// app is shown inside another site's page, and there the tap itself has to open it.
function openPicker(input: HTMLInputElement) {
  try { input.showPicker() } catch { /* The tap opens it. */ }
}

const stars = (count: number) => count === 1 ? '1 star' : count + ' stars'

// Tap a star for a whole rating, or drag across them for quarters, left past the first for none. Tapping the current
// rating clears it, and the left and right arrow keys move by a quarter. The rating is written above, where a
// finger doesn't cover it, and the star under a drag grows.
function RatingStars({ rating, change }: { rating: number | null; change: (rating: number | null) => void }) {
  const row = useRef<HTMLDivElement>(null)
  // Where a press began, and whether it has since moved far enough to be a drag.
  const press = useRef<{ x: number; dragging: boolean }>(undefined)
  const [dragged, setDragged] = useState<number>()
  const shown = dragged ?? rating ?? 0

  function ratingAt(x: number) {
    const { left, width } = row.current!.getBoundingClientRect()
    return inRange(Math.ceil((x - left) / width * ratings.length * 4) / 4)
  }
  function move(event: PointerEvent) {
    if (!press.current) return
    if (!press.current.dragging) {
      if (Math.abs(event.clientX - press.current.x) < 6) return
      row.current!.setPointerCapture(event.pointerId)
      press.current.dragging = true
    }
    setDragged(ratingAt(event.clientX))
  }
  function end(event: PointerEvent, save: boolean) {
    if (save && press.current?.dragging) change(ratingAt(event.clientX) || null)
    setDragged(undefined)
    // The click that can follow a drag comes before this, and is ignored.
    const ended = press.current
    setTimeout(() => { if (press.current === ended) press.current = undefined })
  }
  function nudge(event: KeyboardEvent) {
    const by = event.key === 'ArrowRight' ? 0.25 : event.key === 'ArrowLeft' ? -0.25 : 0
    if (!by) return
    event.preventDefault()
    change(inRange((rating ?? 0) + by) || null)
  }

  return <div className="grid justify-items-center gap-2">
    <p className="grid justify-items-center" aria-live="polite">
      <span className={cn('text-base font-medium tabular-nums', !shown && 'text-muted-foreground')}>{ratingText(shown)}</span>
      <span className="text-sm text-muted-foreground">out of 5.0</span>
    </p>
    {/* The buttons are 48px to tap, and -my-1 spaces them by the 40px star. touch-none keeps the page from scrolling under a drag, and data-vaul-no-drag keeps the sheet still. */}
    <div ref={row} data-vaul-no-drag role="group" aria-label="Rating" className="-my-1 flex touch-none select-none" onKeyDown={nudge}
      onPointerDown={event => { if (event.button === 0) press.current = { x: event.clientX, dragging: false } }}
      onPointerMove={move} onPointerUp={event => end(event, true)} onPointerCancel={event => end(event, false)}
      onClickCapture={event => { if (press.current?.dragging) event.stopPropagation() }}>
      {ratings.map(value => <Button key={value} variant="ghost" className="h-12 w-12 px-0 text-(--gold) hover:bg-transparent hover:text-(--gold) dark:hover:bg-transparent"
        aria-label={stars(value)} aria-pressed={rating === value} onClick={() => change(rating === value ? null : value)}>
        <PartStar className={cn('size-10 transition-transform motion-reduce:transition-none', dragged && Math.ceil(dragged) === value && 'z-10 scale-140')} strokeWidth={1.5} part={shown - value + 1} />
      </Button>)}
    </div>
  </div>
}

// When a Read book was finished, as precisely as the reader knows it, and its rating. Both are optional. `reading` is what
// several books share, for bulk.
export function ReadStep({ reading, change, back, close }: {
  reading: Pick<Reading, 'finished_at' | 'finished_year' | 'rating'>; change: (patch: Partial<Reading>) => void; back: () => void; close: () => void
}) {
  const today = localToday()
  const thisYear = Number(today.slice(0, 4))
  const { finished_at: day, finished_year: year, rating } = reading
  const onDay = Boolean(day) && day !== today
  const yearOnly = !day && year != null
  const years = Array.from({ length: 100 }, (_, index) => thisYear - index)
  // A year outside the list, such as one typed on a computer, still shows.
  if (year != null && !years.includes(year)) years.push(year)

  return <div className={step}>
    <StepTitle title={statuses.finished} back={back} />
    <div role="group" aria-label="Finished" className="grid grid-cols-[1fr_1.25fr_1fr] gap-2">
      <Button {...pill(day === today)} aria-pressed={day === today}
        onClick={() => change({ finished_at: today, finished_year: thisYear })}>Today</Button>
      <PickerPill chosen={onDay} label={onDay ? format(parse(day!, 'yyyy-MM-dd', new Date()), 'MMM d, yyyy') : 'Date'}>
        {/* The picker's own clear button leaves the year. iOS lets a later day through, so it's checked here too. */}
        <Input type="date" aria-label="Date" max={today} value={day ?? ''} className={cn(picker, '[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full')}
          onClick={event => openPicker(event.currentTarget)}
          onChange={event => {
            const next = event.target.value
            if (!next) change({ finished_at: null })
            else if (next <= today) change({ finished_at: next, finished_year: Number(next.slice(0, 4)) })
          }} />
      </PickerPill>
      <PickerPill chosen={yearOnly} label={yearOnly ? String(year) : 'Year'}>
        <NativeSelect aria-label="Year" className={cn(picker, '[&_select]:size-full')} value={yearOnly ? year : ''}
          onChange={event => change({ finished_at: null, finished_year: Number(event.target.value) || null })}>
          {/* Chosen while there's a day, so that picking the day's own year still counts as a change. */}
          <NativeSelectOption value="" disabled hidden>Year</NativeSelectOption>
          <NativeSelectOption value="unknown">Don’t know</NativeSelectOption>
          {years.map(value => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
        </NativeSelect>
      </PickerPill>
    </div>
    <RatingStars rating={rating} change={value => change({ rating: value })} />
    <Button size="lg" className="w-full" onClick={close}>Done</Button>
  </div>
}

// Both steps follow one rhythm: 24px between groups, as around the sheet, and 8px inside one. Text is 16px for the title
// and rating, and 14px for the rest.
const step = 'flex flex-col gap-6'

function StepTitle({ title, back }: { title: string; back?: () => void }) {
  return <div className="relative flex h-6 items-center justify-center">
    {back && <Button variant="ghost" size="icon" className="absolute left-0 -ml-2" aria-label="Back to status" onClick={back}><ChevronLeft /></Button>}
    <p className="text-base font-medium" aria-hidden="true">{title}</p>
  </div>
}

function StatusStep({ label, status, choose }: { label: string; status: Status | ''; choose: (status: Status) => void }) {
  // As tall as the Read step on phones, so the sheet doesn't resize between them.
  return <div className={cn(step, 'max-md:h-69 max-md:gap-0')}>
    <StepTitle title="Status" />
    <div className="my-auto grid gap-2" role="group" aria-label={label}>
      {(Object.entries(statuses) as [Status, string][]).map(([value, text]) => {
        const Icon = statusIcons[value]
        return <Button key={value} variant="outline" size="lg" className="relative w-full bg-transparent dark:bg-transparent dark:hover:bg-muted" aria-pressed={value === status} onClick={() => choose(value)}>
          <Icon aria-hidden="true" />{text}
          {value === status && <Check className="absolute right-4" aria-hidden="true" />}
        </Button>
      })}
    </div>
  </div>
}

// The button and what it opens. `trigger` replaces the full-width button, such as the book page's tile. An empty status
// chooses nothing yet.
export function StatusPicker({ label = 'Status', status, reading, setStatus, change, trigger, align = 'start' }: {
  label?: string; status: Status | ''; reading: Reading
  setStatus: (status: Status) => void; change: (patch: Partial<Reading>) => void
  trigger?: ReactNode; align?: 'start' | 'end'
}) {
  const phone = usePhone()
  const [open, setOpen] = useState(false)
  // The sheet stays mounted once it has been opened, so that it slides away. Before that it isn't there, as a long import
  // has one for each book.
  const [used, setUsed] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const Icon = status ? statusIcons[status] : undefined

  // A Read book opens at its date and rating; Back there changes its status.
  function toggle(next: boolean) {
    if (next) { setFinishing(status === 'finished'); setUsed(true) }
    setOpen(next)
  }
  const close = () => setOpen(false)
  function choose(next: Status) {
    if (next !== status) setStatus(next)
    if (next === 'finished') setFinishing(true)
    else close()
  }

  const content = finishing
    ? <ReadStep reading={reading} change={change} back={() => setFinishing(false)} close={close} />
    : <StatusStep label={label} status={status} choose={choose} />
  // The popover's own trigger opens the sheet too, so the button behaves and is announced the same at every size.
  return <Popover modal open={open} onOpenChange={toggle}>
    <PopoverTrigger asChild>
      {trigger ?? <Button variant="outline" size="lg" className="w-full justify-between" aria-label={label + ': ' + (status ? statuses[status] : 'none')}>
        <span className="flex items-center gap-2">{Icon && <Icon aria-hidden="true" />}{status ? statuses[status] : label}</span>
        <ChevronDown className="text-muted-foreground" aria-hidden="true" />
      </Button>}
    </PopoverTrigger>
    {phone
      ? used && <Modal open={open} drawer="mobile" draggable hideHeader showCloseButton={false} title={finishing ? statuses.finished : label} close={close}>
        <div className={markSheet}>{content}</div>
      </Modal>
      : <PopoverContent align={align} aria-label={finishing ? statuses.finished : label} className={cn('p-4', trigger ? 'w-84' : 'w-(--radix-popover-trigger-width)')}>{content}</PopoverContent>}
  </Popover>
}
