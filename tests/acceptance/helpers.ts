import { expect, type Locator, type Page } from '@playwright/test'

export type State = 'empty' | 'unclassified' | 'classifying' | 'nutrition' | 'suggesting' | 'suggestions' | 'answered'
  | 'prompt' | 'prompted' | 'replacing' | 'error' | 'unavailable'

export const open = (page: Page, state: State) => page.goto('/preview.html?screen=recommendations&state=' + state)
// The Admin page, for the same reader.
export const openAdmin = (page: Page, state: State | 'insights' | 'runs' | 'rules') => page.goto('/preview.html?screen=admin&state=' + state)

export const nutrition = (page: Page) => page.getByRole('region', { name: 'Reading nutrition' })
export const readingSet = (page: Page) => page.getByRole('region', { name: 'From your reading' })
export const answersSet = (page: Page) => page.getByRole('region', { name: 'With your answers' })
export const promptSet = (page: Page) => page.getByRole('region', { name: 'From your prompt' })
export const promptBox = (page: Page) => page.getByRole('textbox', { name: 'What do you want to read?' })
export const ask = (page: Page, way: 'Guide me' | 'Create your own prompt') => page.getByRole('radio', { name: way, exact: true }).click()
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
export const more = (page: Page) => page.getByRole('button', { name: 'Show more' })
export const questions = (page: Page) => page.getByRole('region', { name: 'Questions' })

// Not for me is a button. To Read, Reading and Read are in the Add to library menu.
export async function act(page: Page, book: Locator, name: string) {
  if (name === 'Not for me') return book.getByRole('button', { name }).click()
  await book.getByRole('button', { name: 'Add to library' }).click()
  await page.getByRole('menuitem', { name, exact: true }).click()
}
