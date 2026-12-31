# Holster

Holster is a personal reading library built with React, TypeScript, Vite, Tailwind CSS, shadcn/ui and Radix primitives, Lucide, Supabase, and Open Library.

## Run locally

Use Node.js 24 LTS, or Node.js 22.12 or newer on the 22.x line.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. With both Supabase values unset, Holster opens a labeled demo with sample books. Demo changes persist in that browser's local storage, and the demo Notebook (highlights, notes, photos and conversations) persists in that browser's IndexedDB. Demo data and account data are independent. Export the demo to Markdown and import it into an account if you want to transfer its titles and authors; statuses are chosen again during the import.

```sh
npm test
npm run build
npm run preview
```

The build output is in `dist/`. Serve it over HTTPS for production so clipboard access and secure browser capabilities are available. Book URLs use hash routes, so the static host can serve them without route rewrites. The web manifest provides a foundation for future installability. Offline caching and an install flow are outside Phase 1.

## Enable accounts and sync

1. Create or select a Supabase project. Run the migrations in order in the SQL Editor: [library](supabase/migrations/001_library.sql), [highlights](supabase/migrations/002_highlights.sql), [book annotations](supabase/migrations/003_book_annotations.sql), [notebook](supabase/migrations/004_notebook.sql), [remove notes](supabase/migrations/005_remove_notes.sql), [metadata sources](supabase/migrations/006_metadata_sources.sql), [batch import](supabase/migrations/007_add_library_books.sql), [book classifications](supabase/migrations/008_book_classifications.sql) (only for Recommendations), [delete account](supabase/migrations/009_delete_account.sql) (for **Settings → Delete account**), and [quarter ratings](supabase/migrations/010_quarter_ratings.sql) (without it, only whole ratings save). The notebook migration also creates the private `notebook-assets` storage bucket for passage photos and copies existing highlights and page notes into the Notebook; the original `highlights` table is left unchanged. A linked Supabase CLI project can apply the same migrations.
2. Enable the **Email** authentication provider. In Authentication → URL Configuration, set **Site URL** to your public app origin and add your development and deployment URLs as allowed redirects. For the default dev server, add `http://localhost:5173/` or the exact loopback URL you use.
3. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using the project's URL and browser-safe publishable key. A legacy anon key also works. Keep administrative keys out of frontend configuration.
4. Restart Vite or rebuild the deployment. Create an account, confirm your email if required, and sign in with the same account on both devices. The app refreshes on return to the tab and periodically while open.

Check the project's email delivery settings if confirmation messages do not arrive. The migrations apply account-scoped row-level security to books, reading records, preferences, notes, and highlights. Bibliographic copies are scoped to each account so manually entered books and corrections stay private. Open Library work IDs provide a stable identity for duplicates.

## Import and export

Open **Settings → Import & Export → Import**. The import is a page of five steps:

1. **Add books:** either choose a library export from another app, or paste a list.
   - **Goodreads or StoryGraph:** export your library as CSV from the app (the page says where), then choose the file. Holster recognises the export by its columns and brings in each book's title, authors, ISBN, status (read, currently reading, to read), completion date and rating, quarter stars included. Books on other shelves, such as did-not-finish, start as Read this year, and so do read books with no read date. Choosing the file goes straight to Match.
   - **Paste a list:** one book per line, as `Title — First Author; Second Author` (a hyphen or "by" works too). Markdown, text and PDF files can be added to the same list. When the text has a Markdown list, only its items are read; otherwise every line is. Headings are skipped, and every book starts as Read this year.
2. **Match:** the list appears at once, and each book is matched on Open Library for its title, authors and cover, by ISBN when the export has one. Several books share each search, the books on screen first, so most of a list matches within seconds; a book a shared search misses gets its own. Books that need review come first, marked with a red icon. **Edit match** picks a book's Open Library match. A book without a confident match keeps the details you entered. Matches can only be changed on this step, so **Continue** waits until every book has been checked. If Open Library stops responding, **Retry** checks the rest again, or continue and the unchecked books are added as entered.
3. **Review:** choose a status for each book, and a completion year for books marked Read. Select several books (on a phone, **Select books** first) to set a status or year for all of them. Books already in your library are skipped.
4. **Confirm:** counts of the books to import by status, and the books being skipped.
5. **Import:** every book is saved at once, in one request per 100 books ([migration 007](supabase/migrations/007_add_library_books.sql); without it, books are saved one at a time).

From Review on, each matched book's description and details are fetched in the background, then Google Books fills what Open Library lacks (see Book metadata). Open Library allows apps in a browser about one request a second, so this takes a few seconds a book. Books already imported are updated in the library as their details arrive. This happens quietly: **Keep browsing** or **View library** leaves it running in the same tab, and **Import more** keeps it going. Any books that couldn't be saved are listed by title.

A year is saved as a completion year only for a book marked Read. An undated completion stays undated. Metadata lookups send your search terms to Open Library, and an added book's ISBN (or title and author) to Google Books when it fills gaps (see Book metadata).

**Export** in the same section downloads the library as Markdown, full-fidelity versioned JSON, or CSV. **Copy context** copies a concise status-and-year-organized outline with ratings.

The test fixture at [tests/fixtures/reading-list.md](tests/fixtures/reading-list.md) is the example from the brief.

## Book metadata

Open Library is the source of book details. When a book is added (from search, the import or by hand), Google Books fills only what Open Library left out: a missing description or one under 100 characters, a missing cover (Open Library's cover URLs use `?default=false`, so a missing cover answers 404), and a missing page count or subjects. It is looked up by ISBN-13, then ISBN-10; a book without an ISBN is matched by title and author, and only accepted when both closely agree. Descriptions lose their HTML, and covers are fetched over HTTPS at a larger size. Each book records where its filled values came from (`metadata_sources`, such as `{"description": "googlebooks", "cover_url": "openlibrary"}`) and when Google Books was asked. A book with complete details is never looked up, and if Google Books fails or has no match, the book is saved with Open Library's details as before. The code is in `src/google-books.ts`.

Set `VITE_GOOGLE_BOOKS_API_KEY` in `.env.local` (and as a repository variable for GitHub Pages) to a Google Cloud API key with the Books API enabled. It reaches the browser, so restrict it to the Books API and your site's address. Without it, keyless requests are tried, but Google often refuses them once a shared daily quota is spent.

**Backfill.** To fill in books already in the library that lack a description or cover: sign in once with `npm run mcp:login` (the same session as the local MCP server), then run `npm run metadata:backfill -- --dry-run` to see what would change, and `npm run metadata:backfill` to save it. It sends at most one request a second and skips books Google Books was already asked about (`--force` asks again). `--limit 20` stops after 20 books.

## Notebook

A book's page shows its three newest notes, with long ones cut short. The Notebook shows them all in full. **Notebook** in the navigation lists the books that have notes, with a count, the book noted most recently first. On wide screens a book's notes open beside the list; on phones and tablets they open as their own page (`#notebook/<id>`). Notes are stored as Markdown and shown with their styles, whether written in Holster or saved by ChatGPT or Claude. Underline, which Markdown lacks, is stored as `<u>`.

There's no Save button. A note is created when you start typing and saved as you write, when you close it and when the app goes to the background (`src/notebook/autosave.ts`). The editor is Tiptap, loaded when a note is first opened.

**Add** opens the highlight form: a page of its own on phones (the back gesture or button closes it), and a drawer from the right on larger screens. The passage can be typed or pasted, or read from a photo with **Scan text**, which opens the system photo picker (on a phone: the camera, the photo library or files; on a computer: a file chooser). On a computer, photos can also be dropped or pasted into the form. A progress bar shows while the text is read, then the text is added to the passage for correcting. The photo itself is not kept. **Page** and **Chapter** are optional.

A note's **⋯** menu has **Edit**, **Copy** (with its styles) and **Delete**. Delete is also in the ⋯ menu while writing.

Text is read on the device with [Tesseract.js](https://github.com/naptha/tesseract.js); photos are never sent anywhere to be read. On first use the browser downloads the recognition engine and the English model (about 10 MB) from the jsDelivr CDN and caches them. One reader is shared across captures and shuts down after three idle minutes to free memory. Before reading (`src/capture/page.ts`), shadows and dim corners are evened out, lines that slope or curve toward the spine are straightened, and the desk and the sliver of the facing page are cleared away. Two whole pages in one photo are read one after the other. Paragraph breaks are kept, words hyphenated across lines are rejoined, and stray marks are left out. Words the edge of the photo cuts through become “…”. The recognized text is stored with the passage, so it is never read twice.

**Benchmarking on a phone.** The recognition time and confidence are saved with each passage (`recognition` on `notebook_passages`), and can be read from the Supabase table editor.

To open the dev server on a phone, run `npm run dev -- --host` and open the printed Network address on the same Wi-Fi network. The phone reaches it over plain HTTP, so copying to the clipboard is unavailable there.

## Reading companion

Ask questions about a book, or about a highlight in its Notebook, and keep the conversation in the Notebook. **Ask** on a book's page starts a conversation about the book; **Ask about this** in a highlight's menu starts one with that passage attached; the **+** in the question box scans a photo's text into the question. Selecting a conversation in the Notebook reopens it. After a passage is sent on its own, **Explain**, **Simplify**, **Define** and **Challenge** suggest a next question. A reply's **⋯** menu has **Retry** and its cost.

**Setup.** Copy `.env.example` to `.env.local` and set:

- `ANTHROPIC_API_KEY`: a key from the [Anthropic Console](https://console.anthropic.com). It stays on the server and never reaches the browser.
- `HOLSTER_ACCESS_TOKEN`: any long random string. Other devices, such as your phone, enter it once; this computer never needs it.
- `HOLSTER_MONTHLY_BUDGET_USD`: the most the companion may spend in a calendar month (default 5). Once you change the budget on the Admin page, that value is used instead.
- `HOLSTER_AI_PROVIDER=mock`: optional, for free canned answers while trying things out.

Restart `npm run dev` (or `npm run build && npm run preview`) after changing them. The companion runs inside the Vite dev and preview servers at `/api/companion`; the published site uses a function instead (see AI on the published site).

**Models.** Answers use the Standard tier: Claude Haiku 5.5 at low effort, up to 1,500 output tokens. At $0.10 per million input tokens and $0.50 per million output tokens, a typical question with a passage costs well under a tenth of a cent. Models, limits and prices are set in `server/pricing.json`.

**Context.** The **Context** button (the settings icon next to Send) opens a sheet with two optional extras: a reading angle for the book (what you want to explore in it; saved per book and used whenever it has text; clear it to stop), and **Compare with other books I've read**, which sends the titles and authors (and ratings) of up to 60 books you're reading or have read. Both are off until you set them.

**Spending limit.** Before each request the server reserves its worst possible cost (every input character counted as a token, plus the full output allowance) and refuses the request if that would exceed the month's budget. When the answer finishes, the reservation is replaced by the cost from the token counts Anthropic reports. A stopped or failed request that had started is counted at its worst case. Every paid request is recorded in `.holster/ai-ledger.json`, which is not committed. These are Holster's estimates, not your Anthropic invoice; also set a spend limit in the Anthropic Console as a second safeguard.

**Usage.** The **Runs** tab at `/admin`, which only appears on the dev server (`npm run dev`), shows this month's spending against the budget, today's, the all-time total, the average per conversation, and spending by model and by feature, all from the server's ledger. The monthly budget can be changed there only on the computer running Holster; an unlocked phone sees it but can't raise it.

**What is sent.** Each question sends the book's title, authors, year and publisher description, the attached passages and notes, the reading angle (when set in Context), the titles of other books you've read (only when library context is on), and the most recent part of the conversation (up to 16 turns or about 16,000 characters). The whole conversation stays in the Notebook. Nothing is sent until you ask a question. Photos are read on your device and never sent.

**Security limits of this prototype.** There are no user accounts on the companion server. Requests from this computer are always allowed; other devices need the access code, which the server remembers in an HttpOnly cookie. Requests from other websites are refused. The phone reaches the dev server over plain HTTP, so the code and conversations cross your Wi-Fi unencrypted: use it only on a network you trust, and never expose the server to the internet.

## AI on the published site

The published site's AI runs in the `holster-ai` Supabase function, for anyone signed in. It has no spending limit of its own, so use a separate Anthropic key with prepaid credit and auto-reload off.

1. Add the key in Supabase, under **Edge Functions → Secrets**, as `ANTHROPIC_API_KEY`. Remove it to turn the AI off.
2. Deploy from this folder: `supabase functions deploy holster-ai --no-verify-jwt --project-ref <project-ref>`. The function checks every request's sign-in itself. Deploy again after changing `server/`, `src/ai/prompt.ts` or `src/suggestions/`.
3. Publish the site. The Pages workflow sets `VITE_HOLSTER_AI_URL`, which is what makes a build use the function. Without it, the app uses the companion server.

## Use your library from Claude (MCP)

Holster has an [MCP](https://modelcontextprotocol.io) server, so Claude or another MCP client can read your library and answer questions about it ("what did I rate highest last year?", "find my highlights about habits", "what should I read next?"), and save notes to a book ("save that answer as a note on Endurance"). Saving a note is the only change it can make: it can't edit or delete anything. It needs accounts and sync (above): the demo library lives in the browser and can't be reached. There are two ways to run it, with the same tools:

- **Hosted**, for claude.ai, the Claude apps on phone and desktop, and any client that supports remote MCP servers with OAuth: a Supabase Edge Function. You sign in to Holster when you connect.
- **Local**, for Claude Desktop and Claude Code on the computer that has this folder: `server/mcp.ts`, run by the client over stdio.

**Recommendations** use the same method as the Recommendations page, except that your AI proposes the books instead of Holster's. `get_recommendation_brief` gives it the rules, your target mix and your taste; `rank_recommendations` checks its proposals on Open Library, drops what you've read, and ranks the rest. It costs nothing in Holster's AI budget. It can't see Not for me or anything else you've done on the page, because that stays in the browser. The code is `server/recommend-mcp.ts`.

Two other ways of choosing are being tried, and are off unless `HOLSTER_RECOMMENDATIONS` is set where the MCP server runs (a function secret when hosted). `steps` starts from the mix you read now and goes one step at a time, and `guided` first asks up to three short questions. `scripts/recommendation-test/` compares them with the current way, and with an AI on its own, on made-up readers.

### Hosted server

Set up once (the Supabase CLI is needed: `brew install supabase/tap/supabase`, then `supabase login`):

1. In the Supabase dashboard, **Authentication → URL Configuration**: set **Site URL** to the address Holster is served from, such as `https://<user>.github.io/<repo>`. Supabase sends you to the consent screen at that address.
2. **Authentication → OAuth Server**: enable it, set **Authorization Path** to `/oauth/consent/index.html`, and turn on **dynamic client registration** (Claude registers itself when you add the connector). The project needs asymmetric JWT signing keys (ES256 or RS256, under **Project Settings → JWT Keys**); new projects have them.
3. Deploy the function from this folder: `supabase functions deploy holster-mcp --no-verify-jwt --project-ref <project-ref>` (the project ref is the subdomain of `VITE_SUPABASE_URL`). `--no-verify-jwt` lets clients reach the OAuth metadata before they have a token; the function checks every other request's token itself. Deploy again after changing `server/`, `src/suggestions/` or `src/library.ts`.
4. Push to `main` so GitHub Pages has the consent screen.

Then connect: in Holster, **Settings → MCP → Claude** opens claude.ai with Holster's address filled in (`https://<project-ref>.supabase.co/functions/v1/holster-mcp`). Add it and select **Connect**. Holster opens; sign in if asked, check the request and select **Allow**. Connectors added on claude.ai are available in the Claude apps too. Claude Code opens the same way; ChatGPT opens with the address copied to paste, and Gemini CLI copies a command to run. **MCP** lists every app you've allowed, with **Disconnect** to revoke its access.

How it works: Supabase Auth is the OAuth 2.1 server. When Claude connects, the function answers with a pointer to its metadata (`…/holster-mcp/.well-known/oauth-protected-resource`), which names Supabase Auth; Claude registers, sends you to Holster's consent screen (`#oauth/consent`, via `public/oauth/consent/index.html`), and receives an access token for your account. The function verifies the token against the project's signing keys and queries Supabase with it, so row-level security limits it to your records, as in the app. The code is `server/remote-mcp.ts` (shared with the local server) and `supabase/functions/holster-mcp/`.

### Local server

1. Sign in once: `npm run mcp:login` asks for your Holster email and password. Only the session is saved, in `.holster/mcp-session.json` (not committed, readable only by you); its refresh token is renewed as it's used. `node server/mcp.ts logout` deletes it.
2. Register the server with your client, using the absolute path to this folder. Node 22.18 or newer is needed (it runs the TypeScript directly).
   - **Claude Code:** `claude mcp add --scope user holster -- node /path/to/holster/server/mcp.ts`
   - **Claude Desktop:** Settings → Developer → Edit Config, then add the following to `claude_desktop_config.json` and restart Claude. Use the full path from `which node` as `command` if Claude can't find Node.

     ```json
     { "mcpServers": { "holster": { "command": "node", "args": ["/path/to/holster/server/mcp.ts"] } } }
     ```

The local server caches the library for a minute.

### Tools

`search_library` (words, status, author, genre, year read, rating, sort), `get_book` (metadata, description, status and dates, every highlight, and companion conversations), `library_stats` (by status and year, pages, ratings, top authors and genres; or one year's books), `search_highlights`, `get_conversation` (a companion transcript), and `add_note` (saves text to a book's Notebook, shown under Notes on its page, the same as a note written in Holster). The `holster://library` resource is the whole library as an outline, for attaching as context. Data is always read and written as you with the publishable key, never an admin key. After changing the tools, deploy the hosted function again and restart the local server.

**What is sent.** What a tool returns (titles, ratings, highlights, conversations) goes to the model your client uses, so it's sent to that client's AI provider.

## Code map

- `src/library.ts` defines library records, status transitions, duplicate detection, search, filtering, and sorting.
- `src/store.ts` handles persistence through a common interface for Supabase and demo storage.
- `server/` holds the reading companion server: the endpoint (`companion.ts`), the AI providers (`providers.ts`), prices and models (`pricing.json`) and the spending ledger (`budget.ts`). It also holds the MCP servers: the tools (`library-mcp.ts`), the Supabase reads they share (`library-source.ts`), the local stdio server and its saved session (`mcp.ts`, `library-data.ts`), and the hosted server's HTTP handler (`remote-mcp.ts`), which the `holster-mcp` Edge Function in `supabase/functions/` serves. `src/ai/` holds the prompt and the browser client.
- `src/capture/` holds image handling (`image.ts`: rotate, crop, compress, prepare for reading) and on-device text reading (`ocr.ts`).
- `src/notebook/` holds the Notebook data layer: `repository.ts` defines the interface, `supabase.ts` syncs signed-in accounts (tables plus the `notebook-assets` bucket), and `local.ts` stores the demo Notebook in IndexedDB.
- `src/open-library.ts` handles external lookup and bounded in-memory caches.
- `src/markdown.ts` handles Markdown parsing and all export serializers.
- `src/components/` holds the reusable UI primitives and library workflows.

## Reading Insights

Open **Insights** for the books you've marked Read: counts of books read, read this year and authors; a bar chart of books read by year; genres; authors; and reading evolution by year. Selecting a year, genre or author opens those books in Library with the Read filter applied.

Profile data (genres, subjects, author metadata and any saved archetype weights) is stored in a versioned, workspace-scoped local storage record named `holster-reading-profile-v1:<workspace>`, joined to library records by their IDs. The Library's filter and sort menus can still use saved archetype weights. Markdown and JSON exports include the profile. `src/insights/classification.ts`, `statistics.ts` and `export.ts` hold the calculations; `src/insights/store.ts` defines the replaceable storage interface. Insights runs without API credentials or inference.

## Recommendations (experiment)

Open `/recommendations` (it isn't linked from the app) to get five books to read next, in three steps: choose **Guide me** (up to four optional questions) or **Ask** (your own prompt), answer, then see the books. `/admin` shows what your reading has nourished, as Artist, Warrior and Philosopher, and on the dev server what each run cost and came back with, and the rules behind it. [SPEC.md](SPEC.md) describes the page and how every number is worked out.

**Setup.** It uses the reading companion's server, key and monthly budget (see Reading companion), so it needs `npm run dev` or `npm run preview`. With accounts, run [migration 008](supabase/migrations/008_book_classifications.sql) first. `HOLSTER_AI_PROVIDER=mock` gives free made-up answers, which stay in the browser, never reach the shared table and don't need the migration.

**What is sent.** Classifying sends each book's title, authors, genres and the start of its description, up to 20 books at a time, only after you select **Classify**, or **Search for books** on the Search page. Searching sends two requests, one for the books and one for the summary above them. Both send your prompt or what your answers ask for, the target mix, your favourite authors and genres, up to 60 books you've read with ratings, up to 30 from To Read, and titles you've liked, turned down, are reading or have already been shown. Every suggestion is matched on Open Library before it's shown.

**What is kept.** Classifications are shared by all accounts, one per Open Library work. The books found and your feedback stay in the browser. Your answers and prompt aren't stored after a visit, apart from the record of the latest 30 runs under Runs. Costs are listed under Runs at `/admin`.

The code is in `src/suggestions/`, with the prompts and checks in `server/suggestions.ts`.

## Not included in V1

- **Notebook export and backup** (Markdown per book or conversation, and a JSON backup with photos) was built and then removed as not needed. The Notebook syncs through Supabase when signed in; the demo Notebook lives only in that browser's IndexedDB, which is lost if the browser's data is cleared.
- **Deep mode**, **AI image reading**, conversation suggestions beyond the four above, and highlight colours were tried and removed to keep the companion simple.
- **Keeping photos:** photos are read on the device and discarded. Photos kept with older highlights stay in storage but aren't shown.
