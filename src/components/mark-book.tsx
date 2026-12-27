// Marking a book, the same way everywhere: a sheet on phones and a popover on larger screens, from a button showing the
// book's status. To Read and Reading apply and close it. Read applies, then asks for the date and rating in the same
// place. Each change applies as it's made. The bulk Actions menus show the same Read step.
import { format, parse } from 'date-fns'
import { Check, ChevronDown, ChevronLeft } from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { localToday, ratingText, statuses, type Reading, type Status } from '@/library'
import { cn } from '@/lib/utils'
import { Modal, PartStar, usePhone } from './common'
import { statusIcons } from './status-icons'

const ratings = [1, 2, 3, 4, 5] as const
const inRange = (rating: number) => Math.max(0, Math.min(ratings.length, rating))

// The sheet's content. Its title is part of each step, so it moves up into the space a sheet without a header leaves.
export const markSheet = 'shrink-0 pb-[env(safe-area-inset-bottom)] max-md:-mt-5'

// The chosen date is quieter than Done. The others have no fill, so it still stands out from them.
const pill = (chosen: boolean) => ({
  size: 'lg', variant: chosen ? 'secondary' : 'outline',
  className: cn('w-full rounded-full px-1', !chosen && 'bg-transparent font-normal dark:bg-transparent'),
} as const)

// Opens the phone's own list of years: the select lies over the pill, unseen, and takes the tap and focus. It keeps
// focus after its list closes, so the focus border shows only for the keyboard.
function YearPill({ year, years, change }: { year: number | null; years: number[]; change: (year: number | null) => void }) {
  const [tapped, setTapped] = useState(false)
  const look = pill(year != null)
  return <div className="group/pill relative" onPointerDown={() => setTapped(true)} onKeyDown={() => setTapped(false)} onBlur={() => setTapped(false)}>
    <Button asChild {...look} className={cn(look.className, !tapped && 'group-has-focus-visible/pill:border-ring')}>
      <span aria-hidden="true">{year ?? 'Year'}</span>
    </Button>
    <NativeSelect aria-label="Year" className="absolute inset-0 size-full cursor-pointer opacity-0 [&_select]:size-full" value={year ?? ''}
      onChange={event => change(Number(event.target.value) || null)}>
      {/* Chosen while there's a day, so that picking the day's own year still counts as a change. */}
      <NativeSelectOption value="" disabled hidden>Year</NativeSelectOption>
      <NativeSelectOption value="unknown">Don’t know</NativeSelectOption>
      {years.map(value => <NativeSelectOption key={value} value={value}>{value}</NativeSelectOption>)}
    </NativeSelect>
  </div>
}

// In place of the Read step. Choosing a day returns to it. The month and year above the days are menus, for a book
// finished long ago.
function DateStep({ day, choose, back }: { day: string | null; choose: (day: string) => void; back: () => void }) {
  const today = new Date()
  const selected = day ? parse(day, 'yyyy-MM-dd', new Date()) : undefined
  return <div className="flex h-80 flex-col gap-1">
    <StepTitle title="Date" label="Back to date and rating" back={back} />
    <Calendar mode="single" required selected={selected} defaultMonth={selected ?? today} onSelect={date => choose(format(date, 'yyyy-MM-dd'))}
      captionLayout="dropdown" startMonth={new Date(today.getFullYear() - 99, 0)} endMonth={today} disabled={{ after: today }}
      // Full width, with days wider than they're tall, so six weeks fit the step's height.
      className="w-full bg-transparent p-0 [--cell-size:--spacing(8)] [&_button[data-day]]:aspect-auto [&_button[data-day]]:h-8"
      classNames={{ month: 'flex w-full flex-col gap-2', week: 'mt-1 flex w-full', day: 'group/day relative w-full rounded-(--cell-radius) p-0 text-center select-none' }} />
  </div>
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

  return <div className="grid justify-items-center gap-3">
    <p className={cn('text-5xl leading-none tabular-nums', !shown && 'text-muted-foreground')} aria-live="polite">{ratingText(shown)}</p>
    {/* touch-none keeps the page from scrolling under a drag, and data-vaul-no-drag keeps the sheet still. */}
    <div ref={row} data-vaul-no-drag role="group" aria-label="Rating" className="flex touch-none select-none" onKeyDown={nudge}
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
  const [picking, setPicking] = useState(false)
  const onDay = Boolean(day) && day !== today
  const dayText = day && format(parse(day, 'yyyy-MM-dd', new Date()), 'MMM d, yyyy')
  const years = Array.from({ length: 100 }, (_, index) => thisYear - index)
  // A year outside the list, such as one typed on a computer, still shows.
  if (year != null && !years.includes(year)) years.push(year)

  if (picking) return <DateStep day={day} back={() => setPicking(false)}
    choose={next => { change({ finished_at: next, finished_year: Number(next.slice(0, 4)) }); setPicking(false) }} />

  return <div className="flex h-80 flex-col justify-between">
    <StepTitle title={statuses.finished} back={back} />
    <div role="group" aria-label="Finished" className="grid grid-cols-[1fr_1.25fr_1fr] gap-2">
      <Button {...pill(day === today)} aria-pressed={day === today}
        onClick={() => change({ finished_at: today, finished_year: thisYear })}>Today</Button>
      <Button {...pill(onDay)} aria-pressed={onDay} aria-label={onDay ? 'Date: ' + dayText : 'Date'} onClick={() => setPicking(true)}>{onDay ? dayText : 'Date'}</Button>
      <YearPill year={day ? null : year} years={years} change={value => change({ finished_at: null, finished_year: value })} />
    </div>
    <RatingStars rating={rating} change={value => change({ rating: value })} />
    <Button size="lg" className="w-full" onClick={close}>Done</Button>
  </div>
}

function StepTitle({ title, back, label = 'Back to status' }: { title: string; back?: () => void; label?: string }) {
  return <div className="relative flex h-9 items-center justify-center">
    {back && <Button variant="ghost" size="icon" className="absolute left-0 -ml-2" aria-label={label} onClick={back}><ChevronLeft /></Button>}
    <p className="text-base font-medium" aria-hidden="true">{title}</p>
  </div>
}

function StatusStep({ label, status, choose }: { label: string; status: Status | ''; choose: (status: Status) => void }) {
  // As tall as the Read step on phones, so the sheet doesn't resize between them.
  return <div className="flex flex-col gap-3 max-md:h-80">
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
  const [finishing, setFinishing] = useState(false)
  const Icon = status ? statusIcons[status] : undefined

  // A Read book opens at its date and rating; Back there changes its status.
  function toggle(next: boolean) {
    if (next) setFinishing(status === 'finished')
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
      ? open && <Modal drawer="mobile" draggable hideHeader showCloseButton={false} title={finishing ? statuses.finished : label} close={close}>
        <div className={markSheet}>{content}</div>
      </Modal>
      : <PopoverContent align={align} aria-label={finishing ? statuses.finished : label} className={cn('p-4', trigger ? 'w-84' : 'w-(--radix-popover-trigger-width)')}>{content}</PopoverContent>}
  </Popover>
}
