// The Recommendations page (see SPEC.md). It shows a SuggestionsModel and holds no logic of its own.
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { MessageCircle, Signpost, type LucideIcon } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { setSize } from '@/suggestions/pool'
import { questions } from '@/suggestions/questions'
import { promptLimit } from '@/suggestions/requests'
import { setNames, type Candidate, type SetId, type SetView, type SuggestionsModel, type Way, type Why } from '@/suggestions/types'
import { MessageResponse } from './ai-elements/message'
import { BlankState, FormField, Page, PageLoader } from './common'
import { count, LeftOut, ModelError } from './suggestions-shared'
import { greyscale, ReadDialog, runAction, SuggestedBook, type ButtonAction } from './suggested-book'

const about = 'Books feed three capacities: the Artist feels and expresses, the Warrior acts, and the Philosopher understands.'

// The page's steps take each other's place, and focus moves to whichever arrives. Each is named for screen readers.
const section = (label: string) => ({ 'data-section': true, tabIndex: -1, 'aria-label': label })
const sectionStyle = 'scroll-mt-4 rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-ring'

export function SuggestionsPage({ model }: { model: SuggestionsModel }) {
  // The book whose Read dialog is open, and the place it was opened from.
  const [asking, setAsking] = useState<{ set: SetId; index: number; candidate: Candidate; moved: boolean }>()
  const askedAt = useRef<number>(undefined)
  // A step has been left, so focus follows the section that arrives.
  const swapped = useRef(false)
  const { step } = model
  const swap = () => { swapped.current = true }

  // The pressed button leaves with its section, as does a set whose first request fails.
  useEffect(() => {
    if (!swapped.current || document.activeElement !== document.body) return
    document.querySelector<HTMLElement>('[data-section]')?.focus({ preventScroll: true })
    // Each step starts at its top.
    document.querySelector('.page')?.scrollIntoView({ block: 'start' })
  }, [step])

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

  if (model.loading) return <Page title="Recommendations" description={about}><PageLoader label="Loading your reading…" /></Page>
  if (model.empty) return <Page title="Recommendations" description={about}>
    <BlankState title="No books read yet" description="Mark some books as Read to see what your reading nourishes.">
      <Button asChild><a href="#all">Go to Library</a></Button>
    </BlankState>
  </Page>

  const { set } = model
  const go = (move: () => void) => () => { swap(); move() }
  const heading = step === 'choose' ? { title: 'Recommendations', description: about }
    : step === 'set' ? { title: 'Recommendations' }
    : model.way === 'prompt' ? { title: 'Ask' } : { title: 'Guide me', description: 'Choose as many as you like, or none.' }

  return <Page {...heading} back={model.back && go(model.back)} className={greyscale}>
    <div className="grid grid-cols-1 gap-6">
      <ModelError model={model} />
      {model.unavailable && <Alert role="note"><AlertDescription>{model.unavailable}</AlertDescription></Alert>}

      {/* Not a stop of its own when tabbing, but focus lands here when the Classify button goes. */}
      <div data-content tabIndex={-1} className="grid grid-cols-1 gap-10 rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-ring">
        {step === 'choose' && <>
          {model.rows.length > 0 && !model.unavailable && <Ways choose={way => go(() => model.choose(way))()} last={model.last && go(model.last)} />}
          <Classify model={model} />
        </>}
        {step === 'ask' && (model.way === 'prompt' ? <Prompt model={model} swap={swap} /> : <Questions model={model} swap={swap} />)}
        {set && <SuggestionSet key={set.id} set={set} more={model.more}
          because={(candidate, why) => model.because(set.id, candidate.workId, why)} undo={candidate => model.undo(set.id, candidate.workId)}
          press={(candidate, action, moved) => void runAction(model.act, set.id, candidate, action, { moved })}
          read={(index, candidate, moved) => { askedAt.current = index; setAsking({ set: set.id, index, candidate, moved }) }} />}
        {/* With nothing else to show, say why rather than leave the page blank. */}
        {step === 'choose' && !model.classifying && !model.unclassified && (model.rows.length
          ? model.unavailable && <p className="text-sm text-muted-foreground">No saved recommendations yet.</p>
          : <LeftOut books={model.unmatched} />)}
      </div>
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

  return <div ref={ref} data-place={index} role="group" aria-label={'Recommendation ' + (index + 1)} tabIndex={-1}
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
    event.currentTarget.closest<HTMLElement>('[data-content]')?.focus({ preventScroll: true })
    model.classify()
  }

  if (classifying) return <div className="grid gap-2">
    <p className="text-sm">Classifying your books: {classifying.done} of {classifying.total}</p>
    <Progress aria-label="Classifying books" value={classifying.total ? classifying.done / classifying.total * 100 : 0} />
  </div>
  if (!unclassified) return null
  if (unavailable) return <p className="text-sm text-muted-foreground">{count(unclassified)} not classified yet.</p>
  // Once some are classified, the rest matter less than the two ways of asking.
  if (rows.length) return <div><Button variant="outline" onClick={start}>Classify {count(unclassified)}</Button></div>
  return <div className="grid justify-items-start gap-3">
    <p className="text-sm text-muted-foreground">Classify your books to get recommendations.</p>
    <Button onClick={start}>Classify {count(unclassified)}</Button>
  </div>
}

// The first step: the two ways of asking, being compared.
// Ask has the same icon as on a book's page.
const ways: { way: Way; icon: LucideIcon; title: string; description: string }[] = [
  { way: 'questions', icon: Signpost, title: 'Guide me', description: 'Pick from a few short questions.' },
  { way: 'prompt', icon: MessageCircle, title: 'Ask', description: 'Say it in your own words.' },
]

function Ways({ choose, last }: { choose: (way: Way) => void; last?: () => void }) {
  return <section {...section('Ways to ask')} className={cn(sectionStyle, 'grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2')}>
    {ways.map(({ way, icon: Icon, title, description }) => <Item asChild key={way} variant="outline" className="flex-nowrap p-4 text-left hover:bg-muted">
      <button type="button" onClick={() => choose(way)}>
        <ItemMedia><Icon className="size-5" aria-hidden="true" /></ItemMedia>
        <ItemContent>
          <ItemTitle className="text-base">{title}</ItemTitle>
          <ItemDescription>{description}</ItemDescription>
        </ItemContent>
      </button>
    </Item>)}
    {last && <Button variant="ghost" className="-ml-2.5 justify-self-start" onClick={last}>See your last recommendations</Button>}
  </section>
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
  return <AskForm label="Your prompt" disabled={!model.prompt.trim()} search={() => { swap(); model.search() }}>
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

function SuggestionSet({ set, more, press, read, because, undo }: {
  set: SetView; more?: () => void; because: (candidate: Candidate, why: Why) => void; undo: (candidate: Candidate) => void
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
