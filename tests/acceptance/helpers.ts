import { expect, type Locator, type Page } from '@playwright/test'

export type State = 'empty' | 'unclassified' | 'classifying' | 'nutrition' | 'suggesting' | 'suggestions' | 'answered'
  | 'replacing' | 'error' | 'unavailable'

export const open = (page: Page, state: State) => page.goto('/preview.html?screen=suggestions&state=' + state)

export const nutrition = (page: Page) => page.getByRole('region', { name: 'Reading nutrition' })
export const suggestionsTab = (page: Page) => page.getByRole('tab', { name: 'Suggestions' })
export const insightsTab = (page: Page) => page.getByRole('tab', { name: 'Insights' })
export const readingSet = (page: Page) => page.getByRole('region', { name: 'From your reading' })
export const answersSet = (page: Page) => page.getByRole('region', { name: 'With your answers' })
export const books = (set: Locator) => set.getByRole('article')
export const titles = (set: Locator) => books(set).getByRole('heading').allInnerTexts()

// Three percentages, shown as whole numbers, that total 100.
export async function expectWeights(within: Locator) {
  await expect(within).toBeVisible()
  const text = await within.innerText()
  const weights = [...text.matchAll(/(\d+)%/g)].map(match => Number(match[1]))
  expect(weights).toHaveLength(3)
  expect(weights.reduce((sum, weight) => sum + weight, 0)).toBe(100)
}

export const search = (page: Page) => page.getByRole('button', { name: 'Search for books' })
export const questions = (page: Page) => page.getByRole('region', { name: 'Questions' })

// Not interested is a button. To Read, Reading and Read are in the Add to library menu.
export async function act(page: Page, book: Locator, name: string) {
  if (name === 'Not interested') return book.getByRole('button', { name }).click()
  await book.getByRole('button', { name: 'Add to library' }).click()
  await page.getByRole('menuitem', { name, exact: true }).click()
}

// The book at `index` was replaced and the other four are where they were.
export async function expectReplaced(set: Locator, before: string[], index: number) {
  await expect(books(set)).toHaveCount(5)
  await expect(books(set).nth(index).getByRole('heading')).not.toHaveText(before[index])
  const after = await titles(set)
  expect(after.filter((_, i) => i !== index)).toEqual(before.filter((_, i) => i !== index))
  expect(before).not.toContain(after[index])
}
