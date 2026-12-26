import { expect, test, type Page } from '@playwright/test'
import { demoEntries } from '../../src/demo'
import { defaults, type Entry } from '../../src/library'
import { mockCandidates } from '../../server/suggestions-mock'
import { pane, promptBox, questions, search as searchForBooks } from './helpers'

// The demo library (src/demo.ts), mock AI answers, and Open Library's answers made up here, so nothing leaves this computer.
type Doc = { key: string; title: string; author_name: string[] }
const demo: [string, string][] = [['The Creative Act', 'Rick Rubin'], ['The Art of Learning', 'Josh Waitzkin'], ['The Little Prince', 'Antoine de Saint-Exupéry'],
  ['Walden', 'Henry David Thoreau'], ['Man’s Search for Meaning', 'Viktor E. Frankl'], ['The Odyssey', 'Homer'], ['Letters to a Young Poet', 'Rainer Maria Rilke'], ['The Republic', 'Plato']]
const others: [string, string][] = [['The Art of War', 'Sun Tzu'], ['The Art of Loving', 'Erich Fromm']]
const docs = (books: [string, string][], from: number): Doc[] => books.map(([title, author], index) => ({ key: `/works/OL${from + index}W`, title, author_name: [author] }))
const everything = [...docs(demo, 1), ...docs(others, 101), ...docs(mockCandidates.map(book => [book.title, book.author]), 201)]

const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
function answer(url: string) {
  const query = new URL(url).searchParams.get('q') ?? ''
  // Several books at once are asked for as title:"…" clauses, or by ISBN.
  if (query.includes('title:')) return everything.filter(doc => query.toLowerCase().includes(doc.title.toLowerCase().split(':')[0]))
  if (query.includes('isbn:')) return everything.slice(0, demo.length)
  return everything.filter(doc => words(doc.title + ' ' + doc.author_name).includes(words(query)))
}

// `entries` replaces the demo's eight books. Returns the AI requests made, by path.
async function start(page: Page, { hash = '#search', entries, note }: { hash?: string; entries?: Entry[]; note?: string } = {}) {
  const asked: string[] = []
  page.on('request', request => { if (request.method() === 'POST') asked.push(new URL(request.url()).pathname) })
  await page.route('https://covers.openlibrary.org/**', route => route.fulfill({ status: 404 }))
  await page.route('https://openlibrary.org/**', route => {
    const url = route.request().url()
    return route.fulfill({ json: url.includes('/search.json') ? { docs: answer(url) } : {} })
  })
  await page.route('https://www.googleapis.com/**', route => route.fulfill({ json: {} }))
  await page.addInitScript(({ library, notes }) => {
    if (library && !localStorage.getItem('holster-library-v1')) localStorage.setItem('holster-library-v1', library)
    if (notes) localStorage.setItem('holster-highlights-v1:demo', notes)
  }, { library: entries && JSON.stringify({ entries, preferences: defaults }), notes: note && JSON.stringify([
    { id: 'note', entry_id: 'demo-3', text: note, page: 12, created_at: '2026-01-01T12:00:00Z', updated_at: '2026-01-01T12:00:00Z' }]) })
  await page.goto('/' + hash)
  return asked
}

const box = (page: Page) => page.getByRole('combobox', { name: 'Search' })
const section = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const results = (page: Page, name: string) => page.getByRole('group', { name, exact: true })
const row = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const sections = (page: Page) => page.locator('main, .main-content').first().getByRole('region').getByRole('heading', { level: 2 })
const covers = (page: Page, name: string) => section(page, name).getByRole('link')
const phone = { width: 390, height: 844 }

test.describe('opening it', () => {
  test('it is in the sidebar on computers and the bottom bar on phones', async ({ page }) => {
    await start(page, { hash: '#home' })
    await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'Search' }).click()
    await expect(page.getByRole('heading', { name: 'Search', level: 1 })).toBeVisible()
    await page.setViewportSize(phone)
    await page.goto('/#home')
    await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('link', { name: 'Search' }).click()
    await expect(page.getByRole('heading', { name: 'Search', level: 1 })).toBeVisible()
  })

  test('⌘K opens it with the cursor in the box, also when it is already open', async ({ page }) => {
    await start(page, { hash: '#all' })
    await expect(page.getByRole('heading', { name: 'Library', level: 1 })).toBeVisible()
    await page.keyboard.press('ControlOrMeta+k')
    await expect(box(page)).toBeFocused()
    await box(page).blur()
    await page.keyboard.press('ControlOrMeta+k')
    await expect(box(page)).toBeFocused()
  })

  test('Recent, Find your next book and Your library show in that order, with no book twice', async ({ page }) => {
    await start(page)
    await expect(sections(page)).toHaveText(['Find your next book', 'Your library'])
    await expect(covers(page, 'Your library')).toHaveCount(8)
    await section(page, 'Your library').getByRole('link', { name: 'Walden' }).click()
    await expect(page.getByRole('heading', { name: 'Walden' }).first()).toBeVisible()
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(sections(page)).toHaveText(['Recent', 'Find your next book', 'Your library'])
    await expect(covers(page, 'Recent')).toHaveCount(1)
    await expect(covers(page, 'Your library')).toHaveCount(7)
    await expect(section(page, 'Your library').getByRole('link', { name: 'Walden' })).toHaveCount(0)
  })

  test('with no books there is only the box, and with none Read there is no Guide me or Ask', async ({ page, context }) => {
    await start(page, { entries: [] })
    await expect(box(page)).toBeVisible()
    await expect(sections(page)).toHaveCount(0)
    const other = await context.browser()!.newPage({ baseURL: new URL(page.url()).origin })
    await start(other, { entries: demoEntries().filter(entry => entry.status !== 'finished') })
    await expect(covers(other, 'Your library')).toHaveCount(5)
    await expect(row(other, 'Guide me')).toHaveCount(0)
    await expect(row(other, 'Ask')).toHaveCount(0)
    await other.close()
  })

  test('opening it sends nothing to the AI', async ({ page }) => {
    const asked = await start(page)
    await expect(covers(page, 'Your library')).toHaveCount(8)
    await page.waitForTimeout(500)
    expect(asked).toEqual([])
  })
})

test.describe('typing', () => {
  test('your books and notes come first, then books you do not have', async ({ page }) => {
    await start(page, { note: 'The art of paying attention' })
    await box(page).fill('the art of')
    await expect(results(page, 'More books').getByRole('option')).toHaveCount(2)
    await expect(results(page, 'Your library').getByRole('option')).toContainText(['The Art of Learning', 'Walden'])
    await expect(results(page, 'More books')).not.toContainText('The Art of Learning')
    const tops = await Promise.all(['Your library', 'More books'].map(async name => (await results(page, name).boundingBox())!.y))
    expect(tops).toEqual([...tops].sort((a, b) => a - b))
  })

  test('adding a book leaves it in place with its status', async ({ page }) => {
    await start(page)
    await box(page).fill('the art of')
    const more = results(page, 'More books').getByRole('option')
    await expect(more).toHaveCount(2)
    await expect(more.first()).toContainText('Add to library')
    await more.first().click()
    await expect(page.getByRole('dialog')).toContainText('The Art of War')
    await page.getByRole('button', { name: 'Add to library', exact: true }).click()
    await expect(more.first()).toContainText('The Art of War')
    await expect(more.first()).toContainText('To Read')
    await expect(more).toHaveCount(2)
    await expect(results(page, 'Your library')).not.toContainText('The Art of War')
  })

  test('Enter opens the first match, and Back shows the same search', async ({ page }) => {
    await start(page)
    await box(page).fill('odyssey')
    await expect(results(page, 'Your library').getByRole('option')).toHaveCount(1)
    await box(page).press('Enter')
    await expect(page).toHaveURL(/#book\//)
    await page.goBack()
    await expect(box(page)).toHaveValue('odyssey')
    await expect(results(page, 'Your library').getByRole('option')).toContainText(['The Odyssey'])
  })

  test('Enter opens the first match while typing narrows it down', async ({ page }) => {
    await start(page)
    await box(page).pressSequentially('the r', { delay: 60 })
    await expect(results(page, 'Your library').getByRole('option').first()).toContainText('The Republic')
    await expect(results(page, 'Your library').getByRole('option').first()).toHaveAttribute('aria-selected', 'true')
    await box(page).press('Enter')
    await expect(page.getByRole('heading', { name: 'The Republic' }).first()).toBeVisible()
  })

  test('Back from a book returns to the same place', async ({ page }) => {
    const [book] = demoEntries()
    await page.addInitScript(() => localStorage.setItem('holster-recent-books-v1:demo', JSON.stringify(['b0'])))
    await start(page, { entries: Array.from({ length: 60 }, (_, i) => ({ ...book, id: 'b' + i, book_id: 'b' + i, book: { ...book.book, id: 'b' + i, title: 'Book ' + i, isbn: null } })) })
    await section(page, 'Your library').getByRole('link', { name: 'Book 57' }).click()
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(section(page, 'Your library').getByRole('link', { name: 'Book 55' })).toBeInViewport()
  })

  test('when Open Library fails, your own results stay and Try again works', async ({ page }) => {
    await start(page)
    let down = true
    await page.route('https://openlibrary.org/**', route => down ? route.abort() : route.fallback())
    await box(page).fill('the art of')
    await expect(page.getByRole('alert')).toContainText('Open Library', { timeout: 15_000 })
    await expect(results(page, 'Your library')).toContainText('The Art of Learning')
    down = false
    await page.getByRole('button', { name: 'Try again' }).press('Enter')
    await expect(results(page, 'More books').getByRole('option')).toHaveCount(2)
  })

  test('with no matches it says what to try', async ({ page }) => {
    await start(page)
    await box(page).fill('zzzz')
    await expect(page.getByText('Try another title, author or ISBN.')).toBeVisible()
  })

  test('Escape on computers and Cancel on phones bring the sections back', async ({ page }) => {
    await start(page)
    await box(page).fill('walden')
    await expect(sections(page)).toHaveCount(0)
    await box(page).press('Escape')
    await expect(box(page)).toHaveValue('')
    await expect(covers(page, 'Your library')).toHaveCount(8)
    await page.setViewportSize(phone)
    await box(page).fill('walden')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(box(page)).toHaveValue('')
    await expect(covers(page, 'Your library')).toHaveCount(8)
  })
})

test.describe('finding the next book', () => {
  test('each way opens its pane, and closing it keeps what was entered', async ({ page }) => {
    await start(page)
    await row(page, 'Ask').click()
    await promptBox(page).fill('Something funny')
    await pane(page, 'Ask').getByRole('button', { name: 'Close' }).click()
    await row(page, 'Guide me').click()
    const option = questions(page).getByRole('button').first()
    await option.click()
    await page.getByRole('button', { name: 'Cancel' }).click()
    await expect(questions(page)).toHaveCount(0)
    await row(page, 'Guide me').click()
    await expect(option).toHaveAttribute('data-state', 'on')
    await page.getByRole('button', { name: 'Cancel' }).click()
    await row(page, 'Ask').click()
    await expect(promptBox(page)).toHaveValue('Something funny')
  })

  test('unclassified books are classified first, then five books show, and Back returns to Search', async ({ page }) => {
    const asked = await start(page)
    let release = () => {}
    const held = new Promise<void>(resolve => { release = resolve })
    await page.route('**/api/companion/**', async route => { if (route.request().method() === 'POST') await held; await route.fallback() })
    await row(page, 'Guide me').click()
    await expect(questions(page)).toBeVisible()
    expect(asked).toEqual([])
    await searchForBooks(page).click()
    await expect(page.getByRole('heading', { name: 'Recommendations', level: 1 })).toBeVisible()
    await expect(page.getByRole('progressbar', { name: 'Classifying books' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Classify/ })).toHaveCount(0)
    release()
    await expect(page.getByRole('article')).toHaveCount(5, { timeout: 30_000 })
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Search', level: 1 })).toBeVisible()
    await expect(row(page, 'Ask')).toBeVisible()
  })

  test('the phone’s back gesture and Search itself return from the books to Search', async ({ page }) => {
    await page.setViewportSize(phone)
    await start(page, { hash: '#home' })
    const bar = page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('link', { name: 'Search' })
    const heading = (name: string) => page.getByRole('heading', { name, level: 1 })
    await bar.click()
    await row(page, 'Guide me').click()
    await searchForBooks(page).click()
    await expect(page.getByRole('article')).toHaveCount(5, { timeout: 30_000 })
    await page.goBack()
    await expect(heading('Search')).toBeVisible()
    await expect(questions(page)).toHaveCount(0)
    await row(page, 'Guide me').click()
    await searchForBooks(page).click()
    await expect(heading('Recommendations')).toBeVisible()
    await bar.click()
    await expect(heading('Search')).toBeVisible()
    await page.goBack()
    await expect(heading('Search')).toBeVisible()
  })

  test('a search that fails after going back leaves Search as it is', async ({ page }) => {
    await start(page)
    let fail = () => {}
    const held = new Promise<void>(resolve => { fail = resolve })
    await page.route('**/api/companion/suggest**', async route => { await held; await route.fulfill({ status: 500, json: { error: 'It broke.' } }) })
    await row(page, 'Ask').click()
    await promptBox(page).fill('Something about courage')
    const sent = page.waitForRequest('**/api/companion/suggest**')
    await searchForBooks(page).click()
    await sent
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await box(page).fill('walden')
    const failed = page.waitForResponse('**/api/companion/suggest**')
    fail()
    await failed
    await page.waitForTimeout(300)
    await expect(box(page)).toHaveValue('walden')
    await expect(page.getByText('It broke.')).toHaveCount(0)
  })

  test('if it fails, Try again carries on without classifying the same books twice', async ({ page }) => {
    const asked = await start(page)
    let down = true
    await page.route('**/api/companion/suggest**', route => down ? route.fulfill({ status: 500, json: { error: 'It broke. Try again.' } }) : route.fallback())
    await row(page, 'Ask').click()
    await promptBox(page).fill('Something about courage')
    await searchForBooks(page).click()
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 15_000 })
    const classified = () => asked.filter(path => path.includes('classify')).length
    expect(classified()).toBe(1)
    down = false
    await page.getByRole('button', { name: 'Try again' }).click()
    await expect(page.getByRole('article')).toHaveCount(5, { timeout: 30_000 })
    expect(classified()).toBe(1)
  })

  test('with no AI, the pane says so', async ({ page }) => {
    let answered = () => {}
    const held = new Promise<void>(resolve => { answered = resolve })
    await page.route('**/api/companion/status', async route => { await held; await route.fulfill({ json: { available: false, message: 'The AI is off.' } }) })
    await page.setViewportSize(phone)
    await start(page)
    // Also when that's only known once a pane is open.
    await row(page, 'Ask').click()
    await promptBox(page).fill('Something funny')
    answered()
    await expect(page.getByText('The AI is off.')).toBeVisible()
    await page.getByRole('button', { name: 'Close' }).click()
    await page.setViewportSize({ width: 1280, height: 800 })
    for (const name of ['Guide me', 'Ask'] as const) {
      await row(page, name).click()
      await expect(pane(page, name)).toContainText('The AI is off.')
      await pane(page, name).getByRole('button', { name: 'Close' }).click()
      await expect(row(page, name)).toBeFocused()
    }
  })
})

test('on phones nothing scrolls sideways except Recent', async ({ page }) => {
  await page.setViewportSize(phone)
  await page.addInitScript(() => localStorage.setItem('holster-recent-books-v1:demo', JSON.stringify([0, 1, 2, 3, 4].map(id => 'demo-' + id))))
  await start(page)
  await expect(covers(page, 'Recent')).toHaveCount(5)
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(await wide()).toBeLessThanOrEqual(0)
  expect(await section(page, 'Recent').getByRole('list').evaluate(list => list.scrollWidth > list.clientWidth)).toBe(true)
  await box(page).fill('the art of')
  await expect(results(page, 'More books').getByRole('option')).toHaveCount(2)
  expect(await wide()).toBeLessThanOrEqual(0)
})
