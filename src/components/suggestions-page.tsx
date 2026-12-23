// The Suggestions page (see SPEC.md). It shows a SuggestionsModel and holds no logic of its own.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FieldLabel, Field } from '@/components/ui/field'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { archetypes } from '@/insights/classification'
import { cn } from '@/lib/utils'
import { questions } from '@/suggestions/questions'
import { setNames, type NutritionRow, type SetId, type Action, type Candidate, type SetView, type SuggestionsModel, type Weights } from '@/suggestions/types'
import { ArchetypeWeightRows } from './archetype-weights'
import { errorMessage } from './book-forms'
import { BlankState, Cover, ListCard, Modal, Page, PageLoader, usePhone } from './common'
import { AlreadyRead, Benefits, greyscale, SuggestedBook, useBookActions } from './suggested-book'

const count = (n: number) => n + (n === 1 ? ' book' : ' books')

// The three named percentages in equal columns, so they can be compared down the page.
function Mix({ weights, className }: { weights: Weights; className?: string }) {
  return <span className={cn('flex flex-wrap justify-between gap-x-3 text-xs tabular-nums @lg:grid @lg:grid-cols-3 @lg:text-sm', className)}>
    {archetypes.map(name => <span key={name} className="whitespace-nowrap">
      <span className="text-muted-foreground">{name}</span> <span className="font-medium">{weights[name]}%</span>
    </span>)}
  </span>
}

export function SuggestionsPage({ model }: { model: SuggestionsModel }) {
  const phone = usePhone()
  const [tab, setTab] = useState<SetId>('reading')
  const books = useBookActions(model.act)
  // The book whose Already read dialog is open. Held here, so the dialog outlasts the switch between tabs and columns.
  const [asking, setAsking] = useState<{ set: SetId; index: number; candidate: Candidate }>()
  // The book last passed over with Suggest another, so its replacement can be announced.
  const [passed, setPassed] = useState<{ set: SetId; index: number; workId: string }>()
  const askedAt = useRef<string>(undefined)

  // Closing the dialog puts focus back in the place it was opened from.
  useEffect(() => {
    if (asking || !askedAt.current) return
    // After the dialog has finished handing focus back.
    const timer = setTimeout(() => {
      const place = document.querySelector<HTMLElement>(`[data-place="${askedAt.current}"]`)
      askedAt.current = undefined
      if (place) focusPlace(place)
    })
    return () => clearTimeout(timer)
  }, [asking])

  if (model.loading) return <Page title="Suggestions"><PageLoader label="Loading your reading…" /></Page>
  if (model.empty) return <Page title="Suggestions">
    <BlankState title="No books read yet" description="Mark some books as Read to see what your reading nourishes.">
      <Button asChild><a href="#all">Go to Library</a></Button>
    </BlankState>
  </Page>

  const reading = model.sets.find(set => set.id === 'reading')
  // Nothing to refine until the first set has a book in it, and no use answering without the AI to ask.
  const refine = reading && !(reading.finding && reading.books.every(book => !book)) && !model.unavailable
  const tabs = phone && model.sets.length > 1

  const replacement = passed && model.sets.find(set => set.id === passed.set)?.books[passed.index]?.candidate
  const announcement = replacement && replacement.workId !== passed.workId
    ? `New suggestion: ${replacement.book.title} by ${replacement.book.authors.join(', ') || 'Unknown author'}` : ''

  const actions: BookActions = {
    saving: books.saving,
    press(set, index, candidate, action) {
      setPassed(action === 'another' ? { set, index, workId: candidate.workId } : undefined)
      void books.run(set, candidate, action).catch(error => toast.error(errorMessage(error)))
    },
    alreadyRead(set, index, candidate) {
      setPassed(undefined)
      // On a phone the dialog's set is then the tab showing when it closes.
      setTab(set)
      askedAt.current = set + '-' + index
      setAsking({ set, index, candidate })
    },
  }

  return <Page title="Suggestions" className={greyscale}>
    <div className="grid grid-cols-1 gap-10">
      {model.error && <Alert>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-foreground">
          {model.error}
          <Button variant="outline" onClick={model.retry}>Try again</Button>
        </AlertDescription>
      </Alert>}
      {model.unavailable && <Alert role="note"><AlertDescription>{model.unavailable}</AlertDescription></Alert>}

      <Nutrition model={model} />
      {refine && <Questions model={model} submitted={() => setTab('answers')} />}

      {model.sets.length > 0 && <div className="@container grid grid-cols-1 gap-4">
        {model.difference && <p role="note" aria-label="How they differ" className="text-sm">{model.difference}</p>}
        {tabs ? <Tabs value={tab} onValueChange={value => setTab(value as SetId)} className="gap-4">
          <TabsList className="w-full">
            {model.sets.map(set => <TabsTrigger key={set.id} value={set.id}>{setNames[set.id]}</TabsTrigger>)}
          </TabsList>
          {model.sets.map(set => <TabsContent key={set.id} value={set.id}><SuggestionSet set={set} actions={actions} tabbed /></TabsContent>)}
        </Tabs>
        : <div className={cn('grid grid-cols-1 gap-x-10 gap-y-10', model.sets.length > 1 && '@2xl:grid-cols-2')}>
          {model.sets.map(set => <SuggestionSet key={set.id} set={set} actions={actions} paired={model.sets.length > 1} />)}
        </div>}
      </div>}
    </div>
    <p role="status" aria-live="polite" className="sr-only">{announcement}</p>
    {asking && <AlreadyRead title={asking.candidate.book.title} close={() => setAsking(undefined)}
      save={reading => books.run(asking.set, asking.candidate, 'read', reading)} />}
  </Page>
}

type BookActions = {
  saving: (set: SetId, workId: string) => boolean
  press: (set: SetId, index: number, candidate: Candidate, action: Exclude<Action, 'read'>) => void
  alreadyRead: (set: SetId, index: number, candidate: Candidate) => void
}

// The book's menu if there is a book, else the place itself.
const focusPlace = (place: HTMLElement) => (place.querySelector<HTMLElement>('[aria-label="More actions"]') ?? place).focus({ preventScroll: true })

// One of a set's five places. It stays while books come and go, so keyboard focus has somewhere to stay. When the
// focused control goes, such as the whole book while another is found, focus stays in the place.
function Place({ id, label, content, className, children }: {
  id: string; label: string; content: string; className?: string; children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  // Whether focus was last in this place. A removed control names nowhere it went, so this stays true.
  const held = useRef(false)

  useEffect(() => {
    // After a closing menu has finished handing focus back.
    const timer = setTimeout(() => {
      const place = ref.current
      if (place && held.current && (document.activeElement === document.body || document.activeElement === place)) focusPlace(place)
    })
    return () => clearTimeout(timer)
  }, [content])

  return <div ref={ref} data-place={id} role="group" aria-label={label} tabIndex={-1}
    className={cn('min-w-0 rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-ring', className)}
    onFocus={() => { held.current = true }}
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) held.current = false }}>
    {children}
  </div>
}

function Nutrition({ model }: { model: SuggestionsModel }) {
  const heading = useId()
  const [open, setOpen] = useState<string>()
  const row = model.rows.find(item => item.label === open)
  const { classifying, rows, unclassified, unmatched, unavailable } = model
  const canClassify = unclassified > 0 && !classifying && !unavailable
  const suggest = rows.length > 0 && !model.sets.some(set => set.id === 'reading') && !unavailable

  return <section aria-labelledby={heading} className="grid grid-cols-1 gap-3">
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
      <h2 id={heading} className="text-2xl">Reading nutrition</h2>
      {canClassify && rows.length > 0 && <Button variant="outline" onClick={model.classify}>Classify {count(unclassified)}</Button>}
    </div>

    {classifying && <div className="grid gap-2">
      <p className="text-sm">Classifying your books: {classifying.done} of {classifying.total}</p>
      <Progress aria-label="Classifying books" value={classifying.total ? classifying.done / classifying.total * 100 : 0} />
    </div>}

    {rows.length > 0 && <div className="@container">
      <ListCard>
        {rows.map(item => <Item asChild key={item.label} className="rounded-none border-0 px-4 py-3 text-left hover:bg-muted focus-visible:bg-muted">
          <button type="button" onClick={() => setOpen(item.label)}>
            <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 @lg:grid-cols-[5.5rem_4.5rem_minmax(0,1fr)]">
              <span className="font-medium tabular-nums">{item.label}</span>
              <span className="text-sm text-muted-foreground tabular-nums">{count(item.books.length)}</span>
              <Mix weights={item.weights} className="col-span-full @lg:col-span-1" />
            </span>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
          </button>
        </Item>)}
      </ListCard>
    </div>}

    {!rows.length && !classifying && unclassified > 0 && (canClassify
      ? <div className="grid justify-items-start gap-3">
        <p className="text-sm text-muted-foreground">Classify your books to see what they nourish.</p>
        <Button onClick={model.classify}>Classify {count(unclassified)}</Button>
      </div>
      : <p className="text-sm text-muted-foreground">{count(unclassified)} not classified yet.</p>)}
    {rows.length > 0 && unavailable && unclassified > 0 && <p className="text-sm text-muted-foreground">{count(unclassified)} not classified yet.</p>}
    {unmatched > 0 && <p className="text-sm text-muted-foreground">{count(unmatched)} left out: no match on Open Library.</p>}
    {suggest && <Button className="justify-self-start" onClick={() => model.suggest('reading')}>Suggest five books</Button>}

    {row && <RowBooks row={row} close={() => setOpen(undefined)} />}
  </section>
}

// A row's books, and one book's classification in the same dialog.
function RowBooks({ row, close }: { row: NutritionRow; close: () => void }) {
  const [chosen, setChosen] = useState<string>()
  // The book just left, which takes focus again on the way back.
  const [last, setLast] = useState<string>()
  const selected = row.books.find(({ entry }) => entry.id === chosen)
  const title = selected ? selected.entry.book.title : row.label
  const description = selected ? selected.entry.book.authors.join(', ') || 'Unknown author' : count(row.books.length)

  return <Modal title={title} description={description} close={close}>
    <div className={greyscale}>
      {selected ? <div className="grid justify-items-start gap-4">
        <Button variant="ghost" className="-ml-2.5" autoFocus onClick={() => setChosen(undefined)}><ChevronLeft />All books</Button>
        <div className="w-full"><ArchetypeWeightRows weights={selected.classification.weights} /></div>
        <Benefits benefits={selected.classification.benefits} />
        <p role="note" aria-label="Rationale" className="text-sm">{selected.classification.rationale}</p>
      </div>
      : <ItemGroup aria-label="Books" className="gap-1 has-data-[size=sm]:gap-1">
        {row.books.map(({ entry }) => <div role="listitem" key={entry.id}>
          <Item asChild size="sm" className="text-left hover:bg-muted focus-visible:bg-muted">
            <button type="button" autoFocus={entry.id === last} onClick={() => { setChosen(entry.id); setLast(entry.id) }}>
              <ItemMedia className="self-center!"><Cover book={entry.book} size="sm" /></ItemMedia>
              <ItemContent className="min-w-0">
                <ItemTitle className="wrap-anywhere">{entry.book.title}</ItemTitle>
                <ItemDescription>{entry.book.authors.join(', ') || 'Unknown author'}</ItemDescription>
              </ItemContent>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </button>
          </Item>
        </div>)}
      </ItemGroup>}
    </div>
  </Modal>
}

function Questions({ model, submitted }: { model: SuggestionsModel; submitted: () => void }) {
  const heading = useId()
  const id = useId()
  const answered = Object.values(model.answers).some(Boolean)

  return <section aria-labelledby={heading} className="@container grid grid-cols-1 gap-4">
    <div className="flex flex-wrap items-baseline gap-x-3">
      <h2 id={heading} className="text-2xl">Questions</h2>
      <p className="text-sm text-muted-foreground">Optional. Answer any to get a second five.</p>
    </div>
    {/* Each question and its answers share two rows, so the answers line up across columns. */}
    <div className="grid grid-cols-1 gap-x-6 @xl:grid-cols-2 @4xl:grid-cols-4">
      {questions.map(question => <div key={question.id} className="row-span-2 mb-5 grid grid-rows-subgrid gap-y-3">
        <p id={id + question.id} className="text-sm leading-snug font-medium">{question.text}</p>
        <RadioGroup aria-labelledby={id + question.id} className="content-start gap-2.5"
          value={model.answers[question.id] ?? ''} onValueChange={answer => model.answer(question.id, answer)}>
          {question.options.map(option => <Field key={option.label} orientation="horizontal" className="items-start!">
            <RadioGroupItem value={option.label} id={id + question.id + option.label} />
            <FieldLabel htmlFor={id + question.id + option.label} className="font-normal">{option.label}</FieldLabel>
          </Field>)}
        </RadioGroup>
      </div>)}
    </div>
    <div className="-mt-4 flex flex-wrap gap-2">
      <Button disabled={!model.canUseAnswers} onClick={() => { submitted(); model.suggest('answers') }}>Suggest with my answers</Button>
      {answered && <Button variant="ghost" onClick={model.clearAnswers}>Clear answers</Button>}
    </div>
  </section>
}

function Total({ label, weights }: { label: string; weights: Weights }) {
  return <div role="group" aria-label={label} className="grid grid-cols-1 items-baseline gap-x-4 gap-y-1 @lg:grid-cols-[5.5rem_minmax(0,1fr)]">
    <span className="text-sm font-medium">{label}</span>
    <Mix weights={weights} />
  </div>
}

function Finding({ label, className }: { label: string; className?: string }) {
  return <div role="status" className={cn('flex items-center gap-2 text-sm text-muted-foreground', className)}>
    <Spinner role={undefined} aria-hidden="true" />{label}
  </div>
}

// Two sets side by side share their rows, so each place lines up with the one beside it.
function SuggestionSet({ set, actions, tabbed, paired }: { set: SetView; actions: BookActions; tabbed?: boolean; paired?: boolean }) {
  const heading = useId()
  const starting = set.finding && set.books.every(book => !book)

  // The heading, the totals, five places and the results: eight rows.
  return <section aria-labelledby={heading} className={cn('grid min-w-0 grid-cols-1 content-start', paired && 'row-span-8 grid-rows-subgrid gap-y-0')}>
    {/* In tabs, the tab already shows the name. */}
    <h2 id={heading} className={tabbed ? 'sr-only' : 'pb-3 text-2xl'}>{setNames[set.id]}</h2>
    <div className="@container pb-3">
      <div className="grid max-w-xl gap-1">
        <Total label="Target" weights={set.target} />
        {/* Hidden rather than removed while a place is empty, so the books below don't move. */}
        {set.actual && <div className={cn(!set.books.every(Boolean) && 'invisible')}><Total label="These five" weights={set.actual} /></div>}
      </div>
    </div>
    {set.books.map((item, index) => <Place key={index} id={set.id + '-' + index} label={'Suggestion ' + (index + 1)}
      content={item ? item.candidate.workId + ' ' + item.onToRead : ''} className={paired ? 'grid' : undefined}>
      {item ? <SuggestedBook candidate={item.candidate} onToRead={item.onToRead} saving={actions.saving(set.id, item.candidate.workId)}
          press={action => actions.press(set.id, index, item.candidate, action)}
          alreadyRead={() => actions.alreadyRead(set.id, index, item.candidate)} />
        : starting ? index === 0 && <Finding label="Finding books…" className="border-t py-6" />
        : set.finding && <Finding label="Finding another book…" className="border-t py-6" />}
    </Place>)}
    <div>{set.results && <p className="border-t pt-3 text-sm text-muted-foreground">{set.results}</p>}</div>
  </section>
}
