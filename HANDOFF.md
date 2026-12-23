# Handoff

Rewritten at the end of every session, so the next one starts where this one stopped.

## Where things stand

- Branch: `suggestions`. James rejected the first structure submission, asking for
  Reading nutrition in an Insights tab. That's built and reviewed.
- James approved the 26 acceptance tests, and the structure pass is submitted again. The
  fixes from the last review have tests but weren't reviewed again.

## Next, once the structure pass is approved

1. Ask James for the style direction. Remove the `greyscale` class in `suggested-book.tsx`.
2. In the style pass, settle the faint radio buttons, which are shared across Holster.
3. Later, in its own spec: classify books on import, then remove Classify from this page.

## Before real use

- James runs `supabase/migrations/008_book_classifications.sql` and adds
  `ANTHROPIC_API_KEY` to `.env.local`.

## Left as it is

- Errors show at the top of the page, so they can be off screen. James will revisit this.
- Covers come from Open Library, whose image server wasn't answering on 2026-12-23. A cover
  stays a grey box until the request fails, which can take a minute.
- Closing the app while a book is being added loses that add, and two open tabs can briefly
  disagree about it. If two adds in the same place both fail, only one comes back into view.
- Holster's shared tabs show a double outline on keyboard focus.
- Classify stays at 0 while unlinked books are being matched, because none are done yet.
- Not tested: real AI answers, real Supabase, a screen reader, or browsers other than
  Chromium.

## For the app kit

- `kit add` installs the acceptance test deny rule before the tests are written, and the
  guard hook then stops Claude lifting it. It should be added when the spec is approved.
