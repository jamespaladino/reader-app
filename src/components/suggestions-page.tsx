// The Suggestions page (see SPEC.md). It shows a SuggestionsModel and holds no logic of its own.
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { questions } from '@/suggestions/questions'
import { setNames, type NutritionRow, type Candidate, type Declined, type SetId, type SetView, type SuggestionsModel } from '@/suggestions/types'
import { ArchetypeWeightRows } from './archetype-weights'
import { BlankState, Cover, ListCard, Modal, Page, PageLoader } from './common'
import { SuggestionsDiagnostics } from './suggestions-diagnostics'
import { SuggestionsUsage } from './suggestions-usage'
import { Benefits, DeclinedBook, greyscale, Mix, ReadDialog, runAction, SuggestedBook, type ButtonAction } from './suggested-book'

const about = 'Books feed three capacities: the Artist feels and expresses, the Warrior acts, and the Philosopher understands.'

// Diagnostics and Usage are for whoever runs the experiment, so a published build leaves them out.
const testing = import.meta.env.DEV

// The questions and the suggestions take each other's place, and focus moves to whichever arrives. Neither has a heading
// on screen, so each is named for screen readers.
const section = (label: string) => ({ 'data-section': true, tabIndex: -1, 'aria-label': label })
const sectionStyle = 'scroll-mt-4 rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-ring'

// Not a stop of its own when tabbing, but focus lands here when the Classify button goes.
const panel = { tabIndex: -1, className: 'rounded-lg text-base focus-visible:ring-1 focus-visible:ring-ring' }

const count = (n: number) => n + (n === 1 ? ' book' : ' books')

export function SuggestionsPage({ model, tab = 'suggestions' }: { model: SuggestionsModel; tab?: 'suggestions' | 'insights' | 'diagnostics' | 'usage' }) {
  // The book whose Read dialog is open, and the place it was opened from.
  const [asking, setAsking] = useState<{ set: SetId; index: number; candidate: Candidate }>()
  const askedAt = useRef<number>(undefined)
  // The book turned down last, until there's a reason or anything else is done.
  const [gone, setGone] = useState<Gone>()
  // Search for books or Back has been pressed, so focus follows the section that arrives.
  const swapped = useRef(false)
  const showing = model.asking ? 'questions' : model.set ? 'set' : undefined

  // The pressed button leaves with its section, as does a set whose first request fails.
  useEffect(() => {
    if (!swapped.current || document.activeElement !== document.body) return
    const arrived = document.querySelector<HTMLElement>('[data-section]')
    arrived?.focus({ preventScroll: true })
    // Its start, since it can be taller than the screen.
    if (arrived && arrived.getBoundingClientRect().top < 0) arrived.scrollIntoView({ block: 'start' })
  }, [showing])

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
    <div className="grid grid-cols-1 gap-6">
      {model.error && <Alert>
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-foreground">
          {model.error}
          <Button variant="outline" onClick={model.retry}>Try again</Button>
        </AlertDescription>
      </Alert>}
      {model.unavailable && <Alert role="note"><AlertDescription>{model.unavailable}</AlertDescription></Alert>}

      {/* Only what's on screen is mounted. Requests, answers, the set and the Read dialog live outside the tabs. */}
      <Tabs defaultValue={tab} className="gap-6">
        <TabsList>
          <TabsTrigger value="suggestions">Suggestions</TabsTrigger>
          <TabsTrigger value="insights">Insights</TabsTrigger>
          {testing && <><TabsTrigger value="diagnostics">Diagnostics</TabsTrigger>
            <TabsTrigger value="usage">Usage</TabsTrigger></>}
        </TabsList>
        <TabsContent value="suggestions" {...panel} className={cn(panel.className, 'grid grid-cols-1 gap-10')}>
          <Classify model={model} />
          {model.asking && <Questions model={model} swap={() => { swapped.current = true }} />}
          {set && <SuggestionSet set={set} more={model.more}
            back={model.back && (() => { swapped.current = true; setGone(undefined); model.back?.() })}
            stuck={!!model.error || !!model.unavailable}
            gone={gone?.set === set.id ? gone : undefined} forget={() => setGone(undefined)}
            press={async (index, candidate, action) => {
              const declined = await runAction(model.act, set.id, candidate, action)
              setGone(declined && { set: set.id, index, title: candidate.book.title, declined })
            }}
            read={(index, candidate) => { askedAt.current = index; setAsking({ set: set.id, index, candidate }) }} />}
          {/* With nothing else to show, say why rather than leave the tab blank. */}
          {!model.asking && !set && !model.classifying && !model.unclassified && (model.rows.length
            ? <p className="text-sm text-muted-foreground">No saved suggestions yet.</p>
            : <LeftOut books={model.unmatched} />)}
        </TabsContent>
        <TabsContent value="insights" {...panel}>
          <Nutrition model={model} />
        </TabsContent>
        {testing && <><TabsContent value="diagnostics" {...panel}>
          <SuggestionsDiagnostics diagnose={model.diagnose} />
        </TabsContent>
        <TabsContent value="usage" {...panel}>
          <SuggestionsUsage load={model.usage} requests={model.requests} />
        </TabsContent></>}
      </Tabs>
    </div>
    {asking && <ReadDialog title={asking.candidate.book.title} close={() => setAsking(undefined)}
      save={reading => void runAction(model.act, asking.set, asking.candidate, 'read', reading)} />}
  </Page>
}

type Gone = { set: SetId; index: number; title: string; declined: Declined }

// The book's first button if there is one, else the place itself. Also the place itself above the reasons for turning a
// book down, so another Enter doesn't pick one.
const focusPlace = (place: HTMLElement) => ((!place.querySelector('[data-gone]') && place.querySelector<HTMLElement>('[aria-haspopup="menu"]')) || place).focus({ preventScroll: true })

// One of the places in the list. It stays while books come and go, so keyboard focus has somewhere to stay. When the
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

// Starts classifying the Read books that haven't been, and shows how far it has got.
function Classify({ model }: { model: SuggestionsModel }) {
  const { classifying, rows, unclassified, unavailable } = model
  const start = (event: MouseEvent<HTMLElement>) => {
    event.currentTarget.closest<HTMLElement>('[role="tabpanel"]')?.focus({ preventScroll: true })
    model.classify()
  }

  if (classifying) return <div className="grid gap-2">
    <p className="text-sm">Classifying your books: {classifying.done} of {classifying.total}</p>
    <Progress aria-label="Classifying books" value={classifying.total ? classifying.done / classifying.total * 100 : 0} />
  </div>
  if (!unclassified) return null
  if (unavailable) return <p className="text-sm text-muted-foreground">{count(unclassified)} not classified yet.</p>
  // Once some are classified, the rest matter less than the questions and the set.
  if (rows.length) return <div><Button variant="outline" onClick={start}>Classify {count(unclassified)}</Button></div>
  return <div className="grid justify-items-start gap-3">
    <p className="text-sm text-muted-foreground">Classify your books to get suggestions.</p>
    <Button onClick={start}>Classify {count(unclassified)}</Button>
  </div>
}

function LeftOut({ books }: { books: number }) {
  return books > 0 && <p className="text-sm text-muted-foreground">{count(books)} left out: no match on Open Library.</p>
}

function Nutrition({ model }: { model: SuggestionsModel }) {
  const heading = useId()
  const [open, setOpen] = useState<string>()
  const row = model.rows.find(item => item.label === open)
  const { rows, unmatched } = model

  if (!rows.length) return <div className="grid gap-3">
    <p className="text-sm text-muted-foreground">No books classified yet.</p>
    <LeftOut books={unmatched} />
  </div>

  return <section aria-labelledby={heading} className="grid grid-cols-1 gap-3">
    <h2 id={heading} className="text-2xl">Reading nutrition</h2>

    <div className="@container">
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
    </div>

    <LeftOut books={unmatched} />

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

// A chosen option is filled solid, also under the pointer. Its border still changes when focused. The bottom scroll
// margin keeps a focused option clear of the phone's Search button and navigation.
const option = 'h-auto min-h-8 max-w-full shrink scroll-mb-32 py-1.5 whitespace-normal md:scroll-mb-0 '
  + 'data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground '
  + 'data-[state=on]:hover:bg-primary data-[state=on]:hover:text-primary-foreground data-[state=on]:focus-visible:border-ring'

function Questions({ model, swap }: { model: SuggestionsModel; swap: () => void }) {
  const id = useId()

  return <section {...section('Questions')} className={cn(sectionStyle, 'grid max-w-xl grid-cols-1 gap-6')}>
    {questions.map(question => {
      // Type is two large tiles side by side; the others are pills that wrap. A toggle rises when focused, so each
      // group is isolated to keep it under the Search button and the navigation.
      const tiles = question.id === 'type'
      return <div key={question.id} className="grid gap-3">
        <h2 id={id + question.id} className="text-base leading-snug font-medium">{question.text}</h2>
        <ToggleGroup type="single" variant="outline" role="radiogroup" aria-labelledby={id + question.id}
          className={cn('isolate w-full', tiles ? 'grid grid-cols-2' : 'flex-wrap')}
          value={model.answers[question.id] ?? ''} onValueChange={answer => model.answer(question.id, answer)}>
          {question.options.map(({ label }) => <ToggleGroupItem key={label} value={label}
            className={cn(option, tiles ? 'min-h-24 text-base' : 'rounded-full px-3')}>{label}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
    })}
    {/* On phones the button stays just above the navigation bar, whose height and safe area the offset repeats. */}
    <div className="sticky bottom-[calc(47px+.26rem+max(.26rem,env(safe-area-inset-bottom)))] border-t bg-background py-3 md:static md:border-0 md:py-0">
      <Button className="w-full md:w-auto" onClick={() => { swap(); model.search() }}>Search for books</Button>
    </div>
  </section>
}

function Finding({ label, className }: { label: string; className?: string }) {
  return <div role="status" className={cn('flex items-center gap-2 text-sm text-muted-foreground', className)}>
    <Spinner role={undefined} aria-hidden="true" />{label}
  </div>
}

function SuggestionSet({ set, stuck, gone, forget, back, more, press, read }: {
  set: SetView; stuck: boolean; gone?: Gone; forget: () => void; back?: () => void; more?: () => void
  press: (index: number, candidate: Candidate, action: ButtonAction) => void; read: (index: number, candidate: Candidate) => void
}) {
  const starting = set.finding && set.books.every(book => !book)
  const missing = set.books.filter(book => !book).length
  const firstMissing = set.books.indexOf(null)
  const list = useRef<HTMLElement>(null)
  const places = set.books.length
  // How many places there were when more were asked for. Focus goes to the first new one, which takes the button's spot.
  const asked = useRef<number>(undefined)
  const focusAt = (index: number) => list.current?.querySelector<HTMLElement>(`[data-place="${index}"]`)?.focus({ preventScroll: true })
  useEffect(() => {
    if (asked.current !== undefined && places > asked.current) focusAt(asked.current)
    asked.current = undefined
  }, [places])

  return <section ref={list} {...section(setNames[set.id])} className={cn(sectionStyle, 'grid min-w-0 grid-cols-1')}>
    {back && <Button variant="ghost" className="-ml-2.5 mb-3 justify-self-start" onClick={back}><ChevronLeft />Back</Button>}
    {set.books.map((item, index) => <Place key={index} index={index} content={[item?.candidate.workId, item?.status, gone?.index === index && gone.title].join()}>
      {gone?.index === index && <div data-gone><DeclinedBook title={gone.title} declined={gone.declined} close={forget} /></div>}
      {item ? <SuggestedBook candidate={item.candidate} status={item.status} canDecline={item.canDecline}
          press={action => press(index, item.candidate, action)} read={() => read(index, item.candidate)} />
        : index !== firstMissing ? null
        : starting ? <Finding label="Finding books…" className="border-t py-6" />
        : set.finding ? <Finding label={missing > 1 ? 'Finding more books…' : 'Finding another book…'} className="border-t py-6" />
        : stuck && <p className="border-t py-6 text-sm text-muted-foreground">{missing > 1 ? 'No more books yet.' : 'No replacement yet.'}</p>}
    </Place>)}
    {more && !starting && <div className="border-t pt-6">
      <Button className="w-full md:w-auto" disabled={set.finding} onClick={() => {
        forget()
        if (firstMissing >= 0) focusAt(firstMissing)
        else asked.current = places
        more()
      }}>Search for books</Button>
    </div>}
  </section>
}
