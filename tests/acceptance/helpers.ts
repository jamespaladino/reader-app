import { expect, type Locator, type Page } from '@playwright/test'

export type State = 'empty' | 'unclassified' | 'classifying' | 'nutrition' | 'suggesting' | 'suggestions' | 'compared'
  | 'replacing' | 'error' | 'unavailable'

export const open = (page: Page, state: State) => page.goto('/preview.html?screen=suggestions&state=' + state)

export const nutrition = (page: Page) => page.getByRole('region', { name: 'Reading nutrition' })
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

// An action may be a button on the book or an item in its menu; the spec leaves that to the structure pass.
export async function act(page: Page, book: Locator, name: string) {
  const button = book.getByRole('button', { name, exact: true })
  if (await button.count()) return button.click()
  await book.getByRole('button', { name: /more|actions/i }).click()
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
