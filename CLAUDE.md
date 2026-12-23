# Holster

UI conventions are in `AGENTS.md`, which applies in full:

@AGENTS.md

## App kit

- `SPEC.md` covers the Suggestions experiment only, not the rest of Holster. The rest is
  described in `README.md`.
- `npm run check` runs every check. It also runs when you stop, at `gate submit` and in CI.
- `npm run test:acceptance -- <file>` runs one acceptance test file (added at the start of
  the structure pass, because the tests fail until the page exists).
- Acceptance tests run on port 5179 in demo mode with mock AI answers and no Supabase, so
  they never reach a real account or cost anything. Keep it that way.
