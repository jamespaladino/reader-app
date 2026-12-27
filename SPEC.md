# Holster Recommendations: spec

Approved on 2026-12-22. Changed on 2026-12-23 after James's structure review: one set at a
time, and two buttons on each book. Reading nutrition then moved to an Insights tab, and the
questions became tappable options with Fiction or Nonfiction and one Search for books button.
Tabs for Usage and Diagnostics were added on 2026-12-22, for James while he runs the experiment.
On 2026-12-23 James asked for a second way to ask, his own prompt, to compare with the questions,
and for one-word options with more than one answer per question. The page was then renamed from
Suggestions to Recommendations, and its Insights, Diagnostics and Usage tabs moved to an Admin page,
where Diagnostics and Usage became one list of runs, and the rules a tab of their own.
Later that day James made the page a flow of three steps, and the second way to ask became Ask.
Then he asked for the AI to work on the published site too: see **AI on the published site**.

## Goal

An experimental page that shows what your reading has nourished (Artist, Warrior,
Philosopher) and suggests five books from it. Optional questions, or the reader's own prompt, shape the five.
The experiment compares the two.

## Who it's for

James, as an experiment. It opens at `/recommendations`, with its Admin page at
`/admin`. Neither is in the sidebar or linked from the app.

## What already exists

Reused from Holster: the three archetypes and weight bars, yearly and lifetime weight
calculations, the batch classification prompt, Open Library matching, adding a book with
a completion date, and the companion server with its key, monthly budget and cost log.

Weights saved earlier in this browser aren't reused. They measured a book's themes, not
what it develops in a reader, and have no benefits.

## Out of scope

- Vector embeddings or databases, collaborative filtering, complex machine learning
- Discovery sliders, periodic suggestions, more archetypes, chat, paid features
- Any change to Insights, Home, Library or the sidebar
- Spending limits, access lists and a cost log for the published site's AI, while James is testing
- Syncing suggestions and feedback between devices
- Editing a classification in the app

## Screens and states

| Screen | Purpose | States |
| --- | --- | --- |
| Recommendations | Find what to read next | empty, unclassified, classifying, choose, nutrition, suggesting, suggestions, answered, prompt, prompted, replacing, error, unavailable |
| Admin | See what the recommendations are based on and what they cost | insights, runs, rules |

**Recommendations** is a flow of three steps. The second opens in a pane over the first, and the third has **Back** above its title:

1. **Choose:** the title, two sentences saying that books nourish how we feel, act and think, and that you can ask or be
   guided, and two large buttons, **Guide me** and **Ask**.
2. **Guide me** or **Ask:** the questions, in a pane like Add note, or a message box, in a pane like Ask
   on a book's page. Panes open from the right, or fill the screen on phones. Closing one keeps what was entered.
3. **Recommendations:** why these books, then the list.

Each visit is a new question. It starts at the first step with nothing filled in, and a search always finds new books,
even for the same answers. Answers and the prompt aren't stored; the books found, what became of them and Not for me
are, so later recommendations learn from them. Within a visit, **Back** goes to the first step, and opening a pane again shows what was entered.
The page has no tabs. Errors show at the top.

**Admin** has three tabs. **Insights**, which opens first, holds **Reading nutrition**, which may move to
Holster's own Insights later. **Runs** and **Rules** are for James and only appear on the dev server,
never in a published build.

- **empty:** no books marked Read. Says to mark some, with a link to the Library.
- **unclassified:** some Read books have no classification. **Classify 12 books** starts
  it. Nothing is sent until then. This stays only until books are classified on import,
  which is separate work. Once some are classified, it stays
  under the two ways of asking on the first step and counts only the rest. Until then, Insights on the Admin page says no
  books are classified yet.
- **classifying:** progress, as books done out of the total.
- **choose:** the first step. Books are classified, and nothing is sent by choosing.
- **nutrition:** the second step, after **Guide me**. The **Questions**, one
  above the other, all optional. Each of the four has a heading and tappable short options that
  wrap onto new lines. Pick any number; tapping one again clears it. Last is **Type**, with
  Fiction and Nonfiction. Choosing both is the same as neither. **Search for books**
  always works, and closes the pane. It's in the pane's footer beside Cancel, or its top bar on a phone.
- **prompt:** the second step, after **Ask**. A message box at the bottom of the pane, up to 500 characters. Its
  arrow is **Search for books**, which works once something is typed, as does Enter on a computer.
- **prompted:** five books for the prompt, The same list as for the
  questions, and **Back** then **Ask** shows the prompt as typed. Each way keeps
  its own set, so going back and searching the other way compares the two without a new request.
- **insights:** the Insights tab. A Lifetime row, then a row per year, newest first. Each has
  its book count and three percentages. Selecting a row lists its books, and selecting a book
  shows its weights, benefits and rationale. One line says how many books were left out for
  having no Open Library match.
- **runs:** the Runs tab. Spending across all of Holster comes first, moved here from Settings: this month against the
  budget, today, all time, the average per conversation, by model and by feature, and the monthly budget, which can be
  changed on the computer running Holster. Then a row per run, newest first,
  up to 50: what it did, what was asked, when, its tokens, how long the AI took and its cost. A run is one press of a
  button, however many requests it takes. A run that stopped early shows the most it could have cost.
  Opening a run shows what it came back with, as it was then. For a search: the summary, the target's
  steps (recent or lifetime reading, reading target, answers or prompt, final target, the needs heard in a prompt, and what the shown books add up to),
  what the AI was sent, how long each part took, and every book found, in the AI's order. Shown and turned-down books are
  marked. Each has its weights, primary nutrient, benefits, genres, rationale and reason, how far it is
  from the target, and its score with what earned it. For Classify: each book's classification. Several can be open
  at once, to compare them. The browser that made a run keeps its output, for the latest 30; other runs say there's
  none. If the costs fail to load, it says so with **Try again**, and keeps what's showing.
- **rules:** the Rules tab. The whole recipe, closed until opened: the target, each answer's weights,
  what the AI is sent, ranking, finding books and the AI's instructions, all read from the code that uses them.
- **suggesting:** says it's finding books. Above that, a sentence or two on why these books
  starts almost at once and appears word by word as the AI writes it, and stays above the books when they arrive. The rest of the page stays usable.
- **suggestions:** after searching with nothing chosen. Five books in place of the
  first step, under the summary of why they were chosen. **Back** then **Guide me** shows the answers as they were. The target and what the
  five add up to aren't shown: they're how the suggestions work, not something to read.
- **answered:** after searching with something chosen. The same, shaped by the answers.
  In the same visit, going back and searching the other way shows that set again without a new request, so the
  two can be compared.
- **Show more** is at the end of the list, always. It adds five more below, from
  candidates already found when there are enough, else with a new request. If too few are
  found, it says so and keeps the ones it has.
- **replacing:** a search found too few, and its empty place says it's finding another. The others stay put.
- **error:** what went wrong, and **Try again**. Everything already loaded stays.
- **unavailable:** no AI server, the published site's AI is turned off, or this device needs the access code. Says what to do.
  Saved percentages and suggestions still show, even a set from earlier answers.

### A suggested book

Cover, title, author, 3 to 6 benefits, then one or two sentences on why it suits you, naming a
book you've read where that helps. Its weights aren't shown. Two buttons:

| Button | What happens |
| --- | --- |
| Add to library | A menu of To Read, Reading and Read. To Read and Reading add it there and count as interest. Read first asks for a date or year and a rating, both optional, starting at today for a book being read and this year for any other. The book stays in the list, and the button then shows its status and can change it |
| Not for me | The book stays where it is with its details faded, and isn't suggested again. Nothing replaces it: new books come only from Show more. Its buttons become **Why?**, a menu of reasons, and **Undo**. The button goes once the book has been added |

The reasons are optional, and can be changed:

| Reason | What it changes |
| --- | --- |
| None given | Books sharing its author, genres or benefits rank lower |
| Not this author | Only its author ranks lower |
| Not this subject | Only its genres rank lower |
| Not right now | Nothing ranks lower, and it can be suggested again after 30 days |
| Already know it | Nothing ranks lower |

The AI is told which books were turned down and whether it was the author or the subject. Books
that are not right now or already known are only sent as ones to leave out.

Adding a book, changing its status or turning it down moves nothing on the page. The new status shows at once while the book is added to the
library behind the scenes. If that fails, the status goes back and a message says so. Doing
nothing is never treated as feedback.

Each action is saved with its set and any rating, so results can be looked up later. A book both
ways suggested counts for the one it was first added from. The page
doesn't show them.

## Data

**Classification**, shared by all accounts, in a new Supabase table `book_classifications`
(migration 008), keyed by Open Library work ID: three weights in steps of 5 that total 100,
3 to 6 benefits, a rationale, the model and the date. The database checks the weights and
benefits. Signed-in users can read and add rows, not change or delete them; a deliberate
revision is made in Supabase. The primary archetype is worked out from the weights, and
ties give two or three. The demo keeps its classifications in the browser.

A Read book with no work ID is looked up on Open Library when you press Classify. The match
is remembered for this page only and doesn't change the book.

**Suggestions**, in this browser per account: your answers, a pool for each kind of set, what's showing, and
each action with its set, date and any rating. What the latest 30 runs sent and came back with
is kept beside it, for Runs.

### How the numbers work

Everything here is plain code, with no AI.

- **Percentages:** every book counts equally. Books with no completion year count only
  towards Lifetime. Shown as whole numbers that total 100.
- **Recent reading:** the last three calendar years, or Lifetime if they hold fewer than
  five classified books. A book from this year counts three times, last year's twice and the year
  before's once, so the target follows where reading is heading. Lifetime counts every book equally.
- **Shift:** what the reader has lately read more and less of, when the last two calendar years differ from
  the years before by at least 10 points, with at least three books in each. It's only for explaining
  the list, and isn't part of the target.
- **Reading target:** for each archetype, twice an equal third minus its recent share, at
  least 10%, scaled to total 100 and rounded to 5s. Recent reading of 50 / 10 / 40 gives
  a target of about 15 / 55 / 30. An equal split is a starting point, not a verdict.
- **Answers target:** the average of the weights below, skipping answers marked –.
- **Answers:** any number per question. Each question's chosen answers are averaged first, so
  every question counts the same.
- **Target with answers:** 40% reading target and 60% answers target. If every answer given
  is –, it's the reading target.
- **Target with a prompt:** the AI works out the need behind the prompt: a mix, and 3 to 6 specific benefits.
  40% reading target and 60% that mix, as with answers. A prompt that only names a topic or a kind of
  book has no need, so the reading target stands. Principle: when the reader says what they need, listen;
  when they don't, offer what their reading has been light on.
- **Order:** the AI's, best first. Holster only leaves out books it can't recommend. Runs also shows each book's
  distance from the target and a score, to compare with that order: 2 points for each benefit the answers or the
  prompt asked for, up to 6, then shared benefits, authors and genres with books you rated 4 or 5 or added to
  To Read or Reading, less those shared with books you turned down. Neither moves a book.

| Question | Answer | Artist / Warrior / Philosopher | Benefits |
| --- | --- | --- | --- |
| 1. What would you most like to develop right now? | Creativity | 80 / 5 / 15 | creativity, self-expression, imagination |
| | Connection | 70 / 10 / 20 | empathy, intimacy, connection |
| | Emotional openness | 80 / 5 / 15 | emotional openness, emotional depth, vulnerability |
| | Empathy | 75 / 5 / 20 | empathy, compassion, sensitivity |
| | Playfulness | 80 / 10 / 10 | playfulness, play, humor |
| | Courage | 10 / 80 / 10 | courage, confidence, assertiveness |
| | Confidence | 10 / 80 / 10 | confidence, self-belief, agency |
| | Discipline | 5 / 85 / 10 | discipline, execution, resilience |
| | Resilience | 10 / 75 / 15 | resilience, endurance, perseverance |
| | Assertiveness | 5 / 85 / 10 | assertiveness, agency, leadership |
| | Clarity | 5 / 10 / 85 | clarity, judgment, perspective |
| | Wisdom | 10 / 10 / 80 | wisdom, judgment, ethics |
| | Self-awareness | 25 / 5 / 70 | self-awareness, self-knowledge, reflection |
| | Perspective | 10 / 10 / 80 | perspective, reasoning, open-mindedness |
| | Purpose | 10 / 20 / 70 | purpose, meaning, values |
| 2. What feels most lacking in your everyday life? | Beauty | 80 / 10 / 10 | beauty, play, inspiration |
| | Adventure | 10 / 80 / 10 | agency, courage, adventure |
| | Meaning | 10 / 15 / 75 | meaning, perspective, wisdom |
| | Intimacy | 80 / 5 / 15 | emotional depth, intimacy, sensitivity |
| 3. Where do you already invest most of your energy? | Creating | 15 / 45 / 40 | discipline, judgment |
| | Working | 45 / 10 / 45 | imagination, meaning |
| | Thinking | 45 / 45 / 10 | self-expression, courage |
| 4. What kind of experience do you want from your next book? | Emotion | 80 / 5 / 15 | emotional depth, empathy |
| | Action | 5 / 85 / 10 | agency, discipline |
| | Perspective | 10 / 10 / 80 | perspective, reasoning |
| | Reflection | 40 / 10 / 50 | self-knowledge, self-awareness |
| | Surprise | – | Favours authors and genres new to you |

Question 3 leans away from where your energy already goes. **Type** doesn't change the target:
it limits all five books to Fiction or Nonfiction. With neither chosen, both can appear.

### AI requests

Three jobs on the companion server, both within the monthly budget and listed by name under
Runs on the Admin page. Classify and Suggest return JSON, which the server checks before using.

- **Classify:** up to 20 books at a time.
- **Suggest with a prompt:** the same request, with the prompt in place of answers. The same
  answer says what the prompt needs, before the books, so there's no extra request. Every book must fit the
  prompt, and meets the need from different directions, not only as books about it. Show more keeps the need first heard. Only what kind of books it asks for is followed. The prompt and the questions can find
  the same books, so neither is held back by the other having searched first.
- **Suggest:** 15 candidates per set, already classified. Sends the target, wanted benefits,
  the type if one is chosen,
  top authors and genres, up to 60 titles with ratings (highest rated and most recent
  first), up to 30 To Read titles, and recent feedback.
  The AI finds books that develop what the reader wants in a form they're likely to enjoy and finish. It labels each
  close, adjacent or stretch, by how far it is from what they read now: 6, 6 and 3, or 3, 6 and 6 with Surprise. Runs
  shows the label. The five shown can be any mix.

- **Summary:** sent at the same moment as Suggest, with the same information, so there's something to
  read while the books are being found. The AI writes it without thinking first, which is what makes it
  start at once. If it fails, the books come without it. Usage counts it as part of the search.

The summary says
what in the reader's reading, answers or prompt led to the list, and what it's meant to help them develop, in plain words.
It says nothing about the books themselves, because it's written before they're chosen. Show more keeps the first summary.

The server drops any book that isn't the chosen type. Every candidate is matched on Open
Library first. Unmatched books, books in your library as
Read or Reading, and books you turned down are dropped. A To Read book can be suggested; its
button says To Read. A work that already
has a classification keeps it.

Another 15 are requested only when you press Search for books or Show more, or Try again after a search that found too few: when the pool has run out,
when the answers are different, or after three Not for me in a row in that set (not counting any
answered Not right now or Already know it), which also drops the candidates not yet shown.

### AI on the published site

The site stays on GitHub Pages. A Supabase function, `holster-ai`, holds the Anthropic key and does the companion
server's four jobs, with the same prompts and checks: finding books, the summary, Classify, and Ask on a book's page.
The dev server keeps its own key, budget and cost log, so a prompt can be tried with a restart.

- Anyone signed in to Holster can use it. Without a valid sign-in, nothing is sent to the AI.
- For now, the only spending limit is the credit on its Anthropic key. When that runs out, the page says so and the rest of
  Holster still works. Costs are in the Anthropic Console; Runs stays on the dev server.
- It stores nothing: no prompts, answers or costs.
- Removing the key from Supabase turns it off.

### Recommendations over MCP

Holster's MCP server gives the reader's own AI, such as Claude, the same method. Added on 2026-12-23.

- **get_recommendation_brief** returns the rules, the target and the reader summary the page would send. It takes a
  prompt, any of the page's answers, Fiction or Nonfiction, and titles already suggested, all optional.
  After a new direction, up to two books already suggested can come back if they're among the best matches,
  marked as seen before. Asking for more never repeats one.
- **rank_recommendations** takes about 15 candidates from the AI, already classified, and the need it heard in the prompt. It applies the page's checks,
  matching and exclusions, keeps the AI's order, and returns the first five, then the rest for when more are asked for.
  It also says how to answer, with the facts to do it: why this list, the five books, then ways to refine it.
- Holster makes no AI request and saves nothing. New classifications aren't added to the shared table, because any AI
  can call this.
- Not for me, and other feedback from the page, isn't used: it's in the browser. Read books with no Open Library
  link aren't counted in the target.

## Stack

Nothing new in the app itself. Playwright is added for tests.

- Framework / build: vite, because Holster already uses it
- Backend and data: Supabase, and the companion server during development
- Model: Claude Haiku 5.5, set in `server/pricing.json`
- Hosting: GitHub Pages for the site, a Supabase function for its AI, and James's computer for the companion server
- Tests: Vitest for calculations, server and pools; Playwright for the page

## Acceptance tests

In `tests/acceptance/suggestions.spec.ts`. They use sample data, the demo library and mock
AI answers. The sample library has 9 Read books: 3 in 2026, 2 in 2025, 1 in 2024, 1 in
2022, 1 with no year, and 1 with no Open Library match.

Opening it
- The page opens at `/recommendations` and isn't in the sidebar. It has no tabs.
- The Admin page opens at `/admin` on Insights, with Runs and Rules beside it, and isn't in the sidebar.
- It says what books do for you, and the two ways to find the next one.
- The Runs tab shows this month's spending against the budget, and what each run cost.
- Opening a search shows its summary, how the target was made, what the AI was sent, and every book
  found with its classification and score. Opening a Classify shows each book's classification.
- With no Read books, it says to mark some and links to the Library.

Reading nutrition
- Unclassified books show a button saying how many it will classify, and no percentages.
- Classifying shows progress.
- Lifetime comes first, then years newest first, each with percentages totalling 100.
- Lifetime counts the book with no year; the years don't.
- It says one book was left out for having no match.
- Selecting a year lists that year's books, and selecting a book shows its weights,
  benefits and rationale.
- In the demo library, Classify works from start to finish.

Suggestions
- While finding books, it says so and the percentages stay.
- A set has five books, each with 3 to 6 benefits and a reason.
- Why these books were chosen is said above them, and appears while they're still being found.
- A set shows no percentages: not its target, what the five add up to, or each book's weights.
- No suggestions show until you search. With nothing chosen, Search for books shows five from
  your reading in place of the questions.
- One answer is enough to get a set with your answers.
- Every question is optional, takes any number of short answers, one or two words each, and each clears when tapped again. There's no Skip
  or Clear answers.
- On a phone, Search for books is on screen without scrolling.
- Fiction or Nonfiction alone is enough to search with, and is kept after going Back.
- After Back, Guide me shows the answers as they were.
- Ask shows a message box, and Search for books works once something is typed.
- A prompt's five books take the place of the first step, and after Back, Ask shows it as typed.
- The page starts with Guide me and Ask, each opening a pane that can be closed with what was entered kept. Searching
  shows the books, and Back returns to the start.
- Going back and searching the other way shows each one's own books again.
- Coming back to the page starts at the first step with nothing filled in.

Actions
- To Read and Reading keep the book in the list and show its new status, which can be changed.
- Not for me fades the book where it is, and nothing replaces it or moves.
- It asks why. Giving a reason is optional, and it can be changed.
- Read asks for a date and rating, and saves with both left as they are.
- Show more at the end of the list adds five more, as often as you like.
- Undo after Not for me brings the book back.
- While a missing book is being found, the other four stay.

When something's wrong
- An error says what happened, offers Try again and keeps the percentages.
- With no AI server, it says so, offers no AI buttons and keeps the percentages.

Vitest covers what the page can't show: target sums, weights that don't total 100, dropping
unmatched and already read books, when a new pool is requested, and the budget.

## Build stages

1. **Structure pass:** the page in greyscale with sample data, then data, server and wiring.
   Show me: every state, and the demo working from start to finish with mock answers.
2. **Style pass:** type, colour and detail to match Holster. Show me: the same states, light,
   dark and phone.
3. **Ship:** a pull request. Before real use, James runs migration 008 and adds
   `ANTHROPIC_API_KEY`. Show me: real classifications of a few books and what they cost.

## Open questions

None.
