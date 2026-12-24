// The Runs tab of the Admin page: spending across Holster and its budget, then what each run cost and came back with.
import { useEffect, useId, useState, type MouseEvent, type ReactNode } from 'react'
import type { UsageRun, UsageSummary } from '@/ai/types'
import { archetypes } from '@/insights/classification'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { averageWeights, toHundred } from '@/suggestions/nutrition'
import { questions } from '@/suggestions/questions'
import { summaryLimits } from '@/suggestions/reader'
import { setNames, whys, type Answers, type Classification, type ClassifyOutput, type RunOutput, type SearchOutput, type SuggestionsModel, type Weights } from '@/suggestions/types'
import { AiSpending } from './ai-usage'
import { ListCard } from './common'
import { Mix } from './suggested-book'
import { answersPercent, Facts } from './suggestions-rules'
import { count } from './suggestions-shared'

const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const signed = (points: number) => (points > 0 ? '+' : points < 0 ? '−' : '') + Math.abs(points)
const list = (values: string[]) => values.join(', ') || 'None'

// Such as "24 s" or "1 min 34 s".
function duration(ms: number) {
  const seconds = Math.round(ms / 1000)
  return (seconds >= 60 ? Math.floor(seconds / 60) + ' min ' : '') + seconds % 60 + ' s'
}

function primary(weights: Weights) {
  const most = Math.max(...archetypes.map(name => weights[name]))
  return archetypes.filter(name => weights[name] === most).join(' and ')
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  const heading = useId()
  return <section aria-labelledby={heading} className="@container grid grid-cols-1 gap-3">
    <h4 id={heading} className="text-base font-medium">{title}</h4>
    {children}
  </section>
}

// One of the books a run came back with.
function Found({ title, authors, mark, classification, facts }: {
  title: string; authors: string[]; mark?: string; classification: Classification; facts: (benefits: [string, ReactNode][]) => [string, ReactNode][]
}) {
  return <li className="grid grid-cols-1 gap-3 border-t py-5">
    <div className="flex items-baseline justify-between gap-4">
      <h5 className="min-w-0 font-medium wrap-anywhere">{title}
        <span className="font-normal text-muted-foreground"> {authors.join(', ')}</span></h5>
      {mark && <span className="shrink-0 font-medium">{mark}</span>}
    </div>
    <Mix weights={classification.weights} />
    <Facts facts={facts([
      ['Primary nutrient', primary(classification.weights)],
      ['Benefits', list(classification.benefits)],
      ['Rationale', classification.rationale],
    ])} />
  </li>
}

const chosen = (answers: Answers = {}) => questions.flatMap(({ id }) => answers[id] ?? [])
const askedFor = ({ made, answers, set }: SearchOutput) => made.sent.prompt ?? (chosen(answers).join(', ') || setNames[set])

function Search({ output, placeOf }: { output: SearchOutput; placeOf: SuggestionsModel['placeOf'] }) {
  const { made, target, candidates, summary } = output
  const { sent, took } = made
  const shown = candidates.filter(item => output.shown.includes(item.candidate.workId))
  const mixes: [string, Weights | undefined][] = [
    [made.lifetime ? 'Lifetime reading' : 'Recent reading', made.share && toHundred(made.share)],
    ['Reading target', made.reading],
    [made.need ? 'Prompt' : 'Answers', made.wanted && toHundred(made.wanted)],
    ['Final target', target],
    ['Books shown', shown.length ? averageWeights(shown.map(item => item.candidate.classification.weights)) : undefined],
  ]
  return <>
    {summary && <Part title="Summary"><p>{summary}</p></Part>}

    <Part title="Target">
      <ListCard>
        {mixes.flatMap(([name, weights]) => weights ? [<div key={name} role="group" aria-label={name}
          className="grid gap-x-4 gap-y-1 px-4 py-3 @lg:grid-cols-[9rem_minmax(0,1fr)] @lg:items-baseline">
          <span className="text-sm font-medium">{name}</span><Mix weights={weights} />
        </div>] : [])}
      </ListCard>
      {made.wanted && <p className="text-muted-foreground">The final target is {100 - answersPercent}% reading target, {answersPercent}% {made.need ? 'prompt' : 'answers'}.</p>}
      {sent.prompt && <Facts facts={[['Needs heard', list(made.need?.benefits ?? [])]]} />}
    </Part>

    <Part title="Sent to the AI">
      <Facts facts={[
        ...sent.prompt ? [['Prompt', <span className="whitespace-pre-wrap">{sent.prompt}</span>] as [string, ReactNode]] : [],
        ['Benefits wanted', list(sent.benefits)],
        ...sent.shift ? [['Lately', `More ${sent.shift.more}, less ${sent.shift.less}`] as [string, ReactNode]] : [],
        ['Favourite authors', list(sent.authors)],
        ['Favourite genres', list(sent.genres)],
        ['Type', sent.type ?? 'Either'],
        ['New to you', sent.novelty ? 'Preferred' : 'No preference'],
        ['Liked here', list(sent.interested)],
        ['Turned down', list(sent.declined.map(item => item.title + (item.dislikes ? ` (${whys[item.dislikes].toLowerCase()})` : '')))],
        ['Read', `${sent.read.length} titles${sent.read.length === summaryLimits.read ? ', the most it sends' : ''}`],
        ['To Read', list(sent.toRead.map(book => book.title))],
        ['Not to recommend', list(sent.avoid)],
      ]} />
    </Part>

    <Part title={'Books found (' + candidates.length + ')'}>
      <p className="text-muted-foreground">Ranked as they were then. The AI took {duration(took.aiMs)}, then finding and saving the books took {duration(took.ms - took.aiMs)}.</p>
      <ol className="grid grid-cols-1">
        {candidates.map(({ candidate: { workId, book, genres, classification, reason, reach }, gap, score, reasons, out }, index) => {
          const place = placeOf(output, workId)
          return <Found key={workId} title={index + 1 + '. ' + book.title} authors={book.authors} classification={classification}
            mark={place === 'declined' ? 'Not for me' : place ? 'Shown' : out ? 'Left out' : undefined}
            facts={about => [
              ['Why this book', reason],
              ...reach ? [['Reach', reach] as [string, ReactNode]] : [],
              ['From target', gap + ' points'],
              ['Score', [signed(score), ...reasons.map(({ label, points }) => `${label} (${signed(points)})`)].join(' · ')],
              ...about,
              ['Genres', list(genres)],
            ]} />
        })}
      </ol>
    </Part>
  </>
}

const Classified = ({ output }: { output: ClassifyOutput }) => <Part title={'Books classified (' + output.books.length + ')'}>
  <ol className="grid grid-cols-1">
    {output.books.map(({ workId, title, authors, classification }) =>
      <Found key={workId} title={title} authors={authors} classification={classification} facts={about => about} />)}
  </ol>
</Part>

function RunRow({ id, at, usage, output, placeOf }: { id: string; at: string; usage?: UsageRun; output?: RunOutput; placeOf: SuggestionsModel['placeOf'] }) {
  const search = output?.kind === 'search' ? output : undefined
  const classify = output ? output.kind === 'classify' : usage?.feature === 'classify-books'
  return <AccordionItem value={id}>
    <AccordionTrigger className="gap-4 py-3 font-sans hover:no-underline">
      <span className="grid min-w-0 flex-1 gap-1">
        <span>{classify ? 'Classify' : search?.more ? 'Show more' : 'Search for books'}</span>
        {search && <span className="truncate font-normal">{askedFor(search)}</span>}
        {output?.kind === 'classify' && <span className="font-normal">{count(output.books.length)}</span>}
        <span className="font-normal text-muted-foreground">
          {[when.format(new Date(at)), ...usage ? [usage.requests > 1 && usage.requests + ' requests',
            usage.inputTokens + usage.outputTokens > 0 && (usage.inputTokens + usage.outputTokens).toLocaleString() + ' tokens',
            usage.durationMs > 0 && 'AI took ' + duration(usage.durationMs),
            usage.stopped && 'Stopped early, cost is a maximum'] : [],
          ].filter(Boolean).join(' · ')}
        </span>
      </span>
      {/* Always four decimals, so runs that cost fractions of a cent can be compared. */}
      {usage && <span className="tabular-nums">${usage.costUsd.toFixed(4)}</span>}
    </AccordionTrigger>
    <AccordionContent className="grid grid-cols-1 gap-8 pt-2 pb-8 [&_p:not(:last-child)]:mb-0">
      {search ? <Search output={search} placeOf={placeOf} />
        : output?.kind === 'classify' ? <Classified output={output} />
        : <p className="text-muted-foreground">This browser has no output saved for this run.</p>}
    </AccordionContent>
  </AccordionItem>
}

// The costs load again whenever a request finishes, here or in another tab.
export function SuggestionsRuns({ model }: { model: SuggestionsModel }) {
  const { usage: load, setBudget, requests, placeOf } = model
  const outputs = model.outputs()
  const [usage, setUsage] = useState<UsageSummary>()
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const retry = (event: MouseEvent<HTMLElement>) => {
    // The button goes while it loads.
    event.currentTarget.closest<HTMLElement>('[role="tabpanel"]')?.focus({ preventScroll: true })
    setFailed(false)
    setTries(tries + 1)
  }

  const latest = outputs[0]?.run
  useEffect(() => {
    let open = true
    load().then(
      next => { if (open) { setUsage(next); setFailed(false) } },
      () => { if (open) setFailed(true) })
    return () => { open = false }
  }, [load, requests, latest, tries])

  const error = failed && <Alert>
    <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-foreground">
      Couldn’t load the latest costs.
      <Button variant="outline" onClick={retry}>Try again</Button>
    </AlertDescription>
  </Alert>
  if (!usage && !failed) return <p role="status" className="text-sm text-muted-foreground">Loading…</p>

  // Runs the cost log doesn't have, such as ones with mock answers, are listed without a cost.
  const paid = usage?.runs ?? []
  const runs = [
    ...paid.map(run => ({ id: run.id, at: run.at, usage: run, output: outputs.find(item => item.run === run.id) })),
    ...outputs.filter(item => !paid.some(run => run.id === item.run)).map(output => ({ id: output.run, at: output.at, usage: undefined, output })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  return <section aria-label="Runs" className="grid max-w-3xl grid-cols-1 gap-3">
    {error}
    {usage && <div className="mb-5 grid gap-1">
      <AiSpending usage={usage} setBudget={setBudget} saved={setUsage} />
      <p className="text-sm text-muted-foreground">Everything Holster’s AI does. Estimates from Anthropic’s prices, not your invoice, so set a limit in the Anthropic Console too.</p>
    </div>}
    {runs.length ? <Accordion type="multiple" className="border-y">
      {runs.map(run => <RunRow key={run.id} {...run} placeOf={placeOf} />)}
    </Accordion> : <p className="text-sm text-muted-foreground">No runs yet. Search for books to see one here.</p>}
  </section>
}
