// One suggested book on the Suggestions page, with its two buttons (see SPEC.md, "A suggested book").
import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@/components/ui/dropdown-menu'
import { archetypes } from '@/insights/classification'
import { cn } from '@/lib/utils'
import { blankReading, markStatus, statuses, type Reading, type Status } from '@/library'
import { whys, type Action, type Candidate, type SetId, type SuggestionsModel, type Weights, type Why } from '@/suggestions/types'
import { errorMessage } from './book-forms'
import { drawerSlide, usePhone, Cover, Menu, Modal } from './common'
import { markSheet, ReadStep } from './mark-book'
import { statusIcons } from './status-icons'

// The structure pass is greyscale: the weight bars take a neutral token. The style pass removes this.
export const greyscale = '[--artist:var(--muted-foreground)] [--warrior:var(--muted-foreground)] [--philosopher:var(--muted-foreground)]'

// The three named percentages in equal columns, so they can be compared down the page.
export function Mix({ weights, className }: { weights: Weights; className?: string }) {
  return <span className={cn('flex flex-wrap justify-between gap-x-3 text-xs tabular-nums @lg:grid @lg:grid-cols-3 @lg:text-sm', className)}>
    {archetypes.map(name => <span key={name} className="whitespace-nowrap">
      <span className="text-muted-foreground">{name}</span> <span className="font-medium">{weights[name]}%</span>
    </span>)}
  </span>
}

export function Benefits({ benefits }: { benefits: string[] }) {
  return <ul aria-label="Benefits" className="flex flex-wrap gap-1.5">
    {benefits.map(benefit => <li key={benefit} className="flex"><Badge variant="outline">{benefit}</Badge></li>)}
  </ul>
}

type ReadingDetails = Parameters<SuggestionsModel['act']>[3]

// The actions that need nothing more. Read asks for a date and rating first.
export type ButtonAction = Exclude<Action, 'read'>

// The action that adds a book to each list.
const listActions = { want: 'want', reading: 'reading', finished: 'read' } as const satisfies Record<Status, Action>

// Runs an action and says how it went. The book already shows it.
export async function runAction(act: SuggestionsModel['act'], set: SetId, { workId, book }: Candidate, action: Action, { reading, moved }: { reading?: ReadingDetails; moved?: boolean } = {}) {
  try {
    await act(set, workId, action, reading)
    const list = Object.entries(listActions).find(([, added]) => added === action)?.[0] as Status | undefined
    if (list) toast.success(book.title, { description: (moved ? 'Moved to ' : 'Added to ') + statuses[list] })
  } catch (error) {
    toast.error(action === 'no' ? book.title : (moved ? 'Couldn’t move ' : 'Couldn’t add ') + book.title, { description: errorMessage(error) })
  }
}

// Once turned down, its details fade and its buttons ask why and offer a way back, in the same row so nothing moves.
export function SuggestedBook({ candidate, status: current, canDecline, declined, press, read, because, undo }: {
  candidate: Candidate; status?: Status; canDecline: boolean; declined?: { why?: Why }
  press: (action: ButtonAction) => void; read: () => void; because: (why: Why) => void; undo: () => void
}) {
  const { book, classification, reason, workId } = candidate
  const CurrentIcon = current && statusIcons[current]
  const faded = declined && 'opacity-50'

  // Narrow: cover and title, then the rest across the full width. Wider: the cover keeps its own column.
  return <article className="@container border-t py-6">
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-4 @md:grid-rows-[auto_1fr] @3xl:grid-cols-[7rem_minmax(0,1fr)] @3xl:gap-x-8">
      <Cover key={workId} book={book} className={cn('self-start @md:row-span-2', faded)} />
      <div className={cn('min-w-0 self-center @md:self-start', faded)}>
        <h2 className="font-sans text-sm leading-snug font-medium wrap-anywhere">{book.title}</h2>
        <p className="text-sm text-muted-foreground">{book.authors.join(', ') || 'Unknown author'}</p>
      </div>
      <div className="col-span-full grid content-start gap-3 @md:col-span-1 @md:col-start-2">
        <div className={cn('grid gap-3', faded)}>
          <Benefits benefits={classification.benefits} />
          <p role="note" aria-label="Why this book" className="max-w-prose text-sm">{reason}</p>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {declined ? <>
            <p role="status" className="sr-only">Turned down</p>
            <Menu key="why" label={declined.why ? whys[declined.why] + ', change reason' : 'Why not this book?'} textTrigger align="start"
              trigger={<>{declined.why ? whys[declined.why] : 'Why?'}<ChevronDown className="text-muted-foreground" aria-hidden="true" /></>}>
              <DropdownMenuRadioGroup value={declined.why ?? ''} onValueChange={why => because(why as Why)}>
                {(Object.keys(whys) as Why[]).map(why => <DropdownMenuRadioItem key={why} value={why}>{whys[why]}</DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup>
            </Menu>
            {/* The second click of a double-click on Not for me lands here. */}
            <Button key="undo" variant="ghost" onClick={event => { if (event.detail < 2) undo() }}>Undo</Button>
          </> : <>
            {/* Once it's in the library, the button says where, and can move it. */}
            <Menu key="add" label={current ? statuses[current] + ', change status' : 'Add to library'} textTrigger align="start"
              trigger={<>{CurrentIcon && <CurrentIcon aria-hidden="true" />}{current ? statuses[current] : 'Add to library'}<ChevronDown className="text-muted-foreground" aria-hidden="true" /></>}>
              {(Object.keys(statuses) as Status[]).filter(status => status !== current).map(status => {
                const Icon = statusIcons[status]
                const action = listActions[status]
                return <DropdownMenuItem key={status} onSelect={() => action === 'read' ? read() : press(action)}>
                  <Icon aria-hidden="true" />{statuses[status]}
                </DropdownMenuItem>
              })}
            </Menu>
            {canDecline && <Button key="no" variant="ghost" onClick={() => press('no')}>Not for me</Button>}
          </>}
        </div>
      </div>
    </div>
  </article>
}

// The date and rating, as when marking any book Read. Closing it any way but Back adds the book, as Read applies at once
// elsewhere; it's saved once here because the book may not be in the library yet.
export function ReadDialog({ status, close, save }: {
  status?: Status; close: () => void; save: (reading: ReadingDetails) => void
}) {
  const [reading, setReading] = useState<Reading>(() => ({ ...blankReading, ...markStatus({ ...blankReading, status: status ?? 'want' }, 'finished') }))

  // On phones the sheet slides away before it's unmounted.
  const phone = usePhone()
  const [open, setOpen] = useState(true)
  function leave() {
    if (!phone) return close()
    setOpen(false)
    setTimeout(close, drawerSlide)
  }

  function finish() {
    if (!open) return
    const { rating, finished_at, finished_year } = reading
    save({ rating, finished_at, finished_year })
    leave()
  }

  return <Modal open={open} drawer="mobile" draggable hideHeader showCloseButton={false} title={statuses.finished} className="sm:max-w-96" close={finish}>
    <div className={markSheet}>
      <ReadStep reading={reading} change={patch => setReading(current => ({ ...current, ...patch }))} back={leave} close={finish} />
    </div>
  </Modal>
}
