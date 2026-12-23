// One suggested book on the Suggestions page, with its four actions (see SPEC.md, "A suggested book").
import { useRef, useState, type FormEvent } from 'react'
import { Ellipsis } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Field, FieldTitle } from '@/components/ui/field'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Spinner } from '@/components/ui/spinner'
import { blankReading, type Reading } from '@/library'
import type { Action, Candidate, SetId, SuggestionsModel } from '@/suggestions/types'
import { ArchetypeWeightRows } from './archetype-weights'
import { Completion, errorMessage } from './book-forms'
import { Cover, FormField, Menu, Modal } from './common'

// The structure pass is greyscale: the weight bars take a neutral token. The style pass removes this.
export const greyscale = '[--artist:var(--muted-foreground)] [--warrior:var(--muted-foreground)] [--philosopher:var(--muted-foreground)]'

export function Benefits({ benefits }: { benefits: string[] }) {
  return <ul aria-label="Benefits" className="flex flex-wrap gap-1.5">
    {benefits.map(benefit => <li key={benefit} className="flex"><Badge variant="outline">{benefit}</Badge></li>)}
  </ul>
}

export function SuggestedBook({ set, candidate, onToRead, act }: {
  set: SetId; candidate: Candidate; onToRead: boolean; act: SuggestionsModel['act']
}) {
  const { book, classification, reason, workId } = candidate
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  // Set before React renders again, so a double press can't act twice.
  const busy = useRef(false)

  // Runs an action once. Rejects when the book couldn't be saved.
  async function run(action: Action, reading?: Parameters<SuggestionsModel['act']>[3]) {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    try {
      const undo = await act(set, workId, action, reading)
      if (undo) toast(book.title, { description: 'Won’t be suggested again', action: { label: 'Undo', onClick: undo } })
      if (action === 'want') toast.success(book.title, { description: 'Added to To Read' })
      if (action === 'read') toast.success(book.title, { description: 'Added to your library' })
    } finally {
      busy.current = false
      setSaving(false)
    }
  }
  const press = (action: Action) => void run(action).catch(error => toast.error(errorMessage(error)))

  // Narrow: cover and title, then the rest across the full width. Wider: the cover keeps its own column. Widest, as
  // for a set on its own: the weights and actions move to a third column.
  return <article className="@container border-t py-6">
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-4 @md:grid-rows-[auto_auto_1fr] @3xl:grid-cols-[7rem_minmax(0,1fr)_16rem] @3xl:grid-rows-[auto_1fr] @3xl:gap-x-8">
      <Cover book={book} className="self-start @md:row-span-3 @3xl:row-span-2" />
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
        <div className="flex items-center gap-2">
          {!onToRead && <Button variant="outline" disabled={saving} onClick={() => press('want')}>Add to To Read</Button>}
          <Menu label="More actions" tooltip="More actions" align="start" disabled={saving} trigger={saving ? <Spinner /> : <Ellipsis />}>
            <DropdownMenuItem onSelect={() => setAsking(true)}>Already read</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => press('another')}>Suggest another</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => press('no')}>Not interested</DropdownMenuItem>
          </Menu>
        </div>
      </div>
    </div>
    {asking && <AlreadyRead title={book.title} close={() => setAsking(false)} save={reading => run('read', reading)} />}
  </article>
}

// The rating and when it was finished, both optional.
function AlreadyRead({ title, close, save }: {
  title: string; close: () => void; save: (reading: Pick<Reading, 'rating' | 'finished_at' | 'finished_year'>) => Promise<void>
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

  return <Modal title="Already read" description={title} close={() => { if (!saving) close() }}>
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
