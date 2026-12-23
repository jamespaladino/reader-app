// The Diagnostics tab of the Suggestions page: how the latest set was chosen. For whoever runs the experiment, not readers.
import { useId, type ReactNode } from 'react'
import { archetypes } from '@/insights/classification'
import { answersPart, averageWeights, recentMinimum, recentYears, targetMinimum, toHundred } from '@/suggestions/nutrition'
import { declineLimit, laterDays, likedRating, setSize, tastePoints } from '@/suggestions/pool'
import { classifySystem, promptRule, suggestSystem } from '@/suggestions/prompts'
import { questions, surprise } from '@/suggestions/questions'
import { lovedMinimum, summaryLimits } from '@/suggestions/reader'
import { candidateCount } from '@/suggestions/requests'
import { setNames, whys, type Diagnosis, type Weights } from '@/suggestions/types'
import { ListCard } from './common'
import { Mix } from './suggested-book'
import { duration } from './suggestions-usage'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './ui/accordion'

const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const signed = (points: number) => (points > 0 ? '+' : points < 0 ? '−' : '') + Math.abs(points)

function primary(weights: Weights) {
  const most = Math.max(...archetypes.map(name => weights[name]))
  return archetypes.filter(name => weights[name] === most).join(' and ')
}

function Part({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const heading = useId()
  return <section aria-labelledby={heading} className="@container grid grid-cols-1 gap-3">
    <div>
      <h2 id={heading} className="text-lg">{title}</h2>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </div>
    {children}
  </section>
}

// A name and its value: beside each other where there's room.
function Facts({ facts }: { facts: [name: string, value: ReactNode][] }) {
  return <dl className="grid gap-x-4 gap-y-1 text-sm @lg:grid-cols-[9rem_minmax(0,1fr)]">
    {facts.map(([name, value]) => <div key={name} className="contents">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="mb-2 wrap-anywhere @lg:mb-0">{value}</dd>
    </div>)}
  </dl>
}

const answersPercent = Math.round(answersPart * 100)

// The whole recipe. Its numbers and the AI's instructions come from the code that uses them, so they can't fall out of date.
// A function, so a published build can leave it out.
const rules = (): { title: string; content: ReactNode }[] => [
  { title: 'Target', content: <Facts facts={[
    ['Recent reading', `The average of classified books finished in the last ${recentYears} calendar years, counting this one, or of all classified Read books when that’s fewer than ${recentMinimum}. Every book counts equally.`],
    ['Reading target', `For each archetype, 66.7 minus its share of recent reading, and at least ${targetMinimum}. Then scaled to total 100 and rounded to 5s. With no classified books, an equal split.`],
    ['Answers', 'Each question’s chosen answers are averaged, then the questions, so every question counts the same. Answers without weights are skipped.'],
    ['Prompt', 'Takes the place of the answers, so the final target is the reading target.'],
    ['Final target', `${100 - answersPercent}% reading target, ${answersPercent}% answers, rounded to 5s. With no weighted answers, the reading target.`],
  ]} /> },
  { title: 'Answers', content: <div className="grid gap-5">
    <p>Artist / Warrior / Philosopher, then the benefits asked for.</p>
    {questions.filter(({ id }) => id !== 'type').map(({ id, text, options }) => <div key={id} className="grid gap-2">
      <h3 className="text-sm font-medium">{text}</h3>
      <Facts facts={options.map(({ label, weights, benefits }) => [label, weights
        ? `${archetypes.map(name => weights[name]).join(' / ')} · ${benefits.join(', ')}`
        : label === surprise ? 'No weights. Prefers new authors and genres' : 'No weights'])} />
    </div>)}
    <p>Fiction or Nonfiction limits every book to that type and doesn’t change the target. Choosing both is the same as neither.</p>
  </div> },
  { title: 'Sent to the AI', content: <Facts facts={[
    ['Read', `Up to ${summaryLimits.read} titles with ratings, highest rated first, then most recent.`],
    ['To Read', `Up to ${summaryLimits.toRead} titles. The AI may suggest them.`],
    ['Favourites', `The ${summaryLimits.favourites} most common authors and genres among books rated ${likedRating} or 5, or among all Read books when fewer than ${lovedMinimum} are.`],
    ['Feedback', `The latest ${summaryLimits.feedback} suggestions added to To Read or Reading, and the latest ${summaryLimits.feedback} turned down, except Not right now and Already know it.`],
    ['Not to suggest', `Up to ${summaryLimits.avoid} titles: books being read, suggestions showing now, and suggestions already added or turned down. The prompt and the questions each count only their own showing suggestions, so both can find the same books.`],
  ]} /> },
  { title: 'Ranking', content: <Facts facts={[
    ['First', 'Closest to the target. 5 and 10 points away count the same, as do 15 and 20.'],
    ['Then', 'The highest taste score, then the AI’s order.'],
    ['Liked', `Books rated ${likedRating} or 5, and suggestions added to To Read or Reading.`],
    ['Shared with liked', `+${tastePoints.author} per author, +${tastePoints.genre} per genre up to ${tastePoints.genresAtMost}, +${tastePoints.benefit} per benefit.`],
    ['Shared with turned down', 'The same points, taken away. Not this author counts only authors, Not this subject only genres, and no reason counts everything. Not right now and Already know it count nothing.'],
    [surprise, `Instead of points for liked books, +${tastePoints.newAuthor} for a new author and +${tastePoints.newGenre} when every genre is new.`],
  ]} /> },
  { title: 'Finding books', content: <Facts facts={[
    ['Each request', `${candidateCount} candidates, ${setSize} shown. The rest wait for Show more.`],
    ['Dropped', 'Books not found on Open Library, of the wrong type, already Read or Reading, or turned down. Also any whose weights don’t total about 100, or with fewer than 3 benefits.'],
    ['Not right now', `Can come back after ${laterDays} days.`],
    ['Asks again', `Only when Search for books or Show more is pressed: when candidates run out, when the answers or the prompt have changed, or after ${declineLimit} Not for me in a row, which drops the unused candidates. Not right now and Already know it don’t count.`],
  ]} /> },
  { title: 'AI instructions: suggesting', content: <div className="grid gap-3">
    <p className="whitespace-pre-wrap">{suggestSystem}</p>
    <h3 className="text-sm font-medium">Added with a prompt</h3>
    <p className="whitespace-pre-wrap">{promptRule}</p>
  </div> },
  { title: 'AI instructions: classifying', content: <p className="whitespace-pre-wrap">{classifySystem}</p> },
]

function Rules() {
  return <Part title="Rules" note="How it works now. An older set may have been made with different rules.">
    <Accordion type="multiple">
      {rules().map(({ title, content }) => <AccordionItem key={title} value={title}>
        <AccordionTrigger>{title}</AccordionTrigger>
        <AccordionContent>{content}</AccordionContent>
      </AccordionItem>)}
    </Accordion>
  </Part>
}

export function SuggestionsDiagnostics({ diagnose }: { diagnose: () => Diagnosis | undefined }) {
  const diagnosis = diagnose()
  if (!diagnosis) return <div className="grid max-w-3xl grid-cols-1 gap-10">
    <p className="text-sm text-muted-foreground">Search for books to see how they were chosen.</p>
    <Rules />
  </div>
  const { made, target, candidates, answers = {} } = diagnosis
  const chosen = questions.flatMap(({ id }) => answers[id] ?? [])
  const shown = candidates.filter(item => item.place === 'here')
  const mixes: [string, Weights | undefined][] = [
    [made?.lifetime ? 'Lifetime reading' : 'Recent reading', made?.share && toHundred(made.share)],
    ['Reading target', made?.reading],
    ['Answers', made?.wanted && toHundred(made.wanted)],
    ['Final target', target],
    ['Shown now', shown.length ? averageWeights(shown.map(item => item.candidate.classification.weights)) : undefined],
  ]
  const list = (values: string[]) => values.join(', ') || 'None'
  const sent = made?.sent

  return <div className="grid max-w-3xl grid-cols-1 gap-10">
    <Part title="Target" note={[when.format(new Date(diagnosis.at)), ...chosen.length ? chosen : [setNames[diagnosis.set]]].join(' · ')}>
      <ListCard>
        {mixes.flatMap(([name, weights]) => weights ? [<div key={name} role="group" aria-label={name}
          className="grid gap-x-4 gap-y-1 px-4 py-3 @lg:grid-cols-[9rem_minmax(0,1fr)] @lg:items-baseline">
          <span className="text-sm font-medium">{name}</span><Mix weights={weights} />
        </div>] : [])}
      </ListCard>
      {made?.lifetime !== undefined && <p className="text-sm text-muted-foreground">
        The reading target leans away from {made.lifetime ? 'lifetime reading, as there are too few recent books' : 'the last three years’ reading'}.
        {made.wanted && ` The final target is ${100 - answersPercent}% reading target, ${answersPercent}% answers.`}
      </p>}
    </Part>

    <Part title="Sent to the AI" note={made && (made.kept ? `Latest request, for more candidates · ${when.format(new Date(made.at))}. ` : '')
      + 'With the final target.' + (sent?.prompt ? '' : ' Answers are turned into these, not sent as they are.')}>
      {sent ? <Facts facts={[
        ...made?.took ? [['Took', `${duration(made.took.ms)}: AI ${duration(made.took.aiMs)}, finding and saving the books ${duration(made.took.ms - made.took.aiMs)}`] as [string, string]] : [],
        ...sent.prompt ? [['Prompt', <span className="whitespace-pre-wrap">{sent.prompt}</span>] as [string, ReactNode]] : [],
        ['Benefits wanted', list(sent.benefits)],
        ['Favourite authors', list(sent.authors)],
        ['Favourite genres', list(sent.genres)],
        ['Type', sent.type ?? 'Either'],
        ['New to you', sent.novelty ? 'Preferred' : 'No preference'],
        ['Liked here', list(sent.interested)],
        // Sets saved before reasons hold just the titles.
        ['Turned down', list(sent.declined.map(item => typeof item === 'string' ? item
          : item.title + (item.dislikes ? ` (${whys[item.dislikes].toLowerCase()})` : '')))],
        ['Read', `${sent.read.length} titles${sent.read.length === summaryLimits.read ? ', the most it sends' : ''}`],
        ['To Read', list(sent.toRead.map(book => book.title))],
        ['Not to suggest', list(sent.avoid)],
      ]} /> : <p className="text-sm text-muted-foreground">Not saved for this set.</p>}
    </Part>

    <Rules />

    <Part title={'Candidates (' + candidates.length + ')'}
      note="Closest to the target first (5 and 10 points count the same, as do 15 and 20), then taste, then the AI’s order. Ranked with your feedback so far.">
      <ol className="grid grid-cols-1">
        {candidates.map(({ candidate: { workId, book, genres, classification, reason }, gap, score, reasons, place }, index) =>
          <li key={workId} className="grid grid-cols-1 gap-3 border-t py-5">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="min-w-0 font-medium wrap-anywhere">{index + 1}. {book.title}
                <span className="font-normal text-muted-foreground"> {book.authors.join(', ')}</span></h3>
              {place && <span className="shrink-0 text-sm font-medium">{place === 'here' ? 'Shown' : place === 'declined' ? 'Not for me' : 'In your other set'}</span>}
            </div>
            <Mix weights={classification.weights} />
            <Facts facts={[
              ['From target', gap + ' points'],
              ['Taste', [signed(score), ...reasons.map(({ label, points }) => `${label} (${signed(points)})`)].join(' · ')],
              ['Primary nutrient', primary(classification.weights)],
              ['Benefits', list(classification.benefits)],
              ['Genres', list(genres)],
              ['Rationale', classification.rationale],
              ['Why this book', reason],
              ...made?.kept?.includes(workId) ? [['Suggested', 'By an earlier request'] as [string, string]] : [],
            ]} />
          </li>)}
      </ol>
    </Part>
  </div>
}
