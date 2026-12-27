import { expect, test } from '@playwright/test'
import { act, answersSet, back, books, expectWeights, more, nutrition, open, openAdmin, pane, promptBox, promptSet, questions, readingSet, search, title, titles, way } from './helpers'

test.describe('opening it', () => {
  test('the page opens at /recommendations with no tabs, and is not in the sidebar', async ({ page }) => {
    await page.goto('/recommendations/index.html')
    await expect(page.getByRole('heading', { name: 'Recommendations', level: 1 })).toBeVisible()
    await expect(page.getByRole('tab')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Insights' }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Recommendations' })).toHaveCount(0)
  })

  test('it says what books do for you, and the two ways to find the next one', async ({ page }) => {
    await open(page, 'choose')
    await expect(page.getByText(/feel, act and think.*seeking.*guide you/)).toBeVisible()
    await expect(way(page, 'Guide me')).toHaveText('Guide me')
    await expect(way(page, 'Ask')).toHaveText('Ask')
  })

  test('the Admin page opens at /admin on Insights, and is not in the sidebar', async ({ page }) => {
    await page.goto('/admin/index.html')
    await expect(page.getByRole('heading', { name: 'Admin', level: 1 })).toBeVisible()
    await expect(page.getByRole('tab')).toHaveText(['Insights', 'Runs', 'Rules'])
    await expect(page.getByRole('tab', { name: 'Insights' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0)
  })

  test('Runs shows spending against the budget, and what each run cost', async ({ page }) => {
    await openAdmin(page, 'runs')
    const runs = page.getByRole('region', { name: 'Runs' })
    await expect(runs.getByText(/\$\d+\.\d+ of \$5\.00/)).toBeVisible()
    // Newest first.
    await expect(runs.getByRole('button')).toHaveText([
      /^Search for books.*Stopped early, cost is a maximum.*\$0\.0061$/,
      /^Search for books.*Courage, Action.*5,930 tokens.*AI took 24 s.*\$0\.0021$/,
      /^Search for books.*Something funny about getting older.*6,215 tokens.*\$0\.0023$/,
      /^Classify.*8 books.*9 requests.*54,300 tokens.*AI took 1 min 34 s.*\$0\.0186$/,
    ])
  })

  test('opening a search shows its summary, target, what the AI was sent, and every book found', async ({ page }) => {
    await openAdmin(page, 'runs')
    await page.getByRole('button', { name: /Courage, Action/ }).click()
    await expect(page.getByRole('region', { name: 'Summary' })).toContainText('You asked for courage')
    const target = page.getByRole('region', { name: 'Target' })
    for (const name of ['Recent reading', 'Reading target', 'Answers', 'Final target', 'Books shown'])
      await expect(target.getByRole('group', { name, exact: true })).toContainText(/Artist \d+%.*Warrior \d+%.*Philosopher \d+%/)
    const sent = page.getByRole('region', { name: 'Sent to the AI' })
    await expect(sent).toContainText('courage, confidence, assertiveness')
    await expect(sent).toContainText('Marilynne Robinson')
    const found = page.getByRole('region', { name: /^Books found/ })
    await expect(found).toContainText('The AI took 24 s, then finding and saving the books took 7 s')
    const books = found.getByRole('listitem')
    await expect(books).toHaveCount(15)
    await expect(books.getByText('Shown', { exact: true })).toHaveCount(5)
    for (const fact of ['From target', 'Score', 'Primary nutrient', 'Benefits', 'Rationale', 'Why this book'])
      await expect(books.first()).toContainText(fact)
  })

  test('opening a Classify shows each book’s classification, and a run with no output says so', async ({ page }) => {
    await openAdmin(page, 'runs')
    await page.getByRole('button', { name: /^Classify/ }).click()
    await expect(page.getByRole('region', { name: /^Books classified/ }).getByRole('listitem')).toHaveCount(8)
    await page.getByRole('button', { name: /Stopped early/ }).click()
    await expect(page.getByText(/no output saved/)).toBeVisible()
  })

  test('with no Read books, it says to mark some and links to the Library', async ({ page }) => {
    await open(page, 'empty')
    await expect(page.getByText(/mark .*read/i)).toBeVisible()
    await expect(page.getByRole('link', { name: /library/i })).toHaveAttribute('href', /#all$/)
    await expect(page.getByRole('button', { name: /classify|suggest/i })).toHaveCount(0)
  })
})

test.describe('reading nutrition', () => {
  test('unclassified books show how many will be classified, and no percentages', async ({ page }) => {
    await open(page, 'unclassified')
    await expect(page.getByRole('button', { name: /^Classify \d+ books?$/ })).toBeVisible()
    await openAdmin(page, 'unclassified')
    await expect(page.getByText(/no books classified/i)).toBeVisible()
    await expect(page.getByText(/\d+%/)).toHaveCount(0)
  })

  test('classifying shows progress', async ({ page }) => {
    await open(page, 'classifying')
    await expect(page.getByRole('progressbar')).toBeVisible()
    await expect(page.getByText(/\d+ of \d+/)).toBeVisible()
  })

  test('lifetime comes first, then years newest first, each totalling 100%', async ({ page }) => {
    await openAdmin(page, 'nutrition')
    const rows = nutrition(page).getByRole('button', { name: /^(Lifetime|\d{4})/ })
    await expect(rows).toHaveCount(5)
    const labels = (await rows.allInnerTexts()).map(text => text.match(/Lifetime|\d{4}/)?.[0])
    expect(labels).toEqual(['Lifetime', '2026', '2025', '2024', '2022'])
    for (const row of await rows.all()) await expectWeights(row)
  })

  test('lifetime counts the book with no year, and the years do not', async ({ page }) => {
    await openAdmin(page, 'nutrition')
    const row = (label: string) => nutrition(page).getByRole('button', { name: new RegExp('^' + label) })
    await expect(row('Lifetime')).toContainText('8 books')
    await expect(row('2026')).toContainText('3 books')
    await expect(row('2025')).toContainText('2 books')
    await expect(row('2024')).toContainText('1 book')
    await expect(row('2022')).toContainText('1 book')
  })

  test('it says one book was left out for having no match', async ({ page }) => {
    await openAdmin(page, 'nutrition')
    await expect(nutrition(page).getByText(/1 book.*Open Library/)).toBeVisible()
  })

  test('a year lists its books, and a book shows its weights, benefits and rationale', async ({ page }) => {
    await openAdmin(page, 'nutrition')
    await nutrition(page).getByRole('button', { name: /^2026/ }).click()
    const dialog = page.getByRole('dialog')
    const list = dialog.getByRole('list', { name: 'Books' })
    await expect(list.getByRole('listitem')).toHaveCount(3)
    await list.getByRole('button').first().click()
    await expectWeights(dialog.getByRole('group', { name: 'Archetype weights' }))
    const benefits = await dialog.getByRole('list', { name: 'Benefits' }).getByRole('listitem').count()
    expect(benefits).toBeGreaterThanOrEqual(3)
    expect(benefits).toBeLessThanOrEqual(6)
    await expect(dialog.getByRole('note', { name: 'Rationale' })).not.toBeEmpty()
  })

  test('in the demo library, Classify works from start to finish', async ({ page }) => {
    // Open Library is answered here, so the test needs no network. The demo has three Read books.
    const works = [
      ['OL1W', 'The Art of Learning', 'Josh Waitzkin'],
      ['OL2W', 'The Little Prince', 'Antoine de Saint-Exupéry'],
      ['OL3W', 'Man’s Search for Meaning', 'Viktor E. Frankl'],
    ]
    await page.route('https://openlibrary.org/**', route => route.fulfill({
      json: { docs: works.map(([id, title, author]) => ({ key: '/works/' + id, title, author_name: [author] })) },
    }))
    await page.route('https://covers.openlibrary.org/**', route => route.fulfill({ status: 404 }))
    await page.goto('/#recommendations')
    await expect(way(page, 'Ask')).toHaveCount(0)
    await page.getByRole('button', { name: 'Classify 3 books' }).click()
    await expect(way(page, 'Guide me')).toBeVisible()
    await page.goto('/#admin')
    const lifetime = nutrition(page).getByRole('button', { name: /^Lifetime/ })
    await expect(lifetime).toContainText('3 books')
    await expectWeights(lifetime)
    await page.reload()
    await expect(lifetime).toContainText('3 books')

    // Each visit to the page starts fresh.
    await page.goto('/#recommendations')
    await way(page, 'Ask').click()
    await promptBox(page).fill('Something funny')
    await pane(page, 'Ask').getByRole('button', { name: 'Close' }).click()
    await page.goto('/#home')
    await expect(way(page, 'Ask')).toHaveCount(0)
    await page.goto('/#recommendations')
    await expect(title(page)).toHaveText('Recommendations')
    await way(page, 'Ask').click()
    await expect(promptBox(page)).toHaveValue('')
  })
})

test.describe('suggestions', () => {
  test('while finding books, it says so and the percentages stay', async ({ page }) => {
    await open(page, 'suggesting')
    await expect(page.getByRole('status').filter({ hasText: /finding/i })).toBeVisible()
    await openAdmin(page, 'suggesting')
    await expect(nutrition(page).getByRole('button', { name: /^Lifetime/ })).toBeVisible()
  })

  test('a set has five books, each with benefits and a reason', async ({ page }) => {
    await open(page, 'suggestions')
    await expect(books(readingSet(page))).toHaveCount(5)
    for (const book of await books(readingSet(page)).all()) {
      await expect(book.getByRole('heading')).not.toBeEmpty()
      const benefits = await book.getByRole('list', { name: 'Benefits' }).getByRole('listitem').count()
      expect(benefits).toBeGreaterThanOrEqual(3)
      expect(benefits).toBeLessThanOrEqual(6)
      await expect(book.getByRole('note', { name: 'Why this book' })).not.toBeEmpty()
    }
  })

  test('why these books were chosen is said above them, and while they are being found', async ({ page }) => {
    const why = page.getByRole('note', { name: 'Why these books' })
    await open(page, 'suggesting')
    await expect(why).toContainText('keep going.')
    await expect(page.getByRole('status').filter({ hasText: /finding/i })).toBeVisible()
    for (const [state, set] of [['suggestions', readingSet], ['answered', answersSet], ['prompted', promptSet]] as const) {
      await open(page, state)
      await expect(books(set(page))).toHaveCount(5)
      await expect(why).not.toBeEmpty()
      expect((await why.boundingBox())!.y).toBeLessThan((await books(set(page)).first().boundingBox())!.y)
    }
  })

  test('a set shows no percentages', async ({ page }) => {
    await open(page, 'suggestions')
    await expect(books(readingSet(page))).toHaveCount(5)
    await expect(readingSet(page).getByText(/\d%|^Target$|^These five$/)).toHaveCount(0)
  })

  test('no suggestions show until a search, and one with nothing chosen uses your reading alone', async ({ page }) => {
    await open(page, 'nutrition')
    await expect(questions(page)).toBeVisible()
    await expect(page.getByRole('article')).toHaveCount(0)
    await search(page).click()
    await expect(books(readingSet(page))).toHaveCount(5)
    await expect(questions(page)).toHaveCount(0)
  })

  test('on a phone, Search for books is on screen without scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, 'nutrition')
    await expect(search(page)).toBeInViewport({ ratio: 1 })
  })

  test('one answer is enough to shape the set, which takes the place of the questions', async ({ page }) => {
    await open(page, 'nutrition')
    await questions(page).getByRole('button', { name: 'Courage', exact: true }).click()
    await search(page).click()
    await expect(books(answersSet(page))).toHaveCount(5)
    await expect(readingSet(page)).toHaveCount(0)
    await expect(questions(page)).toHaveCount(0)
  })

  test('every question is optional, takes several short answers, and each clears when tapped again', async ({ page }) => {
    await open(page, 'nutrition')
    const options = questions(page).locator('button[aria-pressed]')
    const chosen = questions(page).locator('button[aria-pressed="true"]')
    await expect(options).toHaveCount(29)
    for (const label of await options.allInnerTexts()) expect(label).toMatch(/^[\w-]+( \w+)?$/)
    await expect(chosen).toHaveCount(0)
    await options.filter({ hasText: /^Emotion$/ }).click()
    await options.filter({ hasText: 'Surprise' }).click()
    await expect(chosen).toHaveText(['Emotion', 'Surprise'])
    await options.filter({ hasText: /^Emotion$/ }).click()
    await expect(chosen).toHaveText(['Surprise'])
    await expect(search(page)).toBeEnabled()
    await expect(page.getByRole('button', { name: /skip|clear|submit/i })).toHaveCount(0)
  })

  test('Fiction or Nonfiction alone is enough, and is kept after going Back', async ({ page }) => {
    await open(page, 'nutrition')
    await questions(page).getByRole('button', { name: 'Nonfiction' }).click()
    await search(page).click()
    await expect(books(answersSet(page))).toHaveCount(5)
    await back(page).click()
    await way(page, 'Guide me').click()
    await expect(questions(page).getByRole('button', { name: 'Nonfiction' })).toHaveAttribute('aria-pressed', 'true')
    await expect(questions(page).getByRole('button', { name: 'Fiction', exact: true })).toHaveAttribute('aria-pressed', 'false')
  })

  test('after Back, Guide me shows the answers as they were', async ({ page }) => {
    await open(page, 'answered')
    await expect(books(answersSet(page))).toHaveCount(5)
    const before = await titles(answersSet(page))
    await back(page).click()
    await way(page, 'Guide me').click()
    await expect(questions(page).getByRole('button', { name: 'Courage', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('article')).toHaveCount(0)
    await search(page).click()
    await expect(books(answersSet(page))).toHaveCount(5)
    expect(await titles(answersSet(page))).toEqual(before)
  })
})

test.describe('the flow', () => {
  test('each way opens a pane, searching there shows the books, and Back returns to the start', async ({ page }) => {
    await open(page, 'choose')
    await expect(title(page)).toHaveText('Recommendations')
    await expect(questions(page)).toHaveCount(0)
    await expect(search(page)).toHaveCount(0)
    await expect(back(page)).toHaveCount(0)

    await way(page, 'Guide me').click()
    await expect(pane(page, 'Guide me')).toBeVisible()
    await search(page).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(books(readingSet(page))).toHaveCount(5)
    await expect(way(page, 'Ask')).toHaveCount(0)

    await back(page).click()
    await expect(way(page, 'Ask')).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('article')).toHaveCount(0)
  })

  test('closing a pane keeps what was entered, and sends nothing', async ({ page }) => {
    await open(page, 'choose')
    await way(page, 'Guide me').click()
    await questions(page).getByRole('button', { name: 'Courage', exact: true }).click()
    await pane(page, 'Guide me').getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('article')).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Ways to ask' })).toBeFocused()
    await way(page, 'Ask').click()
    await promptBox(page).fill('Something funny')
    await page.keyboard.press('Escape')
    await way(page, 'Ask').click()
    await expect(promptBox(page)).toHaveValue('Something funny')
    await page.keyboard.press('Escape')
    await way(page, 'Guide me').click()
    await expect(questions(page).locator('button[aria-pressed="true"]')).toHaveText(['Courage'])
  })

  test('on a phone each pane fills the screen, and the phone’s own back closes it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 600 })
    await open(page, 'choose')
    await way(page, 'Ask').click()
    await expect(title(page)).toHaveText('Ask')
    await expect(promptBox(page)).toBeInViewport({ ratio: 1 })
    await page.goBack()
    await expect(title(page)).toHaveText('Recommendations')
    await way(page, 'Guide me').click()
    await expect(title(page)).toHaveText('Guide me')
    await questions(page).getByRole('button', { name: 'Nonfiction' }).click()
    await search(page).click()
    await expect(books(answersSet(page))).toHaveCount(5)
    await expect(title(page)).toBeInViewport()
  })

  test('the books arrive at the top of the page, with focus on them', async ({ page }) => {
    await open(page, 'choose')
    await way(page, 'Guide me').press('Enter')
    await search(page).press('Enter')
    await expect(readingSet(page)).toBeFocused()
    await expect(title(page)).toBeInViewport()
  })
})

test.describe('asking in your own words', () => {
  test('a prompt gets five books, and after Back, Ask shows it as typed', async ({ page }) => {
    await open(page, 'choose')
    await way(page, 'Ask').click()
    await expect(pane(page, 'Ask')).toBeVisible()
    await expect(questions(page)).toHaveCount(0)
    await expect(search(page)).toBeDisabled()
    await promptBox(page).fill('Something funny about getting older')
    await search(page).click()
    await expect(books(promptSet(page))).toHaveCount(5)
    await back(page).click()
    await way(page, 'Ask').click()
    await expect(promptBox(page)).toHaveValue('Something funny about getting older')
  })

  test('going back and searching the other way shows each one’s own books again', async ({ page }) => {
    await open(page, 'prompted')
    await expect(books(promptSet(page))).toHaveCount(5)
    const prompted = await titles(promptSet(page))
    await back(page).click()
    await way(page, 'Guide me').click()
    await search(page).click()
    await expect(books(answersSet(page))).toHaveCount(5)
    await expect(promptSet(page)).toHaveCount(0)
    await back(page).click()
    await way(page, 'Ask').click()
    await search(page).click()
    await expect(books(promptSet(page))).toHaveCount(5)
    expect(await titles(promptSet(page))).toEqual(prompted)
  })
})

test.describe('actions', () => {
  for (const action of ['To Read', 'Reading']) {
    test(action + ' keeps the book in the list and shows its new status', async ({ page }) => {
      await open(page, 'suggestions')
      await expect(books(readingSet(page))).toHaveCount(5)
      const before = await titles(readingSet(page))
      const book = books(readingSet(page)).nth(1)
      await act(page, book, action)
      await expect(book.getByRole('button', { name: action + ', change status' })).toBeVisible()
      await expect(book.getByRole('button', { name: 'Not for me' })).toHaveCount(0)
      expect(await titles(readingSet(page))).toEqual(before)
    })
  }

  test('an added book can be moved to another list', async ({ page }) => {
    await open(page, 'suggestions')
    const book = books(readingSet(page)).nth(1)
    await act(page, book, 'To Read')
    await book.getByRole('button', { name: 'To Read, change status' }).click()
    await expect(page.getByRole('menuitem')).toHaveText(['Reading', 'Read'])
    await page.getByRole('menuitem', { name: 'Reading' }).click()
    await expect(book.getByRole('button', { name: 'Reading, change status' })).toBeVisible()
  })

  test('Not for me fades the book where it is, and nothing replaces it', async ({ page }) => {
    await open(page, 'suggestions')
    await expect(books(readingSet(page))).toHaveCount(5)
    const before = await titles(readingSet(page))
    const book = books(readingSet(page)).nth(1)
    const next = books(readingSet(page)).nth(2)
    const top = () => next.evaluate(element => element.getBoundingClientRect().top + scrollY)
    const at = await top()
    await act(page, book, 'Not for me')
    await expect(book.getByRole('button', { name: 'Undo' })).toBeVisible()
    await expect(book.getByRole('button', { name: /Add to library|Not for me/ })).toHaveCount(0)
    await expect(book.getByRole('note', { name: 'Why this book' })).toBeVisible()
    expect(await titles(readingSet(page))).toEqual(before)
    expect(await top()).toBe(at)
    // New books come only from Show more.
    await more(page).click()
    await expect(books(readingSet(page))).toHaveCount(10)
    expect((await titles(readingSet(page))).slice(0, 5)).toEqual(before)
  })

  test('Not for me asks why, and the reason is optional and can be changed', async ({ page }) => {
    await open(page, 'suggestions')
    const book = books(readingSet(page)).nth(0)
    await act(page, book, 'Not for me')
    await book.getByRole('button', { name: 'Why not this book?' }).click()
    await expect(page.getByRole('menuitemradio')).toHaveText(['Not this author', 'Not this subject', 'Not right now', 'Already know it'])
    await page.getByRole('menuitemradio', { name: 'Not this author' }).click()
    await book.getByRole('button', { name: 'Not this author, change reason' }).click()
    await page.getByRole('menuitemradio', { name: 'Not right now' }).click()
    await expect(book.getByRole('button', { name: 'Not right now, change reason' })).toBeVisible()
  })

  test('Read asks for a date and rating, and saves with both left as they are', async ({ page }) => {
    await open(page, 'suggestions')
    await expect(books(readingSet(page))).toHaveCount(5)
    const before = await titles(readingSet(page))
    const book = books(readingSet(page)).nth(1)
    await act(page, book, 'Read')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByRole('group', { name: 'Rating' }).getByRole('button', { pressed: true })).toHaveCount(0)
    await expect(dialog.getByRole('combobox', { name: 'Year' })).toHaveValue(String(new Date().getFullYear()))
    await dialog.getByRole('button', { name: 'Done' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(book.getByRole('button', { name: 'Read, change status' })).toBeVisible()
    expect(await titles(readingSet(page))).toEqual(before)
  })

  test('Show more at the end of the list adds five more, as often as you like', async ({ page }) => {
    await open(page, 'suggestions')
    await expect(books(readingSet(page))).toHaveCount(5)
    const before = await titles(readingSet(page))
    // The last one needs more than the first search found.
    for (const count of [10, 15, 20]) {
      await more(page).click()
      await expect(books(readingSet(page))).toHaveCount(count)
    }
    const after = await titles(readingSet(page))
    expect(after.slice(0, 5)).toEqual(before)
    expect(new Set(after).size).toBe(20)
    await expect(more(page)).toBeEnabled()
  })

  test('Undo after Not for me brings the book back', async ({ page }) => {
    await open(page, 'suggestions')
    await expect(books(readingSet(page))).toHaveCount(5)
    const before = await titles(readingSet(page))
    await act(page, books(readingSet(page)).nth(1), 'Not for me')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(books(readingSet(page)).nth(1).getByRole('button', { name: 'Not for me' })).toBeVisible()
    expect(await titles(readingSet(page))).toEqual(before)
  })

  test('while a missing book is being found, the other four stay', async ({ page }) => {
    await open(page, 'replacing')
    await expect(books(readingSet(page))).toHaveCount(4)
    await expect(readingSet(page).getByRole('status').filter({ hasText: /finding another/i })).toBeVisible()
  })
})

test.describe("when something's wrong", () => {
  test('an error says what happened, offers Try again and keeps the percentages', async ({ page }) => {
    await open(page, 'error')
    await expect(page.getByRole('alert')).not.toBeEmpty()
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
    await openAdmin(page, 'error')
    await expect(nutrition(page).getByRole('button', { name: /^Lifetime/ })).toBeVisible()
  })

  test('with no AI server, it says so, offers no AI buttons and keeps the percentages', async ({ page }) => {
    await open(page, 'unavailable')
    await expect(page.getByText(/npm run dev/)).toBeVisible()
    const aiButtons = page.getByRole('button', { name: /^(Classify|Suggest|Search)/ })
    await expect(aiButtons).toHaveCount(0)
    await openAdmin(page, 'unavailable')
    await expect(nutrition(page).getByRole('button', { name: /^Lifetime/ })).toBeVisible()
    await expect(aiButtons).toHaveCount(0)
  })
})
