// Marking a book, the same way everywhere: a sheet on phones and a popover on larger screens, from a button showing the
// book's status. To Read and Reading apply and close it. Read applies, then asks for the date and rating in the same
// place, at the same height. Each change applies as it's made. The bulk Actions menus show the same Read step.
import { format, parse } from 'date-fns'
import { Check, ChevronDown, Star } from 'lucide-react'
import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { localToday, statuses, type Reading, type Status } from '@/library'
import { cn } from '@/lib/utils'
import { Choice, Choices, Modal, usePhone } from './common'
import { statusIcons } from './status-icons'

const ratings = [1, 2, 3, 4, 5] as const

// The same height for both steps, so the sheet doesn't resize between them: three Choices and their gaps.
const step = 'h-46'

const pill = 'w-full rounded-full px-1 font-normal'

// A pill that opens the phone's own picker: the picker's control lies over it, unseen, and takes the tap and focus.
function PickerPill({ chosen, label, children }: { chosen: boolean; label: string; children: ReactNode }) {
  return <div className="group/pill relative">
    <Button asChild size="lg" variant={chosen ? 'default' : 'outline'} className={cn(pill, 'group-has-focus-visible/pill:border-ring')}>
      <span aria-hidden="true">{label}</span>
    </Button>
    {children}
  </div>
}
const picker = 'absolute inset-0 size-full cursor-pointer opacity-0'

const stars = (count: number) => count === 1 ? '1 star' : count + ' stars'

// Tap a star, or drag across them, left past the first for none. Tapping the current rating clears it. The rating is
// written below, in space that's always there.
function RatingStars({ rating, change }: { rating: number | null; change: (rating: number | null) => void }) {
  const row = useRef<HTMLDivElement>(null)
  // The star a press began on, and whether it has since moved to another, which makes it a drag.
  const press = useRef<{ from: number; moved: boolean }>(undefined)
  const [dragged, setDragged] = useState<number>()
  const shown = dragged ?? rating ?? 0

  function starAt(x: number) {
    const { left, width } = row.current!.getBoundingClientRect()
    return Math.max(0, Math.min(ratings.length, Math.ceil((x - left) / width * ratings.length)))
  }
  function move(event: PointerEvent) {
    if (!press.current) return
    const star = starAt(event.clientX)
    if (!press.current.moved && star === press.current.from) return
    if (!press.current.moved) row.current!.setPointerCapture(event.pointerId)
    press.current.moved = true
    setDragged(star)
  }
  function end(event: PointerEvent, save: boolean) {
    if (save && press.current?.moved) change(starAt(event.clientX) || null)
    setDragged(undefined)
    // The click that can follow a drag comes before this, and is ignored.
    const ended = press.current
    setTimeout(() => { if (press.current === ended) press.current = undefined })
  }

  return <div className="grid justify-items-center gap-1">
    {/* touch-none keeps the page from scrolling under a drag. */}
    <div ref={row} role="group" aria-label="Rating" className="flex touch-none select-none"
      onPointerDown={event => { if (event.button === 0) press.current = { from: starAt(event.clientX), moved: false } }}
      onPointerMove={move} onPointerUp={event => end(event, true)} onPointerCancel={event => end(event, false)}
      onClickCapture={event => { if (press.current?.moved) event.stopPropagation() }}>
      {ratings.map(value => <Button key={value} variant="ghost" className="h-11 w-10 px-0 text-(--gold) hover:bg-transparent hover:text-(--gold) dark:hover:bg-transparent"
        aria-label={stars(value)} aria-pressed={rating === value} onClick={() => change(rating === value ? null : value)}>
        <Star className="size-8" strokeWidth={1.5} fill={value <= shown ? 'currentColor' : 'none'} aria-hidden="true" />
      </Button>)}
    </div>
    <p className="h-5 text-sm text-muted-foreground" aria-hidden="true">{shown > 0 && stars(shown)}</p>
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
  const yearOnly = !day && year != null
  const years = Array.from({ length: 100 }, (_, index) => thisYear - index)
  // A year outside the list, such as one typed on a computer, still shows.
  if (year != null && !years.includes(year)) years.push(year)

  return <div className={cn(step, 'flex flex-col justify-between')}>
    <div role="group" aria-label="Finished" className="grid grid-cols-[1fr_1.25fr_1fr] gap-2">
      <Button size="lg" variant={day === today ? 'default' : 'outline'} className={pill} aria-pressed={day === today}
        onClick={() => change({ finished_at: today, finished_year: thisYear })}>Today</Button>
      <PickerPill chosen={Boolean(day) && day !== today}
        label={day && day !== today ? format(parse(day, 'yyyy-MM-dd', new Date()), 'MMM d, yyyy') : 'Date'}>
        {/* The picker's own clear button leaves the year. iOS lets a later day through, so it's checked here too. */}
        <Input type="date" aria-label="Date" max={today} value={day ?? ''} className={cn(picker, '[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full')}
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
    {/* As in Import: Back, and the main action filling the rest. */}
    <div className="flex gap-2">
      <Button variant="outline" size="lg" aria-label="Back to status" onClick={back}>Back</Button>
      <Button size="lg" className="flex-1" onClick={close}>Done</Button>
    </div>
  </div>
}

function StatusStep({ label, status, choose }: { label: string; status: Status | ''; choose: (status: Status) => void }) {
  return <Choices className={cn(step, 'md:grid-cols-1')} role="group" aria-label={label}>
    {(Object.entries(statuses) as [Status, string][]).map(([value, text]) => {
      const Icon = statusIcons[value]
      return <Choice key={value} className="relative" aria-pressed={value === status} onClick={() => choose(value)}>
        <Icon aria-hidden="true" />{text}
        {value === status && <Check className="absolute right-4" aria-hidden="true" />}
      </Choice>
    })}
  </Choices>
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
      ? open && <Modal drawer="mobile" hideHeader showCloseButton={false} title={finishing ? statuses.finished : label} close={close}>
        <div className="shrink-0 pb-[env(safe-area-inset-bottom)]">{content}</div>
      </Modal>
      : <PopoverContent align={align} aria-label={finishing ? statuses.finished : label} className={cn('p-4', trigger ? 'w-84' : 'w-(--radix-popover-trigger-width)')}>{content}</PopoverContent>}
  </Popover>
}
