import { expect, test } from '@playwright/test'
import { act, answersSet, books, expectReplaced, expectWeights, insightsTab, nutrition, open, questions, readingSet, search, suggestionsTab, titles } from './helpers'

test.describe('opening it', () => {
  test('the page opens at /suggestions and is not in the sidebar', async ({ page }) => {
    await page.goto('/suggestions/index.html')
    await expect(page.getByRole('heading', { name: 'Suggestions', level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Insights' }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Suggestions' })).toHaveCount(0)
  })

  test('it says what the Artist, Warrior and Philosopher are', async ({ page }) => {
    await open(page, 'nutrition')
    // The percentage rows name them too, so this skips anything with a number.
    await expect(page.getByText(/^[^%]*Artist[^%]*Warrior[^%]*Philosopher[^%]*$/)).toBeVisible()
  })

  test('it opens on Suggestions, with reading nutrition in the Insights tab', async ({ page }) => {
    await open(page, 'nutrition')
    await expect(suggestionsTab(page)).toHaveAttribute('aria-selected', 'true')
    await expect(questions(page)).toBeVisible()
    await expect(nutrition(page)).toHaveCount(0)
    await insightsTab(page).click()
    await expect(nutrition(page)).toBeVisible()
    await expect(questions(page)).toHaveCount(0)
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
    await insightsTab(page).click()
    await expect(page.getByText(/no books classified/i)).toBeVisible()
    await expect(page.getByText(/\d+%/)).toHaveCount(0)
  })

  test('classifying shows progress', async ({ page }) => {
    await open(page, 'classifying')
    await expect(page.getByRole('progressbar')).toBeVisible()
    await expect(page.getByText(/\d+ of \d+/)).toBeVisible()
  })

  test('lifetime comes first, then years newest first, each totalling 100%', async ({ page }) => {
    await open(page, 'nutrition')
    await insightsTab(page).click()
    const rows = nutrition(page).getByRole('button', { name: /^(Lifetime|\d{4})/ })
    await expect(rows).toHaveCount(5)
    const labels = (await rows.allInnerTexts()).map(text => text.match(/Lifetime|\d{4}/)?.[0])
    expect(labels).toEqual(['Lifetime', '2026', '2025', '2024', '2022'])
    for (const row of await rows.all()) await expectWeights(row)
  })

  test('lifetime counts the book with no year, and the years do not', async ({ page }) => {
    await open(page, 'nutrition')
    await insightsTab(page).click()
    const row = (label: string) => nutrition(page).getByRole('button', { name: new RegExp('^' + label) })
    await expect(row('Lifetime')).toContainText('8 books')
    await expect(row('2026')).toContainText('3 books')
    await expect(row('2025')).toContainText('2 books')
    await expect(row('2024')).toContainText('1 book')
    await expect(row('2022')).toContainText('1 book')
  })

  test('it says one book was left out for having no match', async ({ page }) => {
    await open(page, 'nutrition')
    await insightsTab(page).click()
    await expect(nutrition(page).getByText(/1 book.*Open Library/)).toBeVisible()
  })

  test('a year lists its books, and a book shows its weights, benefits and rationale', async ({ page }) => {
    await open(page, 'nutrition')
    await insightsTab(page).click()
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
    await page.goto('/#suggestions')
    await page.getByRole('button', { name: 'Classify 3 books' }).click()
    await expect(questions(page)).toBeVisible()
    await insightsTab(page).click()
    const lifetime = nutrition(page).getByRole('button', { name: /^Lifetime/ })
    await expect(lifetime).toContainText('3 books')
    await expectWeights(lifetime)
    await page.reload()
    await insightsTab(page).click()
    await expect(lifetime).toContainText('3 books')
  })
})

test.describe('suggestions', () => {
  test('while finding books, it says so and the percentages stay', async ({ page }) => {
    await open(page, 'suggesting')
    await expect(page.getByRole('status').filter({ hasText: /finding/i })).toBeVisible()
    await insightsTab(page).click()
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
    await page.getByRole('radio', { name: 'Courage and confidence' }).click()
    await search(page).click()
    await expect(books(answersSet(page))).toHaveCount(5)
    await expect(readingSet(page)).toHaveCount(0)
    await expect(questions(page)).toHaveCount(0)
  })

  test('every question is optional, takes one answer, and clears when tapped again', async ({ page }) => {
    await open(page, 'nutrition')
    const options = questions(page).getByRole('radio')
    const chosen = questions(page).getByRole('radio', { checked: true })
    await expect(options).toHaveCount(21)
    await expect(chosen).toHaveCount(0)
    await options.filter({ hasText: 'To be moved' }).click()
    await options.filter({ hasText: 'Surprise me' }).click()
    await expect(chosen).toHaveText(['Surprise me'])
    await options.filter({ hasText: 'Surprise me' }).click()
    await expect(chosen).toHaveCount(0)
    await expect(search(page)).toBeEnabled()
    await expect(page.getByRole('button', { name: /skip|clear|submit/i })).toHaveCount(0)
  })

  test('Fiction or Nonfiction alone is enough, and is kept after going Back', async ({ page }) => {
    await open(page, 'nutrition')
    await page.getByRole('radio', { name: 'Nonfiction' }).click()
    await search(page).click()
    await expect(books(answersSet(page))).toHaveCount(5)
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(page.getByRole('radio', { name: 'Nonfiction' })).toBeChecked()
    await expect(page.getByRole('radio', { name: 'Fiction', exact: true })).not.toBeChecked()
  })

  test('Back returns to the questions with the answers kept', async ({ page }) => {
    await open(page, 'answered')
    await expect(books(answersSet(page))).toHaveCount(5)
    const before = await titles(answersSet(page))
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(page.getByRole('radio', { name: 'Courage and confidence' })).toBeChecked()
    await expect(page.getByRole('article')).toHaveCount(0)
    await search(page).click()
    await expect(books(answersSet(page))).toHaveCount(5)
    expect(await titles(answersSet(page))).toEqual(before)
  })
})

test.describe('actions', () => {
  for (const action of ['To Read', 'Reading', 'Not interested']) {
    test(action + ' replaces that book only', async ({ page }) => {
      await open(page, 'suggestions')
      await expect(books(readingSet(page))).toHaveCount(5)
      const before = await titles(readingSet(page))
      await act(page, books(readingSet(page)).nth(1), action)
      await expectReplaced(readingSet(page), before, 1)
    })
  }

  test('Read asks for a rating and year, and saves with both left blank', async ({ page }) => {
    await open(page, 'suggestions')
    await expect(books(readingSet(page))).toHaveCount(5)
    const before = await titles(readingSet(page))
    await act(page, books(readingSet(page)).nth(1), 'Read')
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText('Rating', { exact: true })).toBeVisible()
    await expect(dialog.getByRole('spinbutton', { name: 'Completion year' })).toHaveValue('')
    await dialog.getByRole('button', { name: 'Add to library' }).click()
    await expect(dialog).toHaveCount(0)
    await expectReplaced(readingSet(page), before, 1)
  })

  test('Undo after Not interested brings the book back', async ({ page }) => {
    await open(page, 'suggestions')
    await expect(books(readingSet(page))).toHaveCount(5)
    const before = await titles(readingSet(page))
    await act(page, books(readingSet(page)).nth(1), 'Not interested')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(books(readingSet(page)).nth(1).getByRole('heading')).toHaveText(before[1])
    expect(await titles(readingSet(page))).toEqual(before)
  })

  test('while a replacement is being found, the other four stay', async ({ page }) => {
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
    await insightsTab(page).click()
    await expect(nutrition(page).getByRole('button', { name: /^Lifetime/ })).toBeVisible()
  })

  test('with no AI server, it says so, offers no AI buttons and keeps the percentages', async ({ page }) => {
    await open(page, 'unavailable')
    await expect(page.getByText(/npm run dev/)).toBeVisible()
    const aiButtons = page.getByRole('button', { name: /^(Classify|Suggest|Search)/ })
    await expect(aiButtons).toHaveCount(0)
    await insightsTab(page).click()
    await expect(nutrition(page).getByRole('button', { name: /^Lifetime/ })).toBeVisible()
    await expect(aiButtons).toHaveCount(0)
  })
})
