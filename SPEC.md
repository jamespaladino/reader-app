# Holster Suggestions: spec

Status: draft. Nothing is built until this spec and its acceptance tests are approved.
The brief (the first four sections) was approved on 2026-12-22.

## Goal

An experimental page that shows what your reading has nourished (Artist, Warrior,
Philosopher) and suggests five books from it. Answering up to four questions adds a
second five to compare.

## Who it's for

James, as an experiment. It opens at `/suggestions` and isn't in the sidebar.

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
- AI on the GitHub Pages site, which has no server
- Syncing suggestions and feedback between devices
- Editing a classification in the app

## Screens and states

| Screen | Purpose | States |
| --- | --- | --- |
| Suggestions | See what your reading nourishes and find what to read next | empty, unclassified, classifying, nutrition, suggesting, suggestions, compared, replacing, error, unavailable |

The page has three sections, in this order: **Reading nutrition**, **Questions** and the
suggestions.

- **empty:** no books marked Read. Says to mark some, with a link to the Library.
- **unclassified:** some Read books have no classification. **Classify 12 books** starts
  it. Nothing is sent until then. Once some are classified, the button sits beside the
  percentages and counts only the rest.
- **classifying:** progress, as books done out of the total.
- **nutrition:** a Lifetime row, then a row per year, newest first. Each has its book count
  and three percentages. Selecting a row lists its books, and selecting a book shows its
  weights, benefits and rationale. One line says how many books were left out for having
  no Open Library match. **Suggest five books** starts the first set.
- **suggesting:** says it's finding books. The rest of the page stays usable.
- **suggestions:** one set, **From your reading**, with its target, what the five add up
  to, and five books. **Suggest with my answers** is available once a question is answered.
- **compared:** a second set, **With your answers**. The two sit side by side, or in tabs
  on small screens, with a sentence on how they differ. No book is in both.
- **replacing:** one book's place says it's finding another. The other four stay put.
- **error:** what went wrong, and **Try again**. Everything already loaded stays.
- **unavailable:** no AI server, or this device needs the access code. Says what to do.
  Saved percentages and suggestions still show.

### A suggested book

Cover, title, author, three weights, 3 to 6 benefits, and one or two sentences on why it
suits you, naming a book you've read where that helps. Four actions:

| Action | What happens |
| --- | --- |
| Already read | Asks for a rating and a year or date, both optional, then adds it to the library as Read |
| Add to To Read | Adds it to the library as To Read, and counts as interest |
| Not interested | Never suggested again, and similar books rank lower. The message offers Undo |
| Suggest another | Not suggested again from this pool. Says nothing about your taste |

Every action brings one replacement and leaves the other four where they are. Doing
nothing is never treated as feedback.

Once you've acted on a book, a line under each set counts the results. Books already read
and rated 4 or 5 show the taste is right. Books added to To Read are discoveries.

## Data

**Classification**, shared by all accounts, in a new Supabase table `book_classifications`
(migration 008), keyed by Open Library work ID: three weights in steps of 5 that total 100,
3 to 6 benefits, a rationale, the model and the date. The database checks the weights and
benefits. Signed-in users can read and add rows, not change or delete them; a deliberate
revision is made in Supabase. The primary archetype is worked out from the weights, and
ties give two or three. The demo keeps its classifications in the browser.

A Read book with no work ID is looked up on Open Library when you press Classify. The match
is remembered for this page only and doesn't change the book.

**Suggestions**, in this browser per account: your answers, both pools, what's showing, and
each action with its set, date and any rating.

### How the numbers work

Everything here is plain code, with no AI.

- **Percentages:** every book counts equally. Books with no completion year count only
  towards Lifetime. Shown as whole numbers that total 100.
- **Recent reading:** the last three calendar years, or Lifetime if they hold fewer than
  five classified books.
- **Reading target:** for each archetype, twice an equal third minus its recent share, at
  least 10%, scaled to total 100 and rounded to 5s. Recent reading of 50 / 10 / 40 gives
  a target of about 15 / 55 / 30. An equal split is a starting point, not a verdict.
- **Answers target:** the average of the weights below, skipping answers marked –.
- **Second set's target:** 40% reading target and 60% answers target. If every answer given
  is –, it's the reading target.
- **Ranking a pool:** closeness to the target first, then shared benefits, authors and
  genres with books you rated 4 or 5 or added to To Read, less those shared with books you
  turned down.

| Question | Answer | Artist / Warrior / Philosopher | Benefits |
| --- | --- | --- | --- |
| 1. What would you most like to develop right now? | Creativity and self-expression | 80 / 5 / 15 | creativity, self-expression, imagination |
| | Courage and confidence | 10 / 80 / 10 | courage, confidence, assertiveness |
| | Clarity and understanding | 5 / 10 / 85 | clarity, judgment, perspective |
| | Deeper relationships and connection | 70 / 10 / 20 | empathy, intimacy, connection |
| | Discipline and execution | 5 / 85 / 10 | discipline, execution, resilience |
| 2. What feels most lacking in your everyday life? | Beauty, play and inspiration | 80 / 10 / 10 | beauty, play, inspiration |
| | Challenge, momentum and adventure | 10 / 80 / 10 | agency, courage, adventure |
| | Direction, perspective and meaning | 10 / 15 / 75 | meaning, perspective, wisdom |
| | Emotional openness and intimacy | 80 / 5 / 15 | emotional depth, intimacy, sensitivity |
| | Nothing in particular | – | |
| 3. Where do you already invest most of your energy? | Creating, expressing and connecting | 15 / 45 / 40 | discipline, judgment |
| | Working, training and achieving | 45 / 10 / 45 | imagination, meaning |
| | Thinking, studying and reflecting | 45 / 45 / 10 | self-expression, courage |
| | A fairly balanced mix | – | |
| 4. What kind of experience do you want from your next book? | To be moved | 80 / 5 / 15 | emotional depth, empathy |
| | To be challenged into action | 5 / 85 / 10 | agency, discipline |
| | To have my worldview challenged | 10 / 10 / 80 | perspective, reasoning |
| | To discover something about myself | 40 / 10 / 50 | self-knowledge, self-awareness |
| | Surprise me | – | Favours authors and genres new to you |

Question 3 leans away from where your energy already goes.

### AI requests

Two jobs on the companion server, both within the monthly budget and listed by name under
Usage in Settings. Both return JSON, which the server checks before using.

- **Classify:** up to 20 books at a time.
- **Suggest:** 15 candidates per set, already classified. Sends the target, wanted benefits,
  top authors and genres, up to 60 titles with ratings (highest rated and most recent
  first), up to 30 To Read titles, and recent feedback.

Every candidate is matched on Open Library first. Unmatched books, books in your library as
Read or Reading, and books you turned down are dropped. A To Read book can be suggested; it
shows that it's already on your list and has no Add to To Read action. A work that already
has a classification keeps it.

Another 15 are requested only when a pool runs out, after three Not interested in a row in
that set, or when you change your answers and ask again.

## Stack

Nothing new in the app itself. Playwright is added for tests.

- Framework / build: vite, because Holster already uses it
- Backend and data: the existing companion server and Supabase
- Model: Claude Haiku 5.5, set in `server/pricing.json`
- Hosting: James's computer, where the companion server runs
- Tests: Vitest for calculations, server and pools; Playwright for the page

## Acceptance tests

In `tests/acceptance/suggestions.spec.ts`. They use sample data, the demo library and mock
AI answers. The sample library has 9 Read books: 3 in 2026, 2 in 2025, 1 in 2024, 1 in
2022, 1 with no year, and 1 with no Open Library match.

Opening it
- The page opens at `/suggestions` and isn't in the sidebar.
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
- A set has five books, each with weights totalling 100, 3 to 6 benefits and a reason.
- A set shows its target and what the five add up to.
- There's no second set until a question is answered. One answer is enough.
- All four questions can be left blank or cleared.
- Two sets show side by side with how they differ, and share no book.
- On a phone, the two sets are in tabs.

Actions
- Add to To Read, Not interested and Suggest another each replace that book only.
- Already read asks for a rating and completion year, and saves with both left blank.
- Undo after Not interested brings the book back.
- While a replacement is being found, the other four stay.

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
