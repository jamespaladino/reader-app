// The Suggestions page's AI jobs, run against mock and test providers only: no request here reaches a paid API.
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createCompanion, type Middleware } from '../server/companion.ts'
import { mockProvider, type ChatProvider, type ProviderRequest } from '../server/providers.ts'
import { checkClassified } from '../server/suggestions.ts'
import { promptRule } from '../src/suggestions/prompts.ts'

let dir: string
let server: Server | undefined
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'holster-suggestions-')) })
afterEach(async () => {
  server?.closeAllConnections()
  await new Promise(resolve => server ? server.close(resolve) : resolve(undefined))
  server = undefined
  await rm(dir, { recursive: true, force: true })
})

async function serve(middleware: Middleware, { remote = false } = {}) {
  server = createServer((req, res) => {
    if (remote) Object.defineProperty(req.socket, 'remoteAddress', { value: '192.168.1.50', configurable: true })
    middleware(req, res, () => { res.statusCode = 404; res.end() })
  })
  await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}/api/companion`
}
const post = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

const answering = (answer: unknown, seen: ProviderRequest[] = []): ChatProvider => ({
  name: 'test',
  async stream(request, onText) {
    seen.push(request)
    onText(typeof answer === 'string' ? answer : JSON.stringify(answer))
    return { model: 'claude-haiku-5-5', inputTokens: 1000, outputTokens: 2000, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0 }
  },
})
const good = { artist: 20, warrior: 50, philosopher: 30, benefits: ['Courage', 'empathy', 'judgment'], rationale: 'Because.' }
const books = ['OL1W', 'OL2W'].map(id => ({ id, title: 'Book ' + id, authors: ['Someone'], genres: [] }))
const reader = { target: { Artist: 10, Warrior: 60, Philosopher: 30 }, benefits: [], novelty: false, authors: [], genres: [],
  read: [{ title: 'Endurance' }], toRead: [], interested: [], declined: [], avoid: [] }

describe('checking a classification', () => {
  it('accepts weights that total 100 and rounds small slips to 5s', () => {
    expect(checkClassified(good)).toMatchObject({ weights: { Artist: 20, Warrior: 50, Philosopher: 30 }, benefits: ['courage', 'empathy', 'judgment'] })
    const rounded = checkClassified({ ...good, artist: 33, warrior: 33, philosopher: 34 })!.weights
    expect(Object.values(rounded).reduce((sum, weight) => sum + weight)).toBe(100)
    expect(Object.values(rounded).every(weight => weight % 5 === 0)).toBe(true)
  })
  it('refuses weights far from 100, too few benefits and missing fields', () => {
    expect(checkClassified({ ...good, artist: 90 })).toBeNull()
    expect(checkClassified({ ...good, benefits: ['courage', 'Courage', 'empathy'] })).toBeNull()
    expect(checkClassified({ ...good, rationale: '' })).toBeNull()
    expect(checkClassified('nonsense')).toBeNull()
  })
  it('keeps at most six benefits', () => {
    expect(checkClassified({ ...good, benefits: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })!.benefits).toHaveLength(6)
  })
})

describe('the classify and suggest routes', () => {
  it('returns only valid books that were asked about, and logs the cost by feature', async () => {
    const seen: ProviderRequest[] = []
    const provider = answering({ books: [{ id: 'OL1W', ...good }, { id: 'OL1W', ...good }, { id: 'OL9W', ...good }, { id: 'OL2W', ...good, artist: 95 }] }, seen)
    const url = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir }, provider }))
    const response = await post(url + '/classify', { books })
    expect(response.status).toBe(200)
    expect((await response.json()).books.map((book: { id: string }) => book.id)).toEqual(['OL1W'])
    expect(seen[0].schema).toBeDefined()
    const ledger = JSON.parse(await readFile(join(dir, 'ai-ledger.json'), 'utf8'))
    expect(ledger.entries[0]).toMatchObject({ feature: 'classify-books', inputTokens: 1000, outputTokens: 2000 })
    expect(ledger.entries[0].costUsd).toBeCloseTo(0.0011)
  })

  it('says so when the answer is unusable, and still counts its cost', async () => {
    const url = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir }, provider: answering('{"books": [') }))
    expect((await post(url + '/suggest', reader)).status).toBe(502)
    expect(JSON.parse(await readFile(join(dir, 'ai-ledger.json'), 'utf8')).entries).toHaveLength(1)
  })

  it('refuses a request the monthly budget cannot cover, without calling the AI', async () => {
    const seen: ProviderRequest[] = []
    const url = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir, HOLSTER_MONTHLY_BUDGET_USD: '0.001' }, provider: answering({ books: [] }, seen) }))
    expect((await post(url + '/suggest', reader)).status).toBe(402)
    expect(seen).toHaveLength(0)
  })

  it('refuses malformed requests, too many books, and other devices without the access code', async () => {
    const url = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir }, provider: mockProvider({ delayMs: 0 }) }))
    expect((await post(url + '/classify', { books: [] })).status).toBe(400)
    expect((await post(url + '/classify', { books: Array(21).fill(books[0]) })).status).toBe(400)
    expect((await post(url + '/suggest', { ...reader, target: undefined })).status).toBe(400)
    server!.closeAllConnections(); await new Promise(resolve => server!.close(resolve))
    const remote = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir }, provider: mockProvider({ delayMs: 0 }) }), { remote: true })
    expect((await post(remote + '/classify', { books })).status).toBe(401)
  })

  it('lists what each run cost, with the requests of one run together', async () => {
    const provider = answering({ books: [{ id: 'OL1W', ...good }, { title: 'A novel', author: 'Someone', fiction: true, genres: [], reason: 'Because.', ...good }] })
    const url = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir }, provider }))
    const send = (route: string, body: unknown, run?: string) =>
      fetch(url + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(run && { 'X-Holster-Run': run }) }, body: JSON.stringify(body) })
    await send('/classify', { books }, 'run-1')
    await send('/classify', { books }, 'run-1')
    await send('/suggest', reader)
    await send('/suggest', reader, 'not a run id!')
    const { runs } = await (await fetch(url + '/usage')).json()
    expect(runs).toHaveLength(3)
    expect(runs.map((run: { feature: string; requests: number }) => [run.feature, run.requests])).toEqual([['suggest-books', 1], ['suggest-books', 1], ['classify-books', 2]])
    expect(runs[2]).toMatchObject({ costUsd: expect.closeTo(0.0022), inputTokens: 2000, outputTokens: 4000, durationMs: expect.any(Number), stopped: false })
  })

  it('returns only the type of book that was asked for', async () => {
    const suggested = (title: string, fiction: boolean) => ({ title, author: 'Someone', fiction, genres: [], reason: 'Because.', ...good })
    const provider = answering({ books: [suggested('A novel', true), suggested('A memoir', false)] })
    const url = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir }, provider }))
    const titles = async (type?: string) => (await (await post(url + '/suggest', { ...reader, type })).json()).books.map((book: { title: string }) => book.title)
    expect(await titles('fiction')).toEqual(['A novel'])
    expect(await titles('nonfiction')).toEqual(['A memoir'])
    expect(await titles()).toEqual(['A novel', 'A memoir'])
    expect((await post(url + '/suggest', { ...reader, type: 'poetry' })).status).toBe(400)
  })

  it('keeps how far each book reaches, and never loses a book over that label', async () => {
    const suggested = (title: string, reach?: string) => ({ title, author: 'Someone', fiction: true, genres: [], reason: 'Because.', ...(reach && { reach }), ...good })
    const provider = answering({ books: [suggested('Near', 'close'), suggested('Odd', 'far'), suggested('None')] })
    const url = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir }, provider }))
    const { books: found } = await (await post(url + '/suggest', reader)).json()
    expect(found.map((book: { title: string; reach?: string }) => [book.title, book.reach])).toEqual([['Near', 'close'], ['Odd', undefined], ['None', undefined]])
  })

  it('sends a prompt with its own instruction, and refuses a blank or very long one', async () => {
    const seen: ProviderRequest[] = []
    const url = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir }, provider: answering({ books: [{ title: 'A novel', author: 'Someone', fiction: true, genres: [], reason: 'Because.', ...good }] }, seen) }))
    await post(url + '/suggest', reader)
    expect((await post(url + '/suggest', { ...reader, prompt: 'Something funny' })).status).toBe(200)
    expect(seen.map(request => request.system.includes(promptRule))).toEqual([false, true])
    expect(JSON.stringify(seen[1])).toContain('Something funny')
    for (const prompt of [' ', 'a'.repeat(501)]) expect((await post(url + '/suggest', { ...reader, prompt })).status).toBe(400)
  })

  it('says what a prompt was understood to need, unless it’s only a topic', async () => {
    const seen: ProviderRequest[] = []
    const book = { title: 'A novel', author: 'Someone', fiction: true, genres: [], reason: 'Because.', ...good }
    const need = async (need: unknown, prompt?: string) => {
      const url = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir }, provider: answering({ need, books: [book] }, seen) }))
      const answer = await (await post(url + '/suggest', { ...reader, prompt })).json()
      await new Promise(resolve => server!.close(resolve))
      server = undefined
      return answer.need
    }
    const given = { artist: 60, warrior: 5, philosopher: 35, benefits: ['Intimacy', 'presence'] }
    expect(await need(given, 'More intimacy')).toEqual({ weights: { Artist: 60, Warrior: 5, Philosopher: 35 }, benefits: ['intimacy', 'presence'] })
    expect(await need({ artist: 0, warrior: 0, philosopher: 0, benefits: [] }, 'Set in Japan')).toBeUndefined()
    expect(await need({ ...given, artist: 5 }, 'More intimacy')).toBeUndefined()
    expect(await need(given)).toBeUndefined()
    expect(Object.keys((seen[0].schema as { properties: object }).properties)).toEqual(['need', 'books'])
    expect(Object.keys((seen[3].schema as { properties: object }).properties)).toEqual(['books'])
  })

  it('streams the summary without thinking first, and lists it with its search', async () => {
    const seen: ProviderRequest[] = []
    const novel = { title: 'A novel', author: 'Someone', fiction: true, genres: [], reason: 'Because.', ...good }
    const provider: ChatProvider = { ...answering(''), async stream(request, onText) {
      if (request.schema) return answering({ books: [novel] }, seen).stream(request, onText)
      for (const word of ['Quiet ', 'books, ', '“lately”.']) onText(word)
      return answering('', seen).stream(request, () => {})
    } }
    const url = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir }, provider }))
    const send = (route: string) => fetch(url + route, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Holster-Run': 'run-1' }, body: JSON.stringify(reader) })
    const events = (await (await send('/summary')).text()).trim().split('\n').map(line => JSON.parse(line))
    expect(events).toEqual([...['Quiet ', 'books, ', '“lately”.'].map(text => ({ type: 'text', text })), { type: 'done', result: { summary: 'Quiet books, “lately”.' } }])
    await send('/suggest')
    expect(seen.map(request => request.thinking)).toEqual([false, undefined])
    const { runs } = await (await fetch(url + '/usage')).json()
    expect(runs).toMatchObject([{ feature: 'suggest-books', requests: 2 }])
  })

  it('answers usefully in mock mode without touching the ledger', async () => {
    const url = await serve(createCompanion({ env: { HOLSTER_DATA_DIR: dir }, provider: mockProvider({ delayMs: 0 }) }))
    expect((await (await post(url + '/classify', { books })).json()).books).toHaveLength(2)
    const suggested = (await (await post(url + '/suggest', reader)).json()).books
    expect(suggested).toHaveLength(15)
    expect(suggested.map((book: { title: string }) => book.title)).not.toContain('Endurance')
    await expect(readFile(join(dir, 'ai-ledger.json'))).rejects.toThrow()
  })
})
