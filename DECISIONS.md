# Decisions

One line per decision, newest first: the date, what was decided and why. Include
reverts and anything that was rejected, since git records what changed but not why.

- 2026-12-31: Two other ways to recommend over MCP were built beside the current one and are off by default: `steps`, which goes part of
  the way from what the reader reads now, and `guided`, which also asks up to three questions first. On 12 made-up readers, scored
  blind by two AI judges, books the reader would both start and be served by came to 2.7 of 5 for `guided`, 2.0 for the current way,
  1.8 for `steps` and 2.2 for an AI with only the reading list. The questions do most of the work: the same AI with the list and the
  answers, and none of Holster's rules, scored about the same as `guided`. Afterwards, and not scored again, translated books
  that Open Library lists under the author's own alphabet were found, and Somewhere new stopped following the light capacity.
- 2026-12-27: A book is marked the same way everywhere, at James's request: To Read and Reading apply and close; Read then shows
  the date and rating together. A book being read starts at today, any other at this year. Rating left the book's menu
  and bulk Actions, so there's one place to rate. James approved changing the locked Recommendations test to match.
  Done sits at the bottom, with Back and the title at the top, and the rating is written above the stars, as in
  Goodreads, so a finger does not cover it. On the book page a rated book shows a star and its rating
  in the Status button, in place of the tick. Ratings go in quarter stars, by dragging, and need migration 010. AI
  requests get them rounded to whole stars.
  Date and Year open the device's own pickers, which James prefers to a calendar in the drawer. On phones the drawer can
  be dragged down to close.
- 2026-12-26: On Search, the library and the results use the rows of Library's list, at James's request, but in
  regular text sizes. This replaces the cover grid. Compact result rows and Library's grid cards were rejected.
- 2026-12-26: On phones, Guide me's Search for books and Add book's Add to library are in a bar fixed to the bottom, as in Import, at James's request.
- 2026-12-26: The new Search page (`SPEC-search.md`) opens on Recent, then Guide me and Ask, then the library's covers.
  Tried in mockups and rejected: recommendations waiting on opening, topics, and a row of more books by an author you've
  read. Guide me and Ask are rows with a chevron, chosen over large buttons, tiles and a question box, because they start a flow.
  The desktop search pop-up is gone, so there's one Search everywhere, and Read books are classified inside the first search.
- 2026-12-26: Import's Match step shows an alert only for something the page doesn't already show, at James's request:
  matching is paused, Open Library is down, or books will be skipped. The headings give the counts, and Continue
  counts books as they're matched. Matched books lost their green tick, since matched is the normal state.
  A Find match button on unmatched books was tried and rejected: James prefers the pencil on every book, and a red
  icon only on books with problems. Showing the best guess on the row, with a Use button and what the list said, was
  also tried and rejected: he prefers just the title and author, with the pencil to pick the book.
  A book given a match by hand stays in its section, so it doesn't jump down the list.
- 2026-12-26: Import shows its progress as a plain bar instead of five numbered steps, and on phones its main actions moved
  from the top bar to a bar fixed at the bottom, at James's request, because they're easier to reach there.
  Back is a chevron at the top left there, as on other phone pages, and the bar lines up with the page's content.
  The opening choices show it too, and sit in the middle of the screen.
- 2026-12-26: Large choices share one component and one size, 56px, and stack at full width on phones, at James's request.
  He chose the smallest of three sizes. Import, Recommendations and Settings → MCP had each styled their own.
  Fiction and Nonfiction became pills like the other answers in Guide me, to keep it simpler.
- 2026-12-26: Import opens on three choices, Goodreads, StoryGraph and Paste a list, at James's request, because it's one of
  the first things a new reader sees. The export steps, paste box and files show once one is chosen. The
  intro line and obvious headings went too, and errors show below what caused them, so nothing moves.
- 2026-12-26: Every version of Home has the same layout: a greeting, then books or buttons. Books are held in a
  fan that opens into rows, at James's request, two to a row on phones. They are in the Library's
  order, newest first; before, they came in no useful order. Background refreshes that fail no longer show an error,
  because nobody asked for them and they run again within a minute.
- 2026-12-25: The published site updates only after every check passes, including the acceptance tests. Before, the
  deploy ran only the unit tests, and didn't wait for the rest. The Supabase functions are still deployed by hand.
- 2026-12-23: AI on the published site runs in a Supabase function rather than on Cloudflare, because sign-in and the
  library are already there. James left out an access list, spending limits and a cost log while testing: he
  accepts that anyone who makes an account can use up the $5 of credit. The build starts before the structure pass is approved, at
  his request. The access code for using the dev server from a phone stays for now.
- 2026-12-23: Kept James's new instructions, the reach labels, the AI's order and the matching summary: `guide-prompt`
  is merged into `suggestions`. Reverting that one merge brings back the old instructions and ranking.
- 2026-12-23: The summary says what the list is for, not how it's balanced, at James's request. Books now come in
  the AI's order, so nothing makes the list add up to the target.
- 2026-12-23: Books are shown in the AI's order, at James's request, on the page and over MCP. Holster used to
  re-sort them by distance from the target, then a score, which could push down the AI's best picks. Both are still
  shown in Runs, to compare. Feedback now changes the next search, not the order of books already found.
- 2026-12-22: Not for me fades the book in place instead of replacing it, and new books come only from
  Search for books, at James's request. The reasons moved into a Why? menu so that nothing moves.
- 2026-12-22: Setting a status never moves the page. The Why row stays until it's answered, and a
  book added as Read brings its classification with it, so Classify doesn't flash up.
- 2026-12-22: Not interested became Not for me, with four optional reasons, so a book turned down for
  its author no longer counts against its subject. They sit in the list, not in a message that times out.
- 2026-12-22: Added books stay in the list with their status, replacing the swap James first asked
  for, and Search for books at the end adds five more. Usage and Diagnostics show how long a search took.
- 2026-12-22: A Diagnostics tab shows why each book was suggested, so James can tune the archetypes
  and decide what readers see. It and Usage only appear on the dev server.
- 2026-12-23: A short summary above the books says why they were chosen, streamed as it's written.
  James asked for this. It's the first thing in the same AI answer, so it fills the wait and needs
  no second request. It names none of the books, because it's written before five are picked. It
  uses the AI Elements response component the companion already has.
- 2026-12-23: The button at the end of the list says Show more, not Search for books. James asked
  for this.
- 2026-12-23: A second way to ask, Your own prompt, beside the Questions, so James can compare
  their results. He asked for this. Everything but the asking is shared: reading target, taste,
  feedback and ranking. A switch flips between them and each keeps its own books. The two can
  suggest the same book, because keeping them apart would handicap whichever searched second.
- 2026-12-23: Question options are one word, and a question takes more than one. James asked for
  this. Nothing in particular and A fairly balanced mix are cut, because they did the same as
  leaving the question blank. Each question counts the same however many answers it has. Answers
  saved with the old labels are cleared, with the set made from them; feedback is kept.
- 2026-12-23: A Usage tab shows what each run cost, while James tests the real API. Settings keeps
  the totals. It reads the server's existing cost log.
- 2026-12-23: The "So far" line counting results is gone from the page, at James's request. The
  actions are still saved, so the experiment can be judged from them.
- 2026-12-23: Suggested books no longer show their weights, for now, and the Questions,
  Optional, From your reading and With your answers headings are gone. James asked for this.
  From your reading went with its twin. Screen readers still get the names.
- 2026-12-23: Change answers becomes a Back button, and the set no longer shows its target or
  what the five add up to. James: the user doesn't need to know this, it's the "secret sauce"
  behind the suggestions.
- 2026-12-23: The questions become tappable options, after a Mood Search screen James likes.
  Everything is optional, so one Search for books button replaces Submit and Skip, and tapping
  an option again replaces Clear answers. Fiction or Nonfiction limits the whole set. Options
  wrap rather than scroll sideways, so none are hidden. Icons wait for the style pass.
- 2026-12-23: Left as they are for the experiment: closing the app while a book is being added
  loses that add, and two open tabs can briefly disagree about it. Fixing either means saving
  unfinished adds.
- 2026-12-23: Reading nutrition moves to an Insights tab on this page, because it may go into
  Holster's Insights later and doesn't help the experiment. James's rejection of the first
  structure submission.
- 2026-12-23: A suggested book is replaced at once and added to the library behind the
  scenes, because adding waits on three lookups. If it fails, the book comes back. James
  asked for this.
- 2026-12-23: The summary has its own request, sent with the search and written without thinking first.
  As part of the books' answer it waited for the AI to think, so it arrived barely before the books.
- 2026-12-23: Renamed Suggestions to Recommendations, at `/recommendations`. The code keeps the name
  suggestions, because renaming it changes nothing James sees and would lose saved sets.
- 2026-12-23: Insights, Diagnostics and Usage moved to an unlinked Admin page at `/admin`, so
  the page has one job. James asked for this.
- 2026-12-23: Diagnostics and Usage became one list, Runs, at James's request: each run shows its cost and
  opens to show its output. Outputs are a record of the run, so later feedback doesn't re-rank them. Rules
  isn't about any one run, so it has its own tab.
- 2026-12-23: Usage moved from Settings to the top of Runs, at James's request. Not a tab of its own, because Runs
  already showed the month's spending. Like Runs, it's only on the dev server, so a published build has no Usage.
- 2026-12-23: Over MCP the reader's AI picks the books and Holster ranks them, so it costs nothing and works
  hosted. James chose this over Holster running its own search. Not for me is left out until it's in Supabase.
- 2026-12-23: Over MCP, Holster says how the answer is laid out: why this list, the books, then ways to refine.
  In James's first test ChatGPT did this unprompted and Claude, with no history of the user, didn't explain why.
- 2026-12-23: Matched that layout to ChatGPT's answer, from James's screenshots: covers and genres, a first
  pick with a case for it and an alternative, and directions to refine worded as feelings.
- 2026-12-23: A prompt now shapes the target and the ranking, not only which books are proposed. James approved
  this from ChatGPT's critique of the MCP tools. The AI works out the need in the same answer as the books.
  Benefits asked for, in answers or a prompt, now earn points; before, the ranking ignored them.
- 2026-12-23: Recent years count 3, 2 and 1. Left out 30- and 90-day trends (too few books, and some have only a
  year), percentages in answers, and gaps in specific benefits over time (saved ones have no shared vocabulary).
- 2026-12-23: Explanations say what reading has been light on, never that the reader lacks something.
- 2026-12-23: Over MCP, directions to refine are written in the message, not offered through a tool for questions.
  In James's test Claude showed only the question box, and the books stayed in the tool call.
- 2026-12-23: Over MCP, a new direction can bring back up to two earlier books. James questioned leaving them all
  out: The Will to Change was excluded from a direction about masculinity, which it fits best.
- 2026-12-23: The two ways are Guide me and Create your own prompt, both chosen by James.
- 2026-12-23: Recommendations became a flow of three steps at James's request: choose Guide me or Ask, answer, then the
  summary and books. Create your own prompt became Ask. The switch above the books went, so comparing the two ways
  means going back, which still doesn't send a new request.
- 2026-12-23: Each visit to Recommendations starts fresh, at James's request: readers come back after finishing a book, with
  a new question. What was asked isn't stored, and earlier sets aren't reused. The library, feedback and ratings are what carries over.
- 2026-12-23: Trying new instructions for finding books, written by James, for both Guide me and Ask, on the `guide-prompt`
  branch so they can be dropped. Ranking is unchanged for now, so only one thing differs from `suggestions`.
- 2026-12-23: The first question has fifteen options, chosen by James: five that lean to each archetype, without saying
  so. The five there before keep their weights. Emotional openness is the one option of two words.
- 2026-12-23: Guide me and Ask open in panes like a book page's Note and Ask, at James's request, sharing FormSheet and
  AskSheet. Back from the books goes to the first step rather than reopening the pane. A first search that fails says so
  there too, not behind a pane. James removed See your last recommendations, so earlier books can't be reopened.
- 2026-12-23: The top of Recommendations now draws on James's three-part philosophy (you are what you read, discover what's
  missing, your next book has a purpose), cut to two sentences. It no longer names the Artist, Warrior and Philosopher,
  which the reader doesn't need in order to choose. The two ways look like Fiction and Nonfiction, with an
  icon and no subtext.
- 2026-12-23: James's structure review. Questions come first, with Submit or Skip, then one
  set of five in their place. This drops the side-by-side comparison and phone tabs; Change
  answers and the other choice show the other set without a new request.
- 2026-12-23: Each book has two buttons: Add to library (To Read, Reading, Read) and Not
  interested. Suggest another is cut, because Not interested covers it.
- 2026-12-23: Classify stays on the page only until books are classified on import, which is
  separate work. The top of the page explains the archetypes, for now.
- 2026-12-23: Kept for the experiment, likely to change: numbers without bars, books in a
  dialog, and errors at the top of the page.
- 2026-12-22: Requests and saved state live in one session per account, not in the page.
  Review found that leaving the page, or a second tab, could lose feedback or pay twice.
- 2026-12-22: Mock answers stay in this browser, because rows in the shared table can't be
  changed or deleted from the app.
- 2026-12-22: Suggested titles keep the AI's capitals and accents when only those differ
  from Open Library's record, whose capitals vary.
- 2026-12-22: Weights saved earlier in the browser aren't reused, because they measured a
  book's themes and have no benefits.
- 2026-12-22: Not interested offers Undo, because otherwise one wrong tap hides a book for
  good.
- 2026-12-22: Suggestions and feedback stay in the browser. Only classifications are shared,
  in Supabase. James approved this with the brief.
- 2026-12-22: Fixed two existing colours that failed the UI check rather than exempting
  them. James approved it, including the one in Insights, which is otherwise out of scope.
- 2026-12-22: Used the app kit on an existing app, on the `suggestions` branch. The spec
  covers the Suggestions page only.
- 2026-12-27: Added Tiptap as the note editor, in place of a plain text box. James approved it.
  Notes stay Markdown, so what's already saved doesn't change.
- 2026-12-27: Notes save as they're written, with no Save button, and Delete is in a ⋯ menu.
- 2026-12-27: The Notebook lists books with their note counts, and a book's notes open from there:
  beside the list on computers, as a page with Back on phones. James asked for it.
