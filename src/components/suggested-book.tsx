// One suggested book on the Suggestions page, with its two buttons (see SPEC.md, "A suggested book").
import { useState, type FormEvent } from 'react'
import { ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Field, FieldTitle } from '@/components/ui/field'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { archetypes } from '@/insights/classification'
import { cn } from '@/lib/utils'
import { blankReading, statuses, type Reading, type Status } from '@/library'
import { whys, type Action, type Candidate, type Gone, type SetId, type SuggestionsModel, type Weights, type Why } from '@/suggestions/types'
import { Completion, errorMessage } from './book-forms'
import { Cover, FormField, Menu, Modal } from './common'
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

// The actions that need nothing more. Read asks for a rating and date first.
export type ButtonAction = Exclude<Action, 'read'>

// The action that adds a book to each list.
const listActions = { want: 'want', reading: 'reading', finished: 'read' } as const satisfies Record<Status, Action>

// Runs an action and says how it went. A turned-down book has been replaced by then, and an added one shows its new status.
export async function runAction(act: SuggestionsModel['act'], set: SetId, { workId, book }: Candidate, action: Action, { reading, moved }: { reading?: ReadingDetails; moved?: boolean } = {}) {
  try {
    await act(set, workId, action, reading)
    const list = Object.entries(listActions).find(([, added]) => added === action)?.[0] as Status | undefined
    if (list) toast.success(book.title, { description: (moved ? 'Moved to ' : 'Added to ') + statuses[list] })
  } catch (error) {
    toast.error(action === 'no' ? book.title : (moved ? 'Couldn’t move ' : 'Couldn’t add ') + book.title, { description: errorMessage(error) })
  }
}

export function SuggestedBook({ candidate, status: current, canDecline, press, read }: {
  candidate: Candidate; status?: Status; canDecline: boolean
  press: (action: ButtonAction) => void; read: () => void
}) {
  const { book, classification, reason, workId } = candidate
  const CurrentIcon = current && statusIcons[current]

  // Narrow: cover and title, then the rest across the full width. Wider: the cover keeps its own column.
  return <article className="@container border-t py-6">
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-4 @md:grid-rows-[auto_1fr] @3xl:grid-cols-[7rem_minmax(0,1fr)] @3xl:gap-x-8">
      <Cover key={workId} book={book} className="self-start @md:row-span-2" />
      <div className="min-w-0 self-center @md:self-start">
        <h2 className="text-lg leading-snug wrap-anywhere">{book.title}</h2>
        <p className="text-sm text-muted-foreground">{book.authors.join(', ') || 'Unknown author'}</p>
      </div>
      <div className="col-span-full grid content-start gap-3 @md:col-span-1 @md:col-start-2">
        <p role="note" aria-label="Why this book" className="max-w-prose text-sm">{reason}</p>
        <Benefits benefits={classification.benefits} />
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {/* Once it's in the library, the button says where, and can move it. */}
          <Menu label={current ? statuses[current] + ', change status' : 'Add to library'} textTrigger align="start"
            trigger={<>{CurrentIcon && <CurrentIcon aria-hidden="true" />}{current ? statuses[current] : 'Add to library'}<ChevronDown className="text-muted-foreground" aria-hidden="true" /></>}>
            {(Object.keys(statuses) as Status[]).filter(status => status !== current).map(status => {
              const Icon = statusIcons[status]
              const action = listActions[status]
              return <DropdownMenuItem key={status} onSelect={() => action === 'read' ? read() : press(action)}>
                <Icon aria-hidden="true" />{statuses[status]}
              </DropdownMenuItem>
            })}
          </Menu>
          {/* Keyed to the book, so focus doesn't stay on it for the next one, where another Enter would turn that down
              too. The second click of a double-click is ignored for the same reason. */}
          {canDecline && <Button key={workId} variant="ghost" onClick={event => { if (event.detail < 2) press('no') }}>Not for me</Button>}
        </div>
      </div>
    </div>
  </article>
}

// Where a turned-down book was, above its replacement: an optional reason, or a way back. Not a message that times out, so
// there's no rush to answer.
export function GoneBook({ title, undo, because }: Gone) {
  return <div role="group" aria-label="Why not this book?" className="grid gap-3 border-t py-6">
    <p role="status" className="text-sm"><span className="font-medium">{title}</span> won’t be suggested again. Why?</p>
    <div className="flex flex-wrap items-center gap-2">
      {(Object.keys(whys) as Why[]).map(why => <Button key={why} variant="outline" onClick={() => because(why)}>{whys[why]}</Button>)}
      <Button variant="ghost" onClick={undo}>Undo</Button>
    </div>
  </div>
}

// The rating and when it was finished, both optional.
export function ReadDialog({ title, moved, close, save }: {
  title: string; moved: boolean; close: () => void; save: (reading: ReadingDetails) => void
}) {
  const [reading, setReading] = useState<Reading>({ ...blankReading, status: 'finished' })

  function submit(event: FormEvent) {
    event.preventDefault()
    const { rating, finished_at, finished_year } = reading
    save({ rating, finished_at, finished_year })
    close()
  }

  return <Modal title={moved ? 'Move to Read' : 'Add as Read'} description={title} close={close}>
    <form onSubmit={submit} className="grid gap-4 pt-2">
      <FormField label="Rating">{id => <NativeSelect id={id} className="w-full" value={reading.rating ?? ''}
        onChange={e => setReading({ ...reading, rating: Number(e.target.value) || null })}>
        <NativeSelectOption value="">No rating</NativeSelectOption>
        {[1, 2, 3, 4, 5].map(rating => <NativeSelectOption key={rating} value={rating}>{rating} {rating === 1 ? 'star' : 'stars'}</NativeSelectOption>)}
      </NativeSelect>}</FormField>
      <Field>
        <FieldTitle>Finished</FieldTitle>
        <Completion reading={reading} change={patch => setReading(current => ({ ...current, ...patch }))} />
      </Field>
      <Button type="submit" className="justify-self-end">{moved ? 'Save' : 'Add to library'}</Button>
    </form>
  </Modal>
}
