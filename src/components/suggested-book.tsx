// One suggested book on the Suggestions page, with its two buttons (see SPEC.md, "A suggested book").
import { useRef, useState, type FormEvent } from 'react'
import { ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Field, FieldTitle } from '@/components/ui/field'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Spinner } from '@/components/ui/spinner'
import { blankReading, statuses, type Reading, type Status } from '@/library'
import type { Action, Candidate, SetId, SuggestionsModel } from '@/suggestions/types'
import { ArchetypeWeightRows } from './archetype-weights'
import { Completion, errorMessage } from './book-forms'
import { Cover, FormField, Menu, Modal } from './common'
import { statusIcons } from './status-icons'

// The structure pass is greyscale: the weight bars take a neutral token. The style pass removes this.
export const greyscale = '[--artist:var(--muted-foreground)] [--warrior:var(--muted-foreground)] [--philosopher:var(--muted-foreground)]'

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

// Runs the actions on books. Held by the page, so an action in progress outlasts a change of section.
export function useBookActions(act: SuggestionsModel['act']) {
  const [saving, setSaving] = useState<string[]>([])
  // Set before React renders again, so a double press can't act twice.
  const busy = useRef(new Set<string>())

  return {
    saving: (workId: string) => saving.includes(workId),
    // Runs an action once. Rejects when the book couldn't be saved.
    async run(set: SetId, { workId, book }: Candidate, action: Action, reading?: ReadingDetails) {
      if (busy.current.has(workId)) return
      busy.current.add(workId)
      setSaving([...busy.current])
      try {
        const undo = await act(set, workId, action, reading)
        if (undo) toast(book.title, { description: 'Won’t be suggested again', action: { label: 'Undo', onClick: undo } })
        const list = Object.entries(listActions).find(([, added]) => added === action)?.[0] as Status | undefined
        if (list) toast.success(book.title, { description: 'Added to ' + statuses[list] })
      } finally {
        busy.current.delete(workId)
        setSaving([...busy.current])
      }
    },
  }
}

export function SuggestedBook({ candidate, onToRead, saving, press, read }: {
  candidate: Candidate; onToRead: boolean; saving: boolean
  press: (action: ButtonAction) => void; read: () => void
}) {
  const { book, classification, reason, workId } = candidate

  // Narrow: cover and title, then the rest across the full width. Wider: the cover keeps its own column. Widest, as
  // for a set on its own: the weights and actions move to a third column.
  return <article className="@container border-t py-6">
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-4 @md:grid-rows-[auto_auto_1fr] @3xl:grid-cols-[7rem_minmax(0,1fr)_18rem] @3xl:grid-rows-[auto_1fr] @3xl:gap-x-8">
      <Cover key={workId} book={book} className="self-start @md:row-span-3 @3xl:row-span-2" />
      <div className="min-w-0 self-center @md:self-start">
        <h3 className="text-lg leading-snug wrap-anywhere">{book.title}</h3>
        <p className="text-sm text-muted-foreground">{book.authors.join(', ') || 'Unknown author'}</p>
        {onToRead && <p className="mt-1 text-sm font-medium">On your To Read list</p>}
      </div>
      <div className="col-span-full grid content-start gap-3 @md:col-span-1 @md:col-start-2">
        <p role="note" aria-label="Why this book" className="text-sm">{reason}</p>
        <Benefits benefits={classification.benefits} />
      </div>
      <div className="col-span-full grid content-start gap-4 @md:col-span-1 @md:col-start-2 @3xl:col-start-3 @3xl:row-span-2 @3xl:row-start-1">
        <ArchetypeWeightRows weights={classification.weights} />
        <div className="flex flex-wrap items-center gap-2">
          {/* The menu's items and aria-disabled stop a second action while saving, so neither button drops keyboard focus. */}
          <Menu label="Add to library" textTrigger align="start"
            trigger={<>Add to library{saving ? <Spinner /> : <ChevronDown className="text-muted-foreground" aria-hidden="true" />}</>}>
            {(Object.keys(statuses) as Status[]).filter(status => !(onToRead && status === 'want')).map(status => {
              const Icon = statusIcons[status]
              const action = listActions[status]
              return <DropdownMenuItem key={status} disabled={saving} onSelect={() => action === 'read' ? read() : press(action)}>
                <Icon aria-hidden="true" />{statuses[status]}
              </DropdownMenuItem>
            })}
          </Menu>
          {/* Keyed to the book, so focus doesn't stay on it for the next one, where another Enter would turn that down
              too. The second click of a double-click is ignored for the same reason. */}
          <Button key={workId} variant="ghost" aria-disabled={saving} className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
            onClick={event => { if (event.detail < 2) press('no') }}>Not interested</Button>
        </div>
      </div>
    </div>
  </article>
}

// The rating and when it was finished, both optional.
export function ReadDialog({ title, close, save }: {
  title: string; close: () => void; save: (reading: ReadingDetails) => Promise<void>
}) {
  const [reading, setReading] = useState<Reading>({ ...blankReading, status: 'finished' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError('')
    const { rating, finished_at, finished_year } = reading
    try { await save({ rating, finished_at, finished_year }); close() }
    catch (error) { setError(errorMessage(error)); setSaving(false) }
  }

  return <Modal title="Add as Read" description={title} close={() => { if (!saving) close() }}>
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
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="justify-self-end" disabled={saving} aria-busy={saving}>
        {saving && <Spinner />}Add to library
      </Button>
    </form>
  </Modal>
}
