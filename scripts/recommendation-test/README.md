# Comparing ways to recommend

Made-up readers (`personas.ts`) each send one message to an AI that has Holster's tools, or doesn't. Judges who know what the
reader really wants then score every book without knowing which version chose it.

| Version | What the AI has |
| --- | --- |
| memory | What a chat app would remember about them, none of it about books |
| library | That, and their reading list |
| asked | That, and their answers to the questions `guided` asks |
| current | What a chat app would remember, and Holster's tools as they are now |
| steps | Holster's tools, one step at a time |
| guided | The same, after up to three questions |

1. Give a fresh AI chat the reader's message and `remembered`, and run its tool calls with `chat.ts`. For `memory`, `library` and
   `asked`, have it write its five books straight to `<reader>-<version>.json`.
2. `sheet.ts make` writes a shuffled sheet for each judge, and the list of books to weigh.
3. `sheet.ts score` adds it up. A useful book is one the reader would likely start and that serves them, both 7 or more of 10.

The AI must never see `hidden` or `answers`. Nothing here touches a real account, but `chat.ts` looks books up on Open Library.
