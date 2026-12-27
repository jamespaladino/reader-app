// The Recommendations page (see SPEC.md). It shows a SuggestionsModel and holds no logic of its own.
import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { ArrowUp, Compass, MessageCircle, type LucideIcon } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { setSize } from '@/suggestions/pool'
import { questions } from '@/suggestions/questions'
import { promptLimit } from '@/suggestions/requests'
import { setNames, type Candidate, type SetId, type SetView, type SuggestionsModel, type Way, type Why } from '@/suggestions/types'
import { MessageResponse } from './ai-elements/message'
import { PromptInput, PromptInputBody, PromptInputFooter, PromptInputSubmit, PromptInputTextarea } from './ai-elements/prompt-input'
import { AskSheet, BlankState, Choice, Choices, FormSheet, Page, PageLoader, usePhonePage } from './common'
import { count, LeftOut, ModelError } from './suggestions-shared'
import { greyscale, ReadDialog, runAction, SuggestedBook, type ButtonAction } from './suggested-book'
import type { Status } from '@/library'

const foundRoute = '#search/recommendations'

const about = 'Books nourish the way we feel, act and think. Tell Holster what you’re seeking, or let your reading history guide you.'

// The page's steps take each other's place, and focus moves to whichever arrives. Each is named for screen readers.
const section = (label: string) => ({ 'data-section': true, tabIndex: -1, 'aria-label': label })
const sectionStyle = 'scroll-mt-4 rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-ring'

// `first` is the page to ask from, in place of this page's own first step: Search.
// `found` is whether the address is that of the books found from there.
export function SuggestionsPage({ model, first, found = false }: { model: SuggestionsModel; first?: (ask: (way: Way) => void) => ReactNode; found?: boolean }) {
  // The book whose Read dialog is open, and the place it was opened from.
  const [asking, setAsking] = useState<{ set: SetId; index: number; candidate: Candidate; status?: Status }>()
  const askedAt = useRef<number>(undefined)
  // A step has been left, so focus follows the section that arrives.
  const swapped = useRef(false)
  const { step, seeking } = model

  // Search for books was pressed, so its pane closing isn't the reader closing it.
  const pressed = useRef(false)
  const wasFound = useRef(found)
  useEffect(() => {
    if (!first) return
    if (wasFound.current && !found) model.leave()
    // Such as after a reload, which doesn't keep them.
    else if (found && !seeking) location.replace('#search')
    wasFound.current = found
  }, [found, seeking])

  // The pressed button leaves with its section, as does a set whose first request fails.
  useEffect(() => {
    if (!swapped.current || document.activeElement !== document.body) return
    document.querySelector<HTMLElement>('[data-section]')?.focus({ preventScroll: true })
    // Each step starts at its top.
    document.querySelector('.page')?.scrollIntoView({ block: 'start' })
  }, [step, seeking])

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

  const go = (move: () => void) => () => { swapped.current = true; move() }
  const readDialog = asking && <ReadDialog status={asking.status} close={() => setAsking(undefined)}
    save={reading => void runAction(model.act, asking.set, asking.candidate, 'read', { reading, moved: !!asking.status })} />
  const showSet = (set: SetView) => <SuggestionSet key={set.id} set={set} more={model.more}
    because={(candidate, why) => model.because(set.id, candidate.workId, why)} undo={candidate => model.undo(set.id, candidate.workId)}
    press={(candidate, action, moved) => void runAction(model.act, set.id, candidate, action, { moved })}
    read={(index, candidate, status) => { askedAt.current = index; setAsking({ set: set.id, index, candidate, status }) }} />

  if (first) {
    const { way } = model
    const pane = {
      model,
      close: () => {
        if (pressed.current) return
        model.leave()
        // Back to the row it was opened from, once the pane has gone.
        setTimeout(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>(`[data-way="${way}"]`)?.focus({ preventScroll: true }) })
      },
      search: go(() => {
        pressed.current = true
        model.seek()
        // A phone's pane has a step in the history, which the books take over.
        if (history.state?.holsterEntryPage) location.replace(foundRoute)
        else location.hash = foundRoute
      }),
    }
    if (!model.seeking) return <>
      {first(chosen => { pressed.current = false; model.choose(chosen) })}
      {way && (way === 'prompt' ? <Ask {...pane} /> : <Questions {...pane} />)}
    </>
    return <Page title="Recommendations" width="narrow" back={go(() => history.back())} className={greyscale}>
      <div className="grid grid-cols-1 gap-6">
        <ModelError model={model} />
        {model.set ? showSet(model.set) : !model.error && <section {...section('Finding books')} className={sectionStyle}>
          {model.classifying?.total ? <Classifying {...model.classifying} /> : <Finding label="Finding books…" />}
        </section>}
      </div>
      {readDialog}
    </Page>
  }

  if (model.loading) return <Page title="Recommendations" description={about}><PageLoader label="Loading your reading…" /></Page>
  if (model.empty) return <Page title="Recommendations" description={about}>
    <BlankState title="No books read yet" description="Mark some books as Read to see what your reading nourishes.">
      <Button size="lg" asChild><a href="#all">Go to Library</a></Button>
    </BlankState>
  </Page>

  const { set } = model
  const pane = { model, close: go(() => model.back?.()), search: go(model.search) }

  // A way of asking opens in a pane over the first step.
  return <Page title="Recommendations" description={set ? undefined : about} back={set && model.back && go(model.back)} className={greyscale}>
    <div className="grid grid-cols-1 gap-6">
      <ModelError model={model} />
      {model.unavailable && <Alert role="note"><AlertDescription>{model.unavailable}</AlertDescription></Alert>}

      {/* Not a stop of its own when tabbing, but focus lands here when the Classify button goes. */}
      <div data-content tabIndex={-1} className="grid grid-cols-1 gap-10 rounded-lg outline-none focus-visible:ring-1 focus-visible:ring-ring">
        {!set && <>
          {model.rows.length > 0 && !model.unavailable && <Ways choose={model.choose} />}
          <Classify model={model} />
        </>}
        {set && showSet(set)}
        {/* With nothing else to show, say why rather than leave the page blank. */}
        {!set && !model.classifying && !model.unclassified && (model.rows.length
          ? model.unavailable && <p className="text-sm text-muted-foreground">No saved recommendations yet.</p>
          : <LeftOut books={model.unmatched} />)}
      </div>
    </div>
    {step === 'ask' && (model.way === 'prompt' ? <Ask {...pane} /> : <Questions {...pane} />)}
    {readDialog}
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

function Classifying({ done, total }: { done: number; total: number }) {
  return <div className="grid gap-2">
    <p className="text-sm">Classifying your books: {done} of {total}</p>
    <Progress aria-label="Classifying books" value={total ? done / total * 100 : 0} />
  </div>
}

// Starts classifying the Read books that haven't been, and shows how far it has got.
function Classify({ model }: { model: SuggestionsModel }) {
  const { classifying, rows, unclassified, unavailable } = model
  const start = (event: MouseEvent<HTMLElement>) => {
    event.currentTarget.closest<HTMLElement>('[data-content]')?.focus({ preventScroll: true })
    model.classify()
  }

  if (classifying) return <Classifying {...classifying} />
  if (!unclassified) return null
  if (unavailable) return <p className="text-sm text-muted-foreground">{count(unclassified)} not classified yet.</p>
  // Once some are classified, the rest matter less than the two ways of asking.
  if (rows.length) return <div><Button size="lg" variant="outline" onClick={start}>Classify {count(unclassified)}</Button></div>
  return <div className="grid justify-items-start gap-3">
    <p className="text-sm text-muted-foreground">Classify your books to get recommendations.</p>
    <Button size="lg" onClick={start}>Classify {count(unclassified)}</Button>
  </div>
}

// The first step: the two ways of asking, being compared.
// Ask has the same icon as on a book's page.
export const ways: { way: Way; icon: LucideIcon; label: string }[] = [
  { way: 'questions', icon: Compass, label: 'Guide me' },
  { way: 'prompt', icon: MessageCircle, label: 'Ask' },
]

function Ways({ choose }: { choose: (way: Way) => void }) {
  return <section {...section('Ways to ask')} className={cn(sectionStyle, 'max-w-xl')}>
    <Choices>
      {ways.map(({ way, icon: Icon, label }) => <Choice key={way} onClick={() => choose(way)}><Icon aria-hidden="true" />{label}</Choice>)}
    </Choices>
  </section>
}

type Pane = { model: SuggestionsModel; close: () => void; search: () => void }

// Like Ask on a book's page. The books take the pane's place rather than arriving in it.
function Ask({ model, close, search }: Pane) {
  const page = usePhonePage(close)
  const blank = !model.prompt.trim()
  if (model.unavailable) return <Unavailable title="Ask" page={page} close={close} reason={model.unavailable} />
  return <AskSheet page={page} title="Ask" close={close}>
    <BlankState className="flex-1" icon={<MessageCircle />} title="What do you want to read?" description="Say it in your own words, such as something funny about getting older." />
    <div className={page.root ? 'px-7' : 'px-6'}>
      <PromptInput onSubmit={() => { if (!blank) search() }}>
        <PromptInputBody>
          <PromptInputTextarea aria-label="What do you want to read?" placeholder="Ask for books" value={model.prompt} maxLength={promptLimit}
            autoFocus={!page.root} className="min-h-14 px-3.5 pt-3.5 pb-2 text-sm md:text-sm" onChange={event => model.write(event.target.value)}
            // On phones Return adds a new line, and the button searches.
            onKeyDownCapture={event => { if (page.root && event.key === 'Enter') event.stopPropagation() }} />
        </PromptInputBody>
        <PromptInputFooter className="justify-end">
          <Tooltip>
            {/* aria-disabled rather than disabled: a disabled control would fade the whole input group. */}
            <TooltipTrigger asChild><PromptInputSubmit aria-label="Search for books" aria-disabled={blank}
              className="aria-disabled:pointer-events-none aria-disabled:opacity-50"><ArrowUp className="size-4" /></PromptInputSubmit></TooltipTrigger>
            <TooltipContent>Search for books</TooltipContent>
          </Tooltip>
        </PromptInputFooter>
      </PromptInput>
    </div>
  </AskSheet>
}

// In place of a pane's contents when the AI can't be used here.
function Unavailable({ title, reason, page, close }: { title: string; reason: string; page: ReturnType<typeof usePhonePage>; close: () => void }) {
  return <AskSheet page={page} title={title} close={close}>
    <BlankState className="flex-1" title={title + ' isn’t available'} description={reason} />
  </AskSheet>
}

// A chosen option is filled solid, also under the pointer. Its border still changes when focused. The scroll
// margin keeps a focused option clear of the phone's top bar.
const option = 'h-auto min-h-8 max-w-full shrink scroll-mt-20 py-1 whitespace-normal '
  + 'data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground '
  + 'data-[state=on]:hover:bg-primary data-[state=on]:hover:text-primary-foreground data-[state=on]:focus-visible:border-ring'

// Like Add note.
function Questions({ model, close, search }: Pane) {
  const page = usePhonePage(close)
  const id = useId()
  if (model.unavailable) return <Unavailable title="Guide me" page={page} close={close} reason={model.unavailable} />

  return <FormSheet page={page} title="Guide me" close={close}
    actionAtBottom action={<Button size={page.root ? 'lg' : 'default'} onClick={search}>Search for books</Button>}>
    <section aria-label="Questions" className="grid grid-cols-1 gap-9 pt-2">{questions.map(question => {
      // A toggle rises when focused, so each group is isolated to keep it under the phone's top bar.
      return <div key={question.id} className="grid gap-3">
        <h2 id={id + question.id} className="font-sans text-sm leading-snug font-medium">{question.text}</h2>
        <ToggleGroup type="multiple" variant="outline" role="group" aria-labelledby={id + question.id}
          className="isolate w-full flex-wrap"
          value={model.answers[question.id] ?? []} onValueChange={chosen => model.answer(question.id, chosen)}>
          {question.options.map(({ label }) => <ToggleGroupItem key={label} value={label}
            className={cn(option, 'rounded-full px-3')}>{label}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
    })}</section>
  </FormSheet>
}

function Finding({ label, className }: { label: string; className?: string }) {
  return <div role="status" className={cn('flex items-center gap-2 text-sm text-muted-foreground', className)}>
    <Spinner role={undefined} aria-hidden="true" />{label}
  </div>
}

function SuggestionSet({ set, more, press, read, because, undo }: {
  set: SetView; more?: () => void; because: (candidate: Candidate, why: Why) => void; undo: (candidate: Candidate) => void
  // `moved`: it's already in the library, so its status changes.
  press: (candidate: Candidate, action: ButtonAction, moved: boolean) => void; read: (index: number, candidate: Candidate, status?: Status) => void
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
          press={action => press(item.candidate, action, !!item.status)} read={() => read(index, item.candidate, item.status)} />
        : index !== firstMissing ? null
        : starting ? <Finding label="Finding books…" className="border-t py-6" />
        : set.finding ? <Finding label={firstMissing >= setSize ? 'Finding more books…' : 'Finding another book…'} className="border-t py-6" />
        : <p className="border-t py-6 text-sm text-muted-foreground">Not found yet.</p>}
    </Place>)}
    {more && !starting && <div className="border-t pt-6">
      <Button size="lg" className="w-full md:w-auto" disabled={set.finding} onClick={() => {
        if (firstMissing >= 0) focusAt(firstMissing)
        else asked.current = places
        more()
      }}>Show more</Button>
    </div>}
  </section>
}
