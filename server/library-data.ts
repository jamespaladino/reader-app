// The local (stdio) MCP server's sign-in: it signs in as the reader with the browser-safe publishable key, so
// row-level security limits every query to that reader's records, exactly as in the app. The session is kept in
// .holster/mcp-session.json (not committed); `npm run mcp:login` creates it.
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { supabaseSource, type LibrarySource } from './library-source.ts'

export const root = resolve(import.meta.dirname, '..')
export const sessionFile = resolve(root, '.holster/mcp-session.json')

// Reads .env and .env.local from the project root, as Vite does, without overriding variables already set.
export function loadEnv() {
  for (const name of ['.env', '.env.local']) {
    try { process.loadEnvFile(resolve(root, name)) } catch { /* absent */ }
  }
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) {
    throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local. The demo library lives in the browser and cannot be read here.')
  }
  return { url, key }
}

// A file-backed session store, so the refresh token supabase-js rotates on each refresh is kept between runs.
async function fileStorage(path: string) {
  let values: Record<string, string> = {}
  try { values = JSON.parse(await readFile(path, 'utf8')) } catch { /* no session yet */ }
  const save = async () => {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, JSON.stringify(values), { mode: 0o600 })
    await chmod(path, 0o600)
  }
  return {
    getItem: (key: string) => values[key] ?? null,
    setItem: async (key: string, value: string) => { values[key] = value; await save() },
    removeItem: async (key: string) => { delete values[key]; await save() },
  }
}

export async function createClientWithSession(path = sessionFile) {
  const { url, key } = loadEnv()
  // No refresh timer: it would keep the stdio process alive. getSession() refreshes an expired token when called.
  return createClient(url, key, { auth: { storage: await fileStorage(path), persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } })
}

export async function signIn(email: string, password: string, path = sessionFile) {
  await rm(path, { force: true })
  const client = await createClientWithSession(path)
  const { data, error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw new Error(error.message)
  return data.user.email ?? email
}

// The library as the saved session sees it, with a clear message when nobody has signed in.
export function localSource(client: SupabaseClient): LibrarySource {
  async function session() {
    const { data, error } = await client.auth.getSession()
    if (error || !data.session) throw new Error('Holster is not signed in. Run `npm run mcp:login` in the Holster project, then try again.')
    return data.session
  }
  return supabaseSource(client, {
    cacheMs: 60_000,
    async before() { await session() },
    userId: async () => (await session()).user.id,
  })
}
