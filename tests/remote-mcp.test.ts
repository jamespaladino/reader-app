// The hosted MCP server's HTTP handler, with a stand-in token check and the demo library: no Supabase involved.
import { describe, expect, it } from 'vitest'
import type { LibrarySource } from '../server/library-source.ts'
import { supabaseVerifier } from '../server/auth.ts'
import { createRemoteHandler } from '../server/remote-mcp.ts'
import { demoEntries } from '../src/demo'

const resource = 'https://project.supabase.co/functions/v1/holster-mcp'
const tokens: string[] = []
const source: LibrarySource = {
  load: async () => ({ entries: demoEntries(), highlights: [], conversations: [] }), messages: async () => [], classifications: async () => ({}),
  addNote: async () => ({ id: 'n1', title: 'Note' }),
}
const readers: string[] = []
const handle = createRemoteHandler({
  supabaseUrl: 'https://project.supabase.co',
  supabaseKey: 'publishable',
  resource,
  verify: async token => token === 'good' ? 'user-1' : null,
  sourceFor: (token, userId) => { tokens.push(token); readers.push(userId); return source },
})

const rpc = (body: object, token?: string) => handle(new Request(resource, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...token ? { Authorization: `Bearer ${token}` } : {} },
  body: JSON.stringify({ jsonrpc: '2.0', ...body }),
}))

// A response is a JSON body or a short SSE stream; either way, return the JSON-RPC message.
async function message(response: Response) {
  const text = await response.text()
  const data = text.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5)).join('')
  return JSON.parse(data || text)
}

describe('hosted MCP server', () => {
  it('publishes its OAuth protected resource metadata without a token', async () => {
    const response = await handle(new Request(resource + '/.well-known/oauth-protected-resource'))
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ resource, authorization_servers: ['https://project.supabase.co/auth/v1'] })
  })

  it('asks for a token, pointing at the metadata', async () => {
    const missing = await rpc({ id: 1, method: 'tools/list' })
    expect(missing.status).toBe(401)
    expect(missing.headers.get('WWW-Authenticate')).toContain(`resource_metadata="${resource}/.well-known/oauth-protected-resource"`)
    expect((await rpc({ id: 1, method: 'tools/list' }, 'bad')).status).toBe(401)
  })

  it('serves the library tools to a valid token, reading as that reader', async () => {
    const init = await rpc({ id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } } }, 'good')
    expect(init.status).toBe(200)
    expect((await message(init)).result.serverInfo.name).toBe('holster')

    const call = await rpc({ id: 2, method: 'tools/call', params: { name: 'search_library', arguments: { author: 'waitzkin' } } }, 'good')
    expect((await message(call)).result.content[0].text).toContain('The Art of Learning')
    expect(tokens.every(token => token === 'good')).toBe(true)
    expect(readers.length).toBeGreaterThan(0)
    expect(readers.every(reader => reader === 'user-1')).toBe(true)
  })
})

describe('token verification', () => {
  const url = 'https://project.supabase.co'
  async function signer() {
    const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
    const jwk = { ...await crypto.subtle.exportKey('jwk', publicKey), kid: 'key-1', alg: 'ES256', use: 'sig' }
    const encode = (value: object | Uint8Array) => Buffer.from(value instanceof Uint8Array ? value : JSON.stringify(value)).toString('base64url')
    const sign = async (claims: object) => {
      const body = encode({ alg: 'ES256', typ: 'JWT', kid: 'key-1' }) + '.' + encode(claims)
      const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(body))
      return body + '.' + encode(new Uint8Array(signature))
    }
    return { jwk, sign }
  }

  it('accepts only unexpired tokens for a signed-in reader from this project', async () => {
    const { jwk, sign } = await signer()
    const fetches: string[] = []
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const target = String(input instanceof Request ? input.url : input)
      fetches.push(target)
      if (target.endsWith('/auth/v1/.well-known/jwks.json')) return Response.json({ keys: [jwk] })
      return Response.json({ message: 'unexpected request' }, { status: 500 })
    }) as typeof fetch
    try {
      const verify = supabaseVerifier(url, 'publishable')
      const now = Math.floor(Date.now() / 1000)
      const claims = { iss: url + '/auth/v1', sub: 'user-1', role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 600, client_id: 'claude' }
      expect(await verify(await sign(claims))).toBe('user-1')
      expect(await verify(await sign({ ...claims, iss: 'https://other.supabase.co/auth/v1' }))).toBeNull()
      expect(await verify(await sign({ ...claims, role: 'anon' }))).toBeNull()
      expect(await verify(await sign({ ...claims, exp: now - 10 }))).toBeNull()
      expect(await verify('not-a-token')).toBeNull()
      // A token signed by another key fails the signature check.
      const other = await signer()
      expect(await verify(await other.sign(claims))).toBeNull()
      expect(fetches.every(target => target.endsWith('/auth/v1/.well-known/jwks.json'))).toBe(true)
    } finally {
      globalThis.fetch = realFetch
    }
  })
})
