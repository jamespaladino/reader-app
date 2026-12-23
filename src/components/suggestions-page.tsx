// The Suggestions page (see SPEC.md). It shows a SuggestionsModel and holds no logic of its own.
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { setSize } from '@/suggestions/pool'
import { questions } from '@/suggestions/questions'
import { promptLimit } from '@/suggestions/requests'
import { setNames, type NutritionRow, type Candidate, type SetId, type SetView, type SuggestionsModel, type Way, type Why } from '@/suggestions/types'
import { MessageResponse } from './ai-elements/message'
import { ArchetypeWeightRows } from './archetype-weights'
import { BlankState, Cover, FormField, ListCard, Modal, Page, PageLoader } from './common'
import { SuggestionsDiagnostics } from './suggestions-diagnostics'
import { SuggestionsUsage } from './suggestions-usage'
import { Benefits, greyscale, Mix, ReadDialog, runAction, SuggestedBook, type ButtonAction } from './suggested-book'

const about = 'Books feed three capacities: the Artist feels and expresses, the Warrior acts, and the Philosopher understands.'

// Diagnostics and Usage are for whoever runs the experiment, so a published build leaves them out.
const testing = import.meta.env.DEV

// A form (the questions or the prompt) and its suggestions take each other's place, and focus moves to whichever arrives.
// None has a heading on screen, so each is named for screen readers.
const section = (label: string) => ({ 'data-section': true, tabIndex: -1, 'aria-label': label })
const sectionStyle = 'scroll-mt-4 rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-ring'

// Not a stop of its own when tabbing, but focus lands here when the Classify button goes.
const panel = { tabIndex: -1, className: 'rounded-lg text-base focus-visible:ring-1 focus-visible:ring-ring' }

const count = (n: number) => n + (n === 1 ? ' book' : ' books')

export function SuggestionsPage({ model, tab = 'suggestions' }: { model: SuggestionsModel; tab?: 'suggestions' | 'insights' | 'diagnostics' | 'usage' }) {
  // The book whose Read dialog is open, and the place it was opened from.
  const [asking, setAsking] = useState<{ set: SetId; index: number; candidate: Candidate; moved: boolean }>()
  const askedAt = useRef<number>(undefined)
  // Search for books or Back has been pressed, so focus follows the section that arrives.
  const swapped = useRef(false)
  const showing = model.asking ? 'form' : model.set ? 'set' : undefined
  const swap = () => { swapped.current = true }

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
  // Changing the way of asking leaves focus on the switch. Safari doesn't focus a clicked button, so say not to follow.
  const choose = (way: Way) => {
    swapped.current = false
    model.choose(way)
  }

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
          {model.rows.length > 0 && <WaySwitch way={model.way} choose={choose} />}
          <Classify model={model} />
          {model.asking && (model.way === 'prompt' ? <Prompt model={model} swap={swap} /> : <Questions model={model} swap={swap} />)}
          {/* Each way has its own set, and nothing held for one carries to the other. */}
          {set && <SuggestionSet key={set.id} set={set} more={model.more}
            back={model.back && (() => { swap(); model.back?.() })}
            because={(candidate, why) => model.because(set.id, candidate.workId, why)} undo={candidate => model.undo(set.id, candidate.workId)}
            press={(candidate, action, moved) => void runAction(model.act, set.id, candidate, action, { moved })}
            read={(index, candidate, moved) => { askedAt.current = index; setAsking({ set: set.id, index, candidate, moved }) }} />}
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
    {asking && <ReadDialog title={asking.candidate.book.title} moved={asking.moved} close={() => setAsking(undefined)}
      save={reading => void runAction(model.act, asking.set, asking.candidate, 'read', { reading, moved: asking.moved })} />}
  </Page>
}

// The place itself, never a button in it: a held Enter would press that too.
const focusPlace = (place: HTMLElement | null | undefined) => place?.focus({ preventScroll: true })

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
      if (place && held.current && document.activeElement === document.body) focusPlace(place)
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

// The two ways of asking, being compared. One is always chosen.
function WaySwitch({ way, choose }: { way: Way; choose: (way: Way) => void }) {
  return <ToggleGroup type="single" variant="outline" role="radiogroup" aria-label="Way of asking"
    value={way} onValueChange={chosen => { if (chosen) choose(chosen as Way) }}>
    <ToggleGroupItem value="questions">Questions</ToggleGroupItem>
    <ToggleGroupItem value="prompt">Your own prompt</ToggleGroupItem>
  </ToggleGroup>
}

// A way of asking: its fields, then Search for books.
function AskForm({ label, disabled, search, children }: { label: string; disabled?: boolean; search: () => void; children: ReactNode }) {
  return <section {...section(label)} className={cn(sectionStyle, 'grid max-w-xl grid-cols-1 gap-6')}>
    {children}
    {/* On phones the button stays just above the navigation bar, whose height and safe area the offset repeats. */}
    <div className="sticky bottom-[calc(47px+.26rem+max(.26rem,env(safe-area-inset-bottom)))] border-t bg-background py-3 md:static md:border-0 md:py-0">
      <Button className="w-full md:w-auto" disabled={disabled} onClick={search}>Search for books</Button>
    </div>
  </section>
}

function Prompt({ model, swap }: { model: SuggestionsModel; swap: () => void }) {
  return <AskForm label="Your own prompt" disabled={!model.prompt.trim()} search={() => { swap(); model.search() }}>
    <FormField label="What do you want to read?">{id => <Textarea id={id} maxLength={promptLimit}
      placeholder="Something funny about getting older" value={model.prompt} onChange={event => model.write(event.target.value)} />}</FormField>
  </AskForm>
}

// A chosen option is filled solid, also under the pointer. Its border still changes when focused. The bottom scroll
// margin keeps a focused option clear of the phone's Search button and navigation.
const option = 'h-auto min-h-8 max-w-full shrink scroll-mb-32 py-1.5 whitespace-normal md:scroll-mb-0 '
  + 'data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground '
  + 'data-[state=on]:hover:bg-primary data-[state=on]:hover:text-primary-foreground data-[state=on]:focus-visible:border-ring'

function Questions({ model, swap }: { model: SuggestionsModel; swap: () => void }) {
  const id = useId()

  return <AskForm label="Questions" search={() => { swap(); model.search() }}>
    {questions.map(question => {
      // Type is two large tiles side by side; the others are pills that wrap. A toggle rises when focused, so each
      // group is isolated to keep it under the Search button and the navigation.
      const tiles = question.id === 'type'
      return <div key={question.id} className="grid gap-3">
        <h2 id={id + question.id} className="text-base leading-snug font-medium">{question.text}</h2>
        <ToggleGroup type="multiple" variant="outline" role="group" aria-labelledby={id + question.id}
          className={cn('isolate w-full', tiles ? 'grid grid-cols-2' : 'flex-wrap')}
          value={model.answers[question.id] ?? []} onValueChange={chosen => model.answer(question.id, chosen)}>
          {question.options.map(({ label }) => <ToggleGroupItem key={label} value={label}
            className={cn(option, tiles ? 'min-h-24 text-base' : 'rounded-full px-3')}>{label}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
    })}
  </AskForm>
}

function Finding({ label, className }: { label: string; className?: string }) {
  return <div role="status" className={cn('flex items-center gap-2 text-sm text-muted-foreground', className)}>
    <Spinner role={undefined} aria-hidden="true" />{label}
  </div>
}

function SuggestionSet({ set, back, more, press, read, because, undo }: {
  set: SetView; back?: () => void; more?: () => void; because: (candidate: Candidate, why: Why) => void; undo: (candidate: Candidate) => void
  // `moved`: it's already in the library, so its status changes.
  press: (candidate: Candidate, action: ButtonAction, moved: boolean) => void; read: (index: number, candidate: Candidate, moved: boolean) => void
}) {
  const starting = set.finding && set.books.every(book => !book)
  const firstMissing = set.books.indexOf(null)
  const list = useRef<HTMLElement>(null)
  const places = set.books.length
  // How many places there were when more were asked for. Focus goes to the first new one, which takes the button's spot.
  const asked = useRef<number>(undefined)
  const last = useRef(places)
  const focusAt = (index: number) => focusPlace(list.current?.querySelector<HTMLElement>(`[data-place="${index}"]`))
  useEffect(() => {
    if (asked.current !== undefined && places > asked.current) focusAt(asked.current)
    // The focused place went, because nothing was found for it.
    else if (places < last.current && document.activeElement === document.body) focusAt(places - 1)
    last.current = places
    asked.current = undefined
  }, [places])

  return <section ref={list} {...section(setNames[set.id])} className={cn(sectionStyle, 'grid min-w-0 grid-cols-1')}>
    {back && <Button variant="ghost" className="-ml-2.5 mb-3 justify-self-start" onClick={back}><ChevronLeft />Back</Button>}
    {/* Each word fades in as it's written, while the books are still being found. */}
    {set.summary && <div role="note" aria-label="Why these books" className="mb-6 max-w-xl">
      <MessageResponse skipHtml mode={starting ? 'streaming' : 'static'} animated isAnimating={starting}>{set.summary}</MessageResponse>
    </div>}
    {set.books.map((item, index) => <Place key={index} index={index} content={[item?.candidate.workId, item?.status, !!item?.declined].join()}>
      {item ? <SuggestedBook candidate={item.candidate} status={item.status} canDecline={item.canDecline} declined={item.declined}
          because={why => because(item.candidate, why)} undo={() => undo(item.candidate)}
          press={action => press(item.candidate, action, !!item.status)} read={() => read(index, item.candidate, !!item.status)} />
        : index !== firstMissing ? null
        : starting ? <Finding label="Finding books…" className="border-t py-6" />
        : set.finding ? <Finding label={firstMissing >= setSize ? 'Finding more books…' : 'Finding another book…'} className="border-t py-6" />
        : <p className="border-t py-6 text-sm text-muted-foreground">Not found yet.</p>}
    </Place>)}
    {more && !starting && <div className="border-t pt-6">
      <Button className="w-full md:w-auto" disabled={set.finding} onClick={() => {
        if (firstMissing >= 0) focusAt(firstMissing)
        else asked.current = places
        more()
      }}>Show more</Button>
    </div>}
  </section>
}
