# Holster Search: spec

Approved by James on 2026-12-26. It's separate from `SPEC.md`, which
covers the Recommendations experiment and stays as approved.

## Goal

One place to look through the books you have and find the one you might want next.

## Who it's for

Everyone who uses Holster, on phones and computers.

## What already exists

- Search on phones is a page: a box, the five books opened most recently, then every other book.
- On computers, Search is a pop-up with the same contents, opened from the sidebar or with ⌘K.
- Both search your books and notes. Open Library is only searched from Add book.
- Recommendations is an unlinked experiment at `/recommendations`, with two ways to ask: Guide me and Ask.

Reused: the search itself, recent books, covers, Add book's Open Library search and its last step, the Guide me and
Ask panes, and the recommended books.

## Out of scope

- Recommendations nobody asked for
- Browsing by topic, author or what's popular
- A page for a book you don't have
- Any change to Home, Library, Notebook, Insights or Add book
- How recommendations are chosen, and the Admin page
- Removing `/recommendations`. It stays unlinked, with its approved tests, until the experiment ends

## Screens and states

| Screen | Purpose | States |
| --- | --- | --- |
| Search | Look through your books and start finding the next one | loading, empty, default, typing, no-matches, offline |
| Recommendations from Search | Show the books found after Guide me or Ask | classifying, finding, found, error, unavailable |

### Search

The title, the search box, then three sections:

1. **Recent:** the covers of up to five books opened most recently, in a row that scrolls sideways if it doesn't fit.
2. **Find your next book:** two rows, **Guide me** and **Ask**, each with its icon and a chevron.
3. **Your library:** every other book, newest first, in the same rows as Library's list: cover, title, author and an icon
   for Read, Reading or To Read. Search results use these rows too, so a book looks the same in all three places.

A cover or row opens its book, and Back returns to Search where you left it.

- **loading:** as now, until the library arrives.
- **empty:** no books yet. Only the box shows, which can still find books to add.
- **default:** the three sections. A section with nothing in it is left out. Find your next book needs at least one Read
  book, because recommendations come from what you've read.
- **typing:** the results take the place of the sections.
  - **Your library:** matching books, then matching notes, each note under its book's title.
  - **More books:** up to 12 matches from Open Library that aren't in your library, each with **+**. The row or its
    + opens Add book's last step for that book, to choose To Read, Reading or Read. They're looked up once you pause
    after two or more letters, and your own results never wait for them.
  - Once added, a book stays where it is and + becomes its status.
- **no-matches:** neither has a match. It says so, and suggests another title, author or ISBN.
- **offline:** Open Library didn't answer. More books says so, with **Try again**. Your own results stay.

On phones, focusing the box moves it to the top with **Cancel** beside it, as now. On computers, Escape clears it.

### Search on computers

The pop-up goes. **Search** joins the sidebar under Home, in place of the search icon at the top, and ⌘K opens the page
with the cursor in the box. Typing a title and pressing Enter still opens the first match.

### Guide me and Ask

Each opens its pane over Search, the same as today: from the right, or the whole screen on phones. Closing it returns to
Search with what was entered kept, until you leave Search.

**Search for books** opens Recommendations: why these books, five books, then Show more. The books and their buttons
are the same as in `SPEC.md`. **Back** returns to Search.

- **classifying:** some Read books haven't been classified, which recommendations need. Holster does it as the first step
  of the search and shows how many are done. There's no Classify button here, and nothing is sent before you
  press Search for books. A large library makes the first search slower; later ones only classify new books.
- **finding, found:** as in `SPEC.md`.
- **error:** what went wrong, and **Try again**. If none of the Read books are on Open Library, it says so and asks the AI
  nothing. Books already classified aren't sent again.
- **unavailable:** the AI can't be used here. The pane says so in place of its questions or message box.

## Data

Nothing new is stored. Recent books stay on the device, and classifications go where they do now.

What you type in the box is sent to Open Library, as it is from Add book. Notes are never sent there. Guide me and Ask
send what `SPEC.md` describes, and only after Search for books.

## Stack

Nothing new. Guide me and Ask use the same list rows as Settings on phones, instead of the large choices they
use on `/recommendations`.

## Acceptance tests

In `tests/acceptance/search.spec.ts`. They use the demo library, mock AI answers and
stand-in Open Library results.

Opening it
- Search is in the sidebar on computers and in the bottom bar on phones, and opens the same page.
- ⌘K opens it with the cursor in the box.
- Recent, Find your next book and Your library show in that order.
- Before any book has been opened, Recent isn't there.
- A book in Recent isn't repeated in Your library.
- A cover or row opens its book, and Back returns to Search.
- With no books, only the box shows. With no Read books, Guide me and Ask aren't there.
- Opening the page sends nothing to the AI.

Typing
- Your books and notes come first, then More books.
- A book you have never appears under More books.
- + opens the add step, and adding the book leaves it in place with its status.
- Enter opens the first match.
- When Open Library fails, your own results stay and Try again works.
- With no matches, it says what to try.
- Cancel on phones, and Escape on computers, brings back the three sections.
- After opening a result, Back shows the same search.

Finding the next book
- Guide me and Ask each open their pane, and closing it keeps what was entered.
- Search for books shows five books, and Back returns to Search.
- With unclassified books, it shows progress, then the five books, with nothing else to press.
- If that fails, Try again carries on without classifying the same books twice.
- With no AI, the pane says so.

On phones
- Nothing scrolls sideways except Recent.

## Build stages

1. **Structure pass:** Search in greyscale with every state, on phone and computer, then the wiring.
2. **Style pass:** type, colour and detail to match Holster, light and dark.
3. **Ship:** a pull request. To check by hand on an iPhone: the box moving to the top, and the keyboard.

## Open questions

None. Three choices James approved with the spec:

- Classifying happens inside the first search, rather than from a button or in the background.
- Guide me and Ask are left out until there's a Read book, rather than shown with an explanation.
- The desktop pop-up goes, so there's one Search everywhere.
