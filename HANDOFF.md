# Handoff

Rewritten at the end of every session, so the next one starts where this one stopped.

## Where things stand

- Branch: `suggestions`. The spec and 24 acceptance tests are submitted at the spec gate.
- All 24 tests were run and fail because the page doesn't exist yet.

## Next, once the spec is approved

1. Put the deny rule back: `git checkout -- .claude/settings.json`. James removed
   `Edit(/tests/acceptance/**)` so the tests could be written. The removal isn't committed.
2. Add `--bypass-lock` to the server command in `playwright.config.ts`, as the kit does.
   Without it, the tests can't start while James's own dev server is running.
3. Run `kit screens`. Its `src/preview.tsx` imports `index.css` and sets a `dark` class, but
   Holster uses `styles.css` and `data-theme`.
4. Add the `test:acceptance` script once the page can pass, because `npm run check` runs it.

## For the app kit

- `kit add` installs the acceptance test deny rule before the tests are written, and the
  guard hook then stops Claude lifting it. It should be added when the spec is approved.
