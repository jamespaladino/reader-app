import { expect, test } from '@playwright/test'
import { act, answersSet, books, expectReplaced, expectWeights, nutrition, open, readingSet, titles } from './helpers'

test.describe('opening it', () => {
  test('the page opens at /suggestions and is not in the sidebar', async ({ page }) => {
    await page.goto('/suggestions/index.html')
    await expect(page.getByRole('heading', { name: 'Suggestions', level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Insights' }).first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Suggestions' })).toHaveCount(0)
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
    await expect(nutrition(page).getByText(/\d+%/)).toHaveCount(0)
  })

  test('classifying shows progress', async ({ page }) => {
    await open(page, 'classifying')
    await expect(page.getByRole('progressbar')).toBeVisible()
    await expect(page.getByText(/\d+ of \d+/)).toBeVisible()
  })

  test('lifetime comes first, then years newest first, each totalling 100%', async ({ page }) => {
    await open(page, 'nutrition')
    const rows = nutrition(page).getByRole('button', { name: /^(Lifetime|\d{4})/ })
    await expect(rows).toHaveCount(5)
    const labels = (await rows.allInnerTexts()).map(text => text.match(/Lifetime|\d{4}/)?.[0])
    expect(labels).toEqual(['Lifetime', '2026', '2025', '2024', '2022'])
    for (const row of await rows.all()) await expectWeights(row)
  })

  test('lifetime counts the book with no year, and the years do not', async ({ page }) => {
    await open(page, 'nutrition')
    const row = (label: string) => nutrition(page).getByRole('button', { name: new RegExp('^' + label) })
    await expect(row('Lifetime')).toContainText('8 books')
    await expect(row('2026')).toContainText('3 books')
    await expect(row('2025')).toContainText('2 books')
    await expect(row('2024')).toContainText('1 book')
    await expect(row('2022')).toContainText('1 book')
  })

  test('it says one book was left out for having no match', async ({ page }) => {
    await open(page, 'nutrition')
    await expect(nutrition(page).getByText(/1 book.*Open Library/)).toBeVisible()
  })

  test('a year lists its books, and a book shows its weights, benefits and rationale', async ({ page }) => {
    await open(page, 'nutrition')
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
    const lifetime = nutrition(page).getByRole('button', { name: /^Lifetime/ })
    await expect(lifetime).toContainText('3 books')
    await expectWeights(lifetime)
    await page.reload()
    await expect(lifetime).toContainText('3 books')
  })
})

test.describe('suggestions', () => {
  test('while finding books, it says so and the percentages stay', async ({ page }) => {
    await open(page, 'suggesting')
    await expect(page.getByRole('status').filter({ hasText: /finding/i })).toBeVisible()
    await expect(nutrition(page).getByRole('button', { name: /^Lifetime/ })).toBeVisible()
  })

  test('a set has five books, each with weights, benefits and a reason', async ({ page }) => {
    await open(page, 'suggestions')
    await expect(books(readingSet(page))).toHaveCount(5)
    for (const book of await books(readingSet(page)).all()) {
      await expect(book.getByRole('heading')).not.toBeEmpty()
      await expectWeights(book.getByRole('group', { name: 'Archetype weights' }))
      const benefits = await book.getByRole('list', { name: 'Benefits' }).getByRole('listitem').count()
      expect(benefits).toBeGreaterThanOrEqual(3)
      expect(benefits).toBeLessThanOrEqual(6)
      await expect(book.getByRole('note', { name: 'Why this book' })).not.toBeEmpty()
    }
  })

  test('a set shows its target and what the five add up to', async ({ page }) => {
    await open(page, 'suggestions')
    await expectWeights(readingSet(page).getByRole('group', { name: 'Target' }))
    await expectWeights(readingSet(page).getByRole('group', { name: 'These five' }))
  })

  test('there is no second set until a question is answered, and one answer is enough', async ({ page }) => {
    await open(page, 'suggestions')
    await expect(answersSet(page)).toHaveCount(0)
    const suggest = page.getByRole('button', { name: 'Suggest with my answers' })
    await expect(suggest).toBeDisabled()
    await page.getByRole('radio', { name: 'Courage and confidence' }).click()
    await suggest.click()
    await expect(books(answersSet(page))).toHaveCount(5)
  })

  test('all four questions can be left blank or cleared', async ({ page }) => {
    await open(page, 'suggestions')
    const questions = page.getByRole('region', { name: 'Questions' })
    await expect(questions.getByRole('radio')).toHaveCount(19)
    await expect(questions.getByRole('radio', { checked: true })).toHaveCount(0)
    await questions.getByRole('radio', { name: 'To be moved' }).click()
    await expect(questions.getByRole('radio', { checked: true })).toHaveCount(1)
    await questions.getByRole('button', { name: 'Clear answers' }).click()
    await expect(questions.getByRole('radio', { checked: true })).toHaveCount(0)
  })

  test('two sets show side by side with how they differ, and share no book', async ({ page }) => {
    await open(page, 'compared')
    await expect(books(readingSet(page))).toHaveCount(5)
    await expect(books(answersSet(page))).toHaveCount(5)
    const [left, right] = [await readingSet(page).boundingBox(), await answersSet(page).boundingBox()]
    expect(right!.x).toBeGreaterThanOrEqual(left!.x + left!.width)
    await expect(page.getByRole('note', { name: 'How they differ' })).not.toBeEmpty()
    const all = [...await titles(readingSet(page)), ...await titles(answersSet(page))]
    expect(new Set(all).size).toBe(10)
  })

  test('on a phone, the two sets are in tabs', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await open(page, 'compared')
    await page.getByRole('tab', { name: 'From your reading' }).click()
    await expect(books(page.getByRole('tabpanel'))).toHaveCount(5)
    const first = await titles(page.getByRole('tabpanel'))
    await page.getByRole('tab', { name: 'With your answers' }).click()
    await expect(books(page.getByRole('tabpanel'))).toHaveCount(5)
    expect(await titles(page.getByRole('tabpanel'))).not.toEqual(first)
  })
})

test.describe('actions', () => {
  for (const action of ['Add to To Read', 'Not interested', 'Suggest another']) {
    test(action + ' replaces that book only', async ({ page }) => {
      await open(page, 'suggestions')
      await expect(books(readingSet(page))).toHaveCount(5)
      const before = await titles(readingSet(page))
      await act(page, books(readingSet(page)).nth(1), action)
      await expectReplaced(readingSet(page), before, 1)
    })
  }

  test('Already read asks for a rating and year, and saves with both left blank', async ({ page }) => {
    await open(page, 'suggestions')
    await expect(books(readingSet(page))).toHaveCount(5)
    const before = await titles(readingSet(page))
    await act(page, books(readingSet(page)).nth(1), 'Already read')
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
    await expect(nutrition(page).getByRole('button', { name: /^Lifetime/ })).toBeVisible()
  })

  test('with no AI server, it says so, offers no AI buttons and keeps the percentages', async ({ page }) => {
    await open(page, 'unavailable')
    await expect(page.getByText(/npm run dev/)).toBeVisible()
    await expect(page.getByRole('button', { name: /^(Classify|Suggest)/ })).toHaveCount(0)
    await expect(nutrition(page).getByRole('button', { name: /^Lifetime/ })).toBeVisible()
  })
})
