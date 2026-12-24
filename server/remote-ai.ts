// The AI behind the published site: the companion server's four jobs, for anyone signed in to Holster. While James is testing
// there are no spending limits here beyond the credit on the Anthropic key, and no record of what requests cost.
// Runs in the `holster-ai` Supabase Edge Function (supabase/functions/holster-ai) and, in tests, in Node.
import { z } from 'zod'
import type { ChatEvent, CompanionStatus, JobEvent } from '../src/ai/types.ts'
import { chatPrompt, chatSchema } from './chat.ts'
import { costOf, hasRates, tiers } from './pricing.ts'
import { ProviderError, type ChatProvider } from './providers.ts'
import { classifyJob, suggestJob, summaryJob, type Job } from './suggestions.ts'

const maxBodyChars = 256 * 1024
const jobs: Record<string, (body: unknown) => Job> = { classify: classifyJob, suggest: suggestJob, summary: summaryJob }
// Any site may call it: what counts is the reader's token, which other sites don't have.
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, x-holster-run', 'Access-Control-Allow-Methods': 'GET, POST' }
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { ...cors, 'Cache-Control': 'no-store' } })

export function createRemoteAi({ provider, verify }: { provider?: ChatProvider; verify: (token: string) => Promise<string | null> }) {
  // What to tell the reader. Anything unexpected is logged rather than shown.
  function explain(error: unknown) {
    if (error instanceof ProviderError) return { status: error.status, message: error.message }
    console.error('[holster-ai]', error instanceof Error ? error.message : error)
    return { status: 500, message: 'The AI request failed.' }
  }

  // Sends each event as a line as it happens. Stops the request to the AI when the reader leaves.
  function stream<Event>(work: (emit: (event: Event | { type: 'error'; message: string }) => void, signal: AbortSignal) => Promise<void>) {
    const controller = new AbortController(), encoder = new TextEncoder()
    return new Response(new ReadableStream<Uint8Array>({
      async start(lines) {
        const emit = (event: unknown) => { if (!controller.signal.aborted) lines.enqueue(encoder.encode(JSON.stringify(event) + '\n')) }
        try { await work(emit, controller.signal) }
        catch (error) { if (!controller.signal.aborted) emit({ type: 'error', message: explain(error).message }) }
        if (!controller.signal.aborted) lines.close()
      },
      cancel() { controller.abort() },
    }), { headers: { ...cors, 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
  }

  function chat(ai: ChatProvider, body: unknown) {
    const request = chatSchema.parse(body)
    if (request.messages.at(-1)?.role !== 'user') return json(400, { error: 'The last message must be a question.' })
    const tier = tiers[request.tier], model = ai.model ?? tier.model
    const started = Date.now()
    return stream<ChatEvent>(async (emit, signal) => {
      const { warning, model: used, ...tokens } = await ai.stream({ ...tier, model, ...chatPrompt(request), signal }, text => emit({ type: 'text', text }))
      emit({ type: 'done', provider: ai.name, model: used, tier: request.tier, warning,
        usage: { ...tokens, costUsd: ai.name === 'mock' ? 0 : costOf(hasRates(used) ? used : model, tokens), durationMs: Date.now() - started } })
    })
  }

  // One with a schema answers once with checked JSON; one without streams its text.
  async function run(ai: ChatProvider, job: Job, gone: AbortSignal) {
    const tier = tiers[job.tier], model = ai.model ?? tier.model
    async function answer(signal: AbortSignal, onText?: (text: string) => void) {
      let written = ''
      const result = await ai.stream({ ...tier, model, system: job.system, messages: [{ role: 'user', content: job.message }], signal, schema: job.schema, mock: job.mock },
        text => { written += text; onText?.(text) })
      const parsed = job.parse(written, result.model)
      if (!parsed) throw new ProviderError('The AI’s answer couldn’t be used. Try again.')
      return parsed
    }
    if (job.schema) return json(200, await answer(gone))
    return stream<JobEvent<unknown>>(async (emit, signal) => {
      emit({ type: 'done', result: await answer(signal, text => emit({ type: 'text', text })) })
    })
  }

  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    try {
      const token = request.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
      if (!token || !await verify(token)) return json(401, { error: 'Sign in to Holster to use its AI.' })
      const route = new URL(request.url).pathname.split('/').at(-1)!
      if (route === 'status' && request.method === 'GET') return json(200, { available: !!provider, locked: false, provider: provider?.name ?? 'none',
        budget: { limitUsd: 0, spentUsd: 0 }, message: provider ? undefined : 'Holster’s AI is turned off right now.' } satisfies CompanionStatus)
      if (request.method !== 'POST') return json(405, { error: 'Not allowed.' })
      if (route !== 'chat' && !Object.hasOwn(jobs, route)) return json(404, { error: 'Not found.' })
      if (!provider) return json(503, { error: 'Holster’s AI is turned off right now.' })
      const body = await request.text()
      if (body.length > maxBodyChars) return json(413, { error: 'The request is too large.' })
      const parsed = JSON.parse(body) as unknown
      return route === 'chat' ? chat(provider, parsed) : await run(provider, jobs[route](parsed), request.signal)
    } catch (error) {
      if (error instanceof z.ZodError || error instanceof SyntaxError) return json(400, { error: 'The request was not valid.' })
      const { status, message } = explain(error)
      return json(status, { error: message })
    }
  }
}
