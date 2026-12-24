// The browser side of the AI: talks only to Holster's own server, which holds the API key. That's the companion server in
// development, and the holster-ai function, as the signed-in reader, on the published site.
import { supabase } from '../store'
import type { ChatEvent, ChatRequest, CompanionStatus, JobEvent, UsageSummary } from './types'

const hosted = import.meta.env.VITE_HOLSTER_AI_URL as string | undefined
const base = hosted || '/api/companion'
const notRunning = hosted ? 'Holster’s AI isn’t answering. Check your connection, then try again.'
  : 'The companion server is not running. Start Holster with npm run dev or npm run preview.'

async function call(path: string, init: RequestInit = {}) {
  const token = hosted && (await supabase?.auth.getSession())?.data.session?.access_token
  return fetch(base + path, { ...init, headers: { ...init.headers as Record<string, string>, ...(token && { Authorization: 'Bearer ' + token }) } })
}

export class CompanionError extends Error {
  constructor(message: string, readonly locked = false) { super(message) }
}

async function failure(response: Response) {
  const body = await response.json().catch(() => ({})) as { error?: string; locked?: boolean }
  return new CompanionError(body.error ?? `The AI server answered ${response.status}.`, body.locked)
}

export async function companionStatus(): Promise<CompanionStatus> {
  const response = await call('/status', { cache: 'no-store' }).catch(() => undefined)
  if (!response?.ok) {
    return { available: false, locked: false, provider: 'none', budget: { limitUsd: 0, spentUsd: 0 }, message: notRunning }
  }
  return response.json()
}

export async function unlockCompanion(token: string): Promise<CompanionStatus> {
  const response = await call('/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
  if (!response.ok) throw await failure(response)
  return response.json()
}

export async function companionUsage(): Promise<UsageSummary> {
  const response = await call('/usage', { cache: 'no-store' }).catch(() => undefined)
  if (!response) throw new CompanionError(notRunning)
  if (!response.ok) throw await failure(response)
  return response.json()
}

export async function setMonthlyBudget(limitUsd: number): Promise<UsageSummary> {
  const response = await call('/budget', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ limitUsd }) })
  if (!response.ok) throw await failure(response)
  return response.json()
}

// One request with one JSON answer, such as classifying books. Requests with the same `run` are listed as one under Usage.
// `onText` hears the answer as it's written, from those that stream.
export async function postCompanion<T>(route: string, body: unknown, run?: string, onText?: (text: string) => void): Promise<T> {
  const response = await call(route, { method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(run && { 'X-Holster-Run': run }) } })
    .catch(() => undefined)
  if (!response) throw new CompanionError(notRunning)
  if (!response.ok) throw await failure(response)
  if (!onText || !response.headers.get('Content-Type')?.startsWith(ndjson)) return response.json()
  for await (const event of events<JobEvent<T>>(response)) {
    if (event.type === 'text') onText(event.text)
    else if (event.type === 'error') throw new CompanionError(event.message)
    else return event.result
  }
  throw new CompanionError('The answer stopped before it finished. Try again.')
}

const ndjson = 'application/x-ndjson'

// Each line of a streamed answer, as it arrives.
async function* events<Event>(response: Response) {
  if (!response.body) return
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return
    buffer += value
    let newline
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      if (line) yield JSON.parse(line) as Event
    }
  }
}

// Streams one answer. Resolves with the final event; throws CompanionError for errors the reader should see and
// an AbortError when stopped.
export async function streamChat(request: ChatRequest, onText: (text: string) => void, signal: AbortSignal) {
  const response = await call('/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal })
  if (!response.ok || !response.body) throw await failure(response)
  for await (const event of events<ChatEvent>(response)) {
    if (event.type === 'text') onText(event.text)
    else if (event.type === 'error') throw new CompanionError(event.message)
    else return event
  }
  throw new CompanionError('The answer stopped before it finished. Try again.')
}
