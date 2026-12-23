# Decisions

One line per decision, newest first: the date, what was decided and why. Include
reverts and anything that was rejected, since git records what changed but not why.

- 2026-12-23: Left as they are for the experiment: closing the app while a book is being added
  loses that add, and two open tabs can briefly disagree about it. Fixing either means saving
  unfinished adds.
- 2026-12-23: Reading nutrition moves to an Insights tab on this page, because it may go into
  Holster's Insights later and doesn't help the experiment. James's rejection of the first
  structure submission.
- 2026-12-23: A suggested book is replaced at once and added to the library behind the
  scenes, because adding waits on three lookups. If it fails, the book comes back. James
  asked for this.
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
