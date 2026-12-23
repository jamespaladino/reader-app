# Handoff

Rewritten at the end of every session, so the next one starts where this one stopped.

## Where things stand

- Branch: `suggestions`. Stage: spec, not submitted yet.
- `SPEC.md` is written. The 24 acceptance tests are drafted but not in the project.

## Blocked on

`kit add` put the deny rule `Edit(/tests/acceptance/**)` in `.claude/settings.json` before
the tests existed, so they can't be written. James decides whether to lift it until the
spec is approved. The guard hook and `gate submit` lock the tests after approval either way.

## Next

- Add the tests to `tests/acceptance/`, check that they run and fail because the page
  doesn't exist, then `gate submit`.
- After approval: put the deny rule back, add the `test:acceptance` script (it's left out
  until then because `npm run check` would run tests that can't pass yet), then run
  `kit screens`. Its `src/preview.tsx` imports `index.css` and sets a `dark` class, but
  Holster uses `styles.css` and `data-theme`.
