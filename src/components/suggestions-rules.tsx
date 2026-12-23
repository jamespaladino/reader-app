// The Rules tab of the Admin page: how recommendations are made. For whoever runs the experiment, not readers.
import type { ReactNode } from 'react'
import { archetypes } from '@/insights/classification'
import { answersPart, recentMinimum, recentWeights, recentYears, shiftMinimum, shiftYears, targetMinimum } from '@/suggestions/nutrition'
import { declineLimit, laterDays, likedRating, setSize, tastePoints } from '@/suggestions/pool'
import { classifySystem, promptRule, suggestSystem, summarySystem } from '@/suggestions/prompts'
import { questions, surprise } from '@/suggestions/questions'
import { lovedMinimum, summaryLimits } from '@/suggestions/reader'
import { candidateCount } from '@/suggestions/requests'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './ui/accordion'

// A name and its value: beside each other where there's room.
export function Facts({ facts }: { facts: [name: string, value: ReactNode][] }) {
  return <dl className="grid gap-x-4 gap-y-1 text-sm @lg:grid-cols-[9rem_minmax(0,1fr)]">
    {facts.map(([name, value]) => <div key={name} className="contents">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="mb-2 wrap-anywhere @lg:mb-0">{value}</dd>
    </div>)}
  </dl>
}

export const answersPercent = Math.round(answersPart * 100)

// The whole recipe. Its numbers and the AI's instructions come from the code that uses them, so they can't fall out of date.
// A function, so a published build can leave it out.
const rules = (): { title: string; content: ReactNode }[] => [
  { title: 'Target', content: <Facts facts={[
    ['Recent reading', `The average of classified books finished in the last ${recentYears} calendar years, counting this one, or of all classified Read books when that’s fewer than ${recentMinimum}. A book from this year counts ${recentWeights[0]} times, from last year ${recentWeights[1]} and from the year before ${recentWeights[2]}. Lifetime reading counts every book equally.`],
    ['Reading target', `For each archetype, 66.7 minus its share of recent reading, and at least ${targetMinimum}. Then scaled to total 100 and rounded to 5s. With no classified books, an equal split.`],
    ['Answers', 'Each question’s chosen answers are averaged, then the questions, so every question counts the same. Answers without weights are skipped.'],
    ['Prompt', 'The AI works out the need behind it: a mix, and 3 to 6 benefits. The mix takes the place of the answers. A prompt that only names a topic or a kind of book has none.'],
    ['Final target', `${100 - answersPercent}% reading target, ${answersPercent}% answers or prompt, rounded to 5s. With neither, the reading target.`],
    ['Shift', `Said in the summary, and not part of the target: when the last ${shiftYears} calendar years differ from the years before by ${shiftMinimum.points} points or more, with at least ${shiftMinimum.books} books in each.`],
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
    ['To Read', `Up to ${summaryLimits.toRead} titles. The AI may recommend them.`],
    ['Favourites', `The ${summaryLimits.favourites} most common authors and genres among books rated ${likedRating} or 5, or among all Read books when fewer than ${lovedMinimum} are.`],
    ['Feedback', `The latest ${summaryLimits.feedback} recommendations added to To Read or Reading, and the latest ${summaryLimits.feedback} turned down, except Not right now and Already know it.`],
    ['Not to recommend', `Up to ${summaryLimits.avoid} titles: books being read, recommendations showing now, and those already added or turned down. The prompt and the questions each count only their own that are showing, so both can find the same books.`],
  ]} /> },
  { title: 'Ranking', content: <Facts facts={[
    ['First', 'Closest to the target. 5 and 10 points away count the same, as do 15 and 20.'],
    ['Then', 'The highest score, then the AI’s order.'],
    ['Asked for', `+${tastePoints.wanted} per benefit the answers or the prompt asked for, up to ${tastePoints.wantedAtMost}.`],
    ['Liked', `Books rated ${likedRating} or 5, and recommendations added to To Read or Reading.`],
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
  { title: 'AI instructions: recommending', content: <div className="grid gap-3">
    <p className="whitespace-pre-wrap">{suggestSystem}</p>
    <h3 className="text-sm font-medium">Added with a prompt</h3>
    <p className="whitespace-pre-wrap">{promptRule}</p>
  </div> },
  { title: 'AI instructions: summary', content: <p className="whitespace-pre-wrap">{summarySystem}</p> },
  { title: 'AI instructions: classifying', content: <p className="whitespace-pre-wrap">{classifySystem}</p> },
]

export function SuggestionsRules() {
  return <div className="max-w-3xl">
    <p className="mb-3 text-sm text-muted-foreground">How it works now. An older run may have used different rules.</p>
    <Accordion type="multiple">
      {rules().map(({ title, content }) => <AccordionItem key={title} value={title}>
        <AccordionTrigger>{title}</AccordionTrigger>
        <AccordionContent>{content}</AccordionContent>
      </AccordionItem>)}
    </Accordion>
  </div>
}
