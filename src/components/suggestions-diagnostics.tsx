// The Diagnostics tab of the Suggestions page: how the latest set was chosen. For whoever runs the experiment, not readers.
import { useId, type ReactNode } from 'react'
import { archetypes } from '@/insights/classification'
import { averageWeights, toHundred } from '@/suggestions/nutrition'
import { questions } from '@/suggestions/questions'
import { setNames, whys, type Diagnosis, type Weights } from '@/suggestions/types'
import { ListCard } from './common'
import { Mix } from './suggested-book'
import { duration } from './suggestions-usage'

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

export function SuggestionsDiagnostics({ diagnose }: { diagnose: () => Diagnosis | undefined }) {
  const diagnosis = diagnose()
  if (!diagnosis) return <p className="text-sm text-muted-foreground">Search for books to see how they were chosen.</p>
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
        {made.wanted && ' The final target is 40% reading target, 60% answers.'}
      </p>}
    </Part>

    <Part title="Sent to the AI" note={made && (made.kept ? `Latest request, for more candidates · ${when.format(new Date(made.at))}. ` : '')
      + 'With the final target. Answers are turned into these, not sent as they are.'}>
      {sent ? <Facts facts={[
        ...made?.took ? [['Took', `${duration(made.took.ms)}: AI ${duration(made.took.aiMs)}, finding and saving the books ${duration(made.took.ms - made.took.aiMs)}`] as [string, string]] : [],
        ['Benefits wanted', list(sent.benefits)],
        ['Favourite authors', list(sent.authors)],
        ['Favourite genres', list(sent.genres)],
        ['Type', sent.type ?? 'Either'],
        ['New to you', sent.novelty ? 'Preferred' : 'No preference'],
        ['Liked here', list(sent.interested)],
        // Sets saved before reasons hold just the titles.
        ['Turned down', list(sent.declined.map(item => typeof item === 'string' ? item
          : item.title + (item.dislikes ? ` (${whys[item.dislikes].toLowerCase()})` : '')))],
        ['Titles', `${sent.read.length} Read, ${sent.toRead.length} To Read, ${sent.avoid.length} to avoid`],
      ]} /> : <p className="text-sm text-muted-foreground">Not saved for this set.</p>}
    </Part>

    <Part title={'Candidates (' + candidates.length + ')'}
      note="Closest to the target first (5 and 10 points count the same, as do 15 and 20), then taste, then the AI’s order. Ranked with your feedback so far.">
      <ol className="grid grid-cols-1">
        {candidates.map(({ candidate: { workId, book, genres, classification, reason }, gap, score, reasons, place }, index) =>
          <li key={workId} className="grid grid-cols-1 gap-3 border-t py-5">
            <div className="flex items-baseline justify-between gap-4">
              <h3 className="min-w-0 font-medium wrap-anywhere">{index + 1}. {book.title}
                <span className="font-normal text-muted-foreground"> {book.authors.join(', ')}</span></h3>
              {place && <span className="shrink-0 text-sm font-medium">{place === 'here' ? 'Shown' : 'In your other set'}</span>}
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
