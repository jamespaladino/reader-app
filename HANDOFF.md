# Handoff

Rewritten at the end of every session, so the next one starts where this one stopped.

## Where things stand

- Branch: `suggestions`, in the structure pass. The page, server routes, calculations and
  migration 008 are built. Two review rounds are done and their findings are fixed.
- James is deciding each item with `kit review .review/review.json`. His answers are saved
  to `.review/decisions.json`.

## Next

1. Act on `.review/decisions.json`: screen work goes to `frontend-dev`. Record the
   decisions in `DECISIONS.md`.
2. Run `npm run check`, then `gate submit`, and stop for James.
3. In the style pass, remove the `greyscale` class in `suggested-book.tsx`.

## Before real use

- James runs `supabase/migrations/008_book_classifications.sql` and adds
  `ANTHROPIC_API_KEY` to `.env.local`.

## Left as it is

- Adding a book waits for its description, which took over three seconds when Google Books
  was refusing requests. The button shows a spinner.
- Classify stays at 0 while unlinked books are being matched, because none are done yet.
- Not tested: real AI answers, real Supabase, a screen reader, or browsers other than
  Chromium.

## For the app kit

- `kit add` installs the acceptance test deny rule before the tests are written, and the
  guard hook then stops Claude lifting it. It should be added when the spec is approved.
