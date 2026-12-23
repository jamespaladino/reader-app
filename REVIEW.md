# Review guide: Holster

The reviewer agent reads this before every review. Change it when the same kind of
problem keeps coming back: a recurring finding belongs here, or better, in a test or
a check.

## What counts as a failure here

- A screen or state in `SPEC.md` that's missing, unreachable or doesn't do what the
  spec says. Each state has to be reachable through the screen's `state` prop.
- Something built that the spec puts out of scope, or that the spec doesn't ask for.
- In the structure pass: anything that doesn't earn its place, such as an extra
  control, setting, variant or explanation, and any decoration (colour beyond the
  neutral tokens, shadows, gradients, animation, custom type).
- In the style pass: embellishment that changes the approved structure instead of
  strengthening it.
- A hand-built control where a shadcn/ui component exists, an edited file in
  `src/components/ui/` without a `Holster:` comment, or the same composition built
  twice instead of shared through `src/components/common.tsx`.
- Copy that's vague or long: buttons that don't say what they do, empty and error
  states that don't say what to do next.
- A change to Insights, Home, Library or the sidebar, which are out of scope.
- A suggestion shown without an Open Library match, or one the reader has read, is reading
  or has turned down.
- The API key, or an AI request, reaching the browser or going around the monthly budget.
- An archetype shown by colour alone, without its name.
- Basic accessibility: controls without labels, focus you can't see, things only
  reachable with a mouse.
- Data loss or anything that can't be undone without a confirmation.

## How to report

- Give evidence for every finding: the file and line, and what the spec or this guide
  says instead.
- Say which findings are the same pattern repeating, and name the pattern once.
- Skip what the checks already cover: types, lint, the UI check and the acceptance
  tests. If the checks pass, don't re-argue them.
- At most five nits. Everything else should matter to someone using the app.
