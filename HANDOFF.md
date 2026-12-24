# Handoff

Rewritten at the end of every session, so the next one starts where this one stopped.

## Where things stand

- Branch: `suggestions`. James rejected the structure pass three times, each for a change he
  wanted: an Insights tab, tappable questions, then a Usage tab showing what each run costs.
  A Diagnostics tab was added at his request, to tune the archetypes and decide what readers see.
- Runs and Rules only appear on the dev server. Remove them, or keep them, once he's done.
- Since then: added books stay in the list with their status, Search for books at its end adds
  five more, searches show how long they took, and Not interested became Not for me with four
  optional reasons. Reviewed twice. Since the last review: its fixes, Rules in Diagnostics, and Not
  for me fading the book in place with nothing replacing it.
- On 2026-12-23 James asked for a second way to ask, Your own prompt, to compare with the
  Questions, for one-word options with several answers each, and for Show more at the end of
  the list. All built and reviewed once; the six findings are fixed and have unit tests. The fixes
  themselves haven't been reviewed.
- Then a short summary above the books. It has its own small request, without thinking, so it starts
  while the books are being found. Not reviewed yet.
- Then the page became Recommendations (`/recommendations`), with Insights, Runs and Rules on
  an Admin page (`/admin`). Runs joins the old Diagnostics and Usage: each run's cost, and its output when opened. Usage and the monthly budget moved there from Settings. The code still says suggestions. Not reviewed yet.
- Then Recommendations became a flow of three steps, with Guide me and Ask in panes, starting fresh on every visit. Not reviewed yet.
- The marketing page (`public/welcome`) is on its own branch, `marketing-page`, from `main`. Not pushed.
- Not tried yet with the real AI: the separate summary request, and how soon it starts.
- The MCP server has the recommendation method: `server/recommend-mcp.ts`. Deployed to the hosted
  server on 2026-12-23 from this branch, ahead of `main`. James tried it in Claude and ChatGPT and
  it worked. Since then its answers explain why, argue for a first pick and offer directions to refine, modelled on ChatGPT's answer: also deployed on 2026-12-23. James calls it a massive improvement.
- Then a prompt's need, and the benefits asked for, began to shape the target and the ranking, on the page and
  over MCP, and recent years count 3, 2 and 1. Deployed to MCP on 2026-12-23, with
  a fix for Claude asking its follow-up question without writing the books. Neither has been tried with a real AI since, or reviewed.
  About MCP in general: Not reviewed. Next step, if he wants it: move feedback to a
  Supabase table so MCP and other devices know about Not for me.
- Then James's own instructions for Guide me and Ask, tried on `guide-prompt` and merged into `suggestions`. Each book
  has a reach (close, adjacent or stretch), and books keep the AI's order instead of being re-sorted. Deployed to
  MCP on 2026-12-23 (version 7), with the fifteen things to develop. Not tried there with a real AI, or reviewed, yet.
- `.review/new-tests.patch` holds the updated acceptance tests. They wait for James to install
  and approve them. Most locked tests fail until then, because they describe the old page.

## Next, once the structure pass is approved

1. Ask James for the style direction. Remove the `greyscale` class in `suggested-book.tsx`.
2. In the style pass, settle the faint radio buttons, which are shared across Holster.
3. Later, in its own spec: classify books on import, then remove Classify from this page.

## Real use

- James has added the API key and run migration 008. His first paid runs worked on 2026-12-22:
  classifying cost about $0.011 and a search $0.003. Never send requests to his server on port 5173.

## Left as it is

- Errors show at the top of the page, so they can be off screen. James will revisit this.
- Covers come from Open Library, whose image server wasn't answering on 2026-12-23. A cover
  stays a grey box until the request fails, which can take a minute.
- Closing the app while a book is being added loses that add, and two open tabs can briefly
  disagree about it.
- On a phone, a message can cover Search for books for about 3 seconds after going straight
  Back. The position of messages is shared across Holster.
- A late reason can lower the three-in-a-row count for a different book, so new candidates are
  sometimes asked for later than they should be.
- Fiction or Nonfiction relies on the AI labelling each book correctly.
- Holster's shared tabs show a double outline on keyboard focus.
- Classify stays at 0 while unlinked books are being matched, because none are done yet.
- Not tested: real AI answers, real Supabase, a screen reader, or browsers other than
  Chromium.

## For the app kit

- `kit add` installs the acceptance test deny rule before the tests are written, and the
  guard hook then stops Claude lifting it. It should be added when the spec is approved.
