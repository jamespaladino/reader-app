// The Suggestions page (see SPEC.md). It shows a SuggestionsModel and holds no logic of its own.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FieldLabel, Field } from '@/components/ui/field'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Progress } from '@/components/ui/progress'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Spinner } from '@/components/ui/spinner'
import { archetypes } from '@/insights/classification'
import { cn } from '@/lib/utils'
import { questions } from '@/suggestions/questions'
import { setNames, type NutritionRow, type Candidate, type SetId, type SetView, type SuggestionsModel, type Weights } from '@/suggestions/types'
import { ArchetypeWeightRows } from './archetype-weights'
import { BlankState, Cover, ListCard, Modal, Page, PageLoader } from './common'
import { Benefits, greyscale, ReadDialog, runAction, SuggestedBook, type ButtonAction } from './suggested-book'

const about = 'Books feed three capacities: the Artist feels and expresses, the Warrior acts, and the Philosopher understands.'

// The heading of Questions or of the suggestions, which take each other's place. Focus moves to whichever arrives.
const sectionHeading = {
  'data-section-heading': true, tabIndex: -1,
  className: 'scroll-mt-4 rounded-sm text-2xl outline-none focus-visible:ring-1 focus-visible:ring-ring',
}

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
  // The book whose Read dialog is open, and the place it was opened from.
  const [asking, setAsking] = useState<{ set: SetId; index: number; candidate: Candidate }>()
  const askedAt = useRef<number>(undefined)
  // Submit, Skip or Change answers has been pressed, so focus follows the section that arrives.
  const swapped = useRef(false)
  const section = model.asking ? 'questions' : model.set ? 'set' : undefined

  // The pressed button leaves with its section, as does a set whose first request fails.
  useEffect(() => {
    if (!swapped.current || document.activeElement !== document.body) return
    const heading = document.querySelector<HTMLElement>('[data-section-heading]')
    heading?.focus({ preventScroll: true })
    heading?.scrollIntoView({ block: 'nearest' })
  }, [section])

  // Closing the dialog puts focus back in the place it was opened from.
  useEffect(() => {
    if (asking || askedAt.current === undefined) return
    // After the dialog has finished handing focus back.
    const timer = setTimeout(() => {
      const place = document.querySelector<HTMLElement>(`[data-place="${askedAt.current}"]`)
      askedAt.current = undefined
      if (place) focusPlace(place)
    })
    return () => clearTimeout(timer)
  }, [asking])

  if (model.loading) return <Page title="Suggestions" description={about}><PageLoader label="Loading your reading…" /></Page>
  if (model.empty) return <Page title="Suggestions" description={about}>
    <BlankState title="No books read yet" description="Mark some books as Read to see what your reading nourishes.">
      <Button asChild><a href="#all">Go to Library</a></Button>
    </BlankState>
  </Page>

  const { set } = model

  return <Page title="Suggestions" description={about} className={greyscale}>
    <div className="grid grid-cols-1 gap-10">
      {model.error && <Alert>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-foreground">
          {model.error}
          <Button variant="outline" onClick={model.retry}>Try again</Button>
        </AlertDescription>
      </Alert>}
      {model.unavailable && <Alert role="note"><AlertDescription>{model.unavailable}</AlertDescription></Alert>}

      <Nutrition model={model} />
      {model.asking && <Questions model={model} swap={() => { swapped.current = true }} />}
      {set && <SuggestionSet set={set}
        changeAnswers={model.changeAnswers && (() => { swapped.current = true; model.changeAnswers?.() })}
        press={(candidate, action) => void runAction(model.act, set.id, candidate, action)}
        read={(index, candidate) => { askedAt.current = index; setAsking({ set: set.id, index, candidate }) }} />}
    </div>
    {asking && <ReadDialog title={asking.candidate.book.title} close={() => setAsking(undefined)}
      save={reading => void runAction(model.act, asking.set, asking.candidate, 'read', reading)} />}
  </Page>
}

// The book's first button if there is a book, else the place itself.
const focusPlace = (place: HTMLElement) => (place.querySelector<HTMLElement>('[aria-label="Add to library"]') ?? place).focus({ preventScroll: true })

// One of the five places. It stays while books come and go, so keyboard focus has somewhere to stay. When the
// focused control goes, such as the whole book while another is found, focus stays in the place.
function Place({ index, content, children }: { index: number; content: string; children: ReactNode }) {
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

  return <div ref={ref} data-place={index} role="group" aria-label={'Suggestion ' + (index + 1)} tabIndex={-1}
    className="min-w-0 rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-ring"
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

function Questions({ model, swap }: { model: SuggestionsModel; swap: () => void }) {
  const heading = useId()
  const id = useId()
  const answered = Object.values(model.answers).some(Boolean)

  return <section aria-labelledby={heading} className="@container grid grid-cols-1 gap-4">
    <div className="flex flex-wrap items-baseline gap-x-3">
      <h2 id={heading} {...sectionHeading}>Questions</h2>
      <p className="text-sm text-muted-foreground">Optional.</p>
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
      <Button disabled={!model.canSubmit} onClick={() => { swap(); model.submit() }}>Submit</Button>
      <Button variant="outline" onClick={() => { swap(); model.skip() }}>Skip</Button>
      {/* This button goes once pressed, so focus moves to the heading. */}
      {answered && <Button variant="ghost" onClick={event => {
        event.currentTarget.closest('section')?.querySelector<HTMLElement>('[data-section-heading]')?.focus({ preventScroll: true })
        model.clearAnswers()
      }}>Clear answers</Button>}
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

function SuggestionSet({ set, changeAnswers, press, read }: {
  set: SetView; changeAnswers?: () => void
  press: (candidate: Candidate, action: ButtonAction) => void; read: (index: number, candidate: Candidate) => void
}) {
  const heading = useId()
  const starting = set.finding && set.books.every(book => !book)

  return <section aria-labelledby={heading} className="grid min-w-0 grid-cols-1">
    <div className="flex min-h-8 flex-wrap items-center justify-between gap-3 pb-3">
      <h2 id={heading} {...sectionHeading}>{setNames[set.id]}</h2>
      {changeAnswers && <Button variant="outline" onClick={changeAnswers}>Change answers</Button>}
    </div>
    <div className="@container pb-3">
      <div className="grid max-w-xl gap-1">
        <Total label="Target" weights={set.target} />
        {/* Hidden rather than removed while a place is empty, so the books below don't move. */}
        {set.actual && <div className={cn(!set.books.every(Boolean) && 'invisible')}><Total label="These five" weights={set.actual} /></div>}
      </div>
    </div>
    {set.books.map((item, index) => <Place key={index} index={index} content={item ? item.candidate.workId + ' ' + item.onToRead : ''}>
      {item ? <SuggestedBook candidate={item.candidate} onToRead={item.onToRead}
          press={action => press(item.candidate, action)} read={() => read(index, item.candidate)} />
        : starting ? index === 0 && <Finding label="Finding books…" className="border-t py-6" />
        : set.finding && <Finding label="Finding another book…" className="border-t py-6" />}
    </Place>)}
    {set.results && <p className="border-t pt-3 text-sm text-muted-foreground">{set.results}</p>}
  </section>
}
