# Handoff

Rewritten at the end of every session, so the next one starts where this one stopped.

## Where things stand

- Branch: `suggestions`. The structure pass is submitted. It includes James's review
  decisions, the 25 acceptance tests he approved on 2026-12-23, and fixes from three
  reviews.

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
- The last fixes (submitting changed answers, server off, adding behind the scenes) have
  tests but weren't reviewed again.
- Classify stays at 0 while unlinked books are being matched, because none are done yet.
- Not tested: real AI answers, real Supabase, a screen reader, or browsers other than
  Chromium.

## For the app kit

- `kit add` installs the acceptance test deny rule before the tests are written, and the
  guard hook then stops Claude lifting it. It should be added when the spec is approved.
