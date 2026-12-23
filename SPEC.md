# holster-reading-library: spec

Status: draft. Nothing is built until this spec and its acceptance tests are approved.

The brief is the first four sections (goal, who it's for, what already exists, out of
scope). Agree on those before writing the rest.

## Goal

One or two sentences: what this is and the problem it solves.

## Who it's for

## What already exists

Apps or tools that do this now, and what this one does differently. If something
already does the job well, say so.

## Out of scope

What this version deliberately doesn't do. Be specific, because this list is what
keeps the work small.

## Screens and states

| Screen | Purpose | States |
| --- | --- | --- |
| | | empty, loading, error, success |

One row per screen, with its states separated by commas. `kit screens` reads this
table to stub every screen and state, so keep it current. For each state, note below
the table what the person sees and what they can do next.

## Data

What's stored, where, and what each record holds.

## Stack

The front end is fixed (React, TypeScript, Tailwind, shadcn/ui). Choose the rest, with
one line each on why it fits this project. Pick the lightest option that does the job.

- Framework / build: _, because …
  (One of: vite, next, react-router, astro, start. `kit scaffold` reads this line.)
- Backend and data:
- Hosting:
- Tests:

## Acceptance tests

The tests in `tests/acceptance/` define done. They're written now, fail until the work
is built, and are locked once this spec is approved. List them here in plain words,
one line each, so they can be reviewed without reading code.

- 

## Build stages

Each stage ends by showing real output, not a description.

1. Stage name. Show me: …
2. Stage name. Show me: …

## Open questions
