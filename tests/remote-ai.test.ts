// The published site's AI, with a stand-in token check and mock or test providers: no Supabase, and no paid requests.
import Anthropic from '@anthropic-ai/sdk'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockProvider, ProviderError, type ChatProvider } from '../server/providers.ts'
import { createRemoteAi } from '../server/remote-ai.ts'

const verify = async (token: string) => token === 'good' ? 'user-1' : null
const at = (provider?: ChatProvider) => {
  const handle = createRemoteAi({ provider, verify })
  return (route: string, body?: unknown, token = 'good') => handle(new Request('https://project.supabase.co/functions/v1/holster-ai/' + route, {
    method: body === undefined ? 'GET' : 'POST', headers: { Authorization: 'Bearer ' + token }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) }))
}
const events = async (response: Response) => (await response.text()).trim().split('\n').map(line => JSON.parse(line))
const mock = mockProvider({ delayMs: 0 })
const failing = (error: Error, first?: string): ChatProvider => ({ name: 'test', stream: async (_request, onText) => { if (first) onText(first); throw error } })

const chat = { tier: 'standard', feature: 'conversation', book: { title: 'Meditations', authors: ['Marcus Aurelius'] }, context: [], messages: [{ role: 'user', content: 'What is it about?' }] }
const suggest = { target: { Artist: 30, Warrior: 40, Philosopher: 30 }, benefits: [], novelty: false, authors: [], genres: [], read: [], toRead: [], interested: [], avoid: [], declined: [] }

describe('the published site’s AI', () => {
  afterEach(() => { vi.restoreAllMocks() })

  it('refuses everything without a valid sign-in, before asking the AI', async () => {
    const stream = vi.fn()
    const ask = at({ name: 'test', stream })
    for (const [route, body] of [['status', undefined], ['chat', chat], ['suggest', suggest]] as const) expect((await ask(route, body, 'bad')).status).toBe(401)
    expect((await createRemoteAi({ provider: mock, verify })(new Request('https://x/holster-ai/suggest', { method: 'POST', body: '{}' }))).status).toBe(401)
    expect(stream).not.toHaveBeenCalled()
  })

  it('lets a browser ask permission first, without a token', async () => {
    const response = await createRemoteAi({ verify })(new Request('https://x/holster-ai/suggest', { method: 'OPTIONS' }))
    expect(response.status).toBe(204)
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('authorization')
  })

  it('finds books and classifies them as JSON', async () => {
    const found = await at(mock)('suggest', suggest)
    expect(found.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect((await found.json()).books).toHaveLength(15)
    const classified = await at(mock)('classify', { books: [{ id: 'OL1W', title: 'Walden', authors: [], genres: [] }] })
    expect((await classified.json()).books[0]).toMatchObject({ id: 'OL1W' })
  })

  it('streams the summary and an answer about a book', async () => {
    const summary = await events(await at(mock)('summary', suggest))
    expect(summary.filter(event => event.type === 'text').length).toBeGreaterThan(1)
    expect(summary.at(-1)).toMatchObject({ type: 'done', result: { summary: expect.stringContaining('mock summary') } })
    const answer = await events(await at(mock)('chat', chat))
    expect(answer.at(-1)).toMatchObject({ type: 'done', provider: 'mock', usage: { costUsd: 0 } })
  })

  it('says when it’s turned off, and when the credit has run out', async () => {
    expect(await (await at()('status')).json()).toMatchObject({ available: false, message: 'Holster’s AI is turned off right now.' })
    expect((await at()('suggest', suggest)).status).toBe(503)
    const spent = new ProviderError('Holster’s AI has run out of credit. Everything else still works.', 402)
    const response = await at(failing(spent))('suggest', suggest)
    expect(response.status).toBe(402)
    expect((await response.json()).error).toContain('run out of credit')
    expect((await events(await at(failing(spent, 'Some'))('chat', chat))).at(-1)).toMatchObject({ type: 'error', message: spent.message })
  })

  it('keeps unexpected errors to its log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await (await at(failing(new Error('secret detail')))('suggest', suggest)).json()).toEqual({ error: 'The AI request failed.' })
    expect(log).toHaveBeenCalled()
  })

  it('stops asking the AI when the reader leaves', async () => {
    let signal: AbortSignal | undefined
    const response = await at({ name: 'test', stream: (request, onText) => { signal = request.signal; onText('One'); return new Promise((_, reject) => request.signal.addEventListener('abort', () => reject(new Anthropic.APIUserAbortError()))) } })('chat', chat)
    const reader = response.body!.getReader()
    await reader.read()
    await reader.cancel()
    expect(signal!.aborted).toBe(true)
  })

  it('refuses malformed, oversized and unknown requests', async () => {
    const ask = at(mock)
    expect((await ask('suggest', '{')).status).toBe(400)
    expect((await ask('suggest', { target: 1 })).status).toBe(400)
    expect((await ask('suggest', 'x'.repeat(300_000))).status).toBe(413)
    for (const route of ['nothing', 'constructor', 'budget']) expect((await ask(route, {})).status).toBe(404)
  })
})
