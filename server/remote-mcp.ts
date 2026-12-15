// The hosted Holster MCP server: the same tools as the local one, served over HTTP for clients such as claude.ai and
// the Claude apps. Supabase Auth's OAuth 2.1 server signs the reader in (its consent screen is Holster's
// #oauth/consent page); this handler only checks the access token it issues and reads the library as that reader.
// Runs in the `holster-mcp` Supabase Edge Function (supabase/functions/holster-mcp) and, in tests, in Node.
import { createMcpHandler } from '@modelcontextprotocol/server'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createLibraryServer } from './library-mcp.ts'
import { supabaseSource, type LibrarySource } from './library-source.ts'

export interface RemoteOptions {
  supabaseUrl: string
  // The project's publishable (or legacy anon) key: requests act as the reader through their token, never as an admin.
  supabaseKey: string
  // The URL clients connect to: the Edge Function's public address.
  resource: string
  // Returns the reader's user id for a valid Holster access token, or null. Defaults to Supabase's own verification.
  verify?: (token: string) => Promise<string | null>
  // The library the token's reader can read and add notes to. Defaults to Supabase, queried with the token so
  // row-level security applies.
  sourceFor?: (token: string, userId: string) => LibrarySource
}

export function supabaseVerifier(supabaseUrl: string, supabaseKey: string) {
  const issuer = supabaseUrl.replace(/\/$/, '') + '/auth/v1'
  // One client for the life of the function, so the project's signing keys are fetched once and then cached.
  const verifier = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
  return async (token: string) => {
    // With asymmetric signing keys (ES256 or RS256), getClaims checks the signature and expiry locally.
    const { data, error } = await verifier.auth.getClaims(token)
    const claims = data?.claims
    if (error || !claims || claims.iss !== issuer || claims.role !== 'authenticated' || !claims.sub) return null
    if (typeof claims.exp !== 'number' || claims.exp * 1000 <= Date.now()) return null
    return claims.sub
  }
}

function readerClient(supabaseUrl: string, supabaseKey: string, token: string): SupabaseClient {
  return createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

export function createRemoteHandler(options: RemoteOptions) {
  const { supabaseUrl, supabaseKey, resource } = options
  const verify = options.verify ?? supabaseVerifier(supabaseUrl, supabaseKey)
  const sourceFor = options.sourceFor ?? ((token, userId) => supabaseSource(readerClient(supabaseUrl, supabaseKey, token), { userId: async () => userId }))
  const metadataUrl = `${resource}/.well-known/oauth-protected-resource`
  // RFC 9728: where clients learn which authorization server issues tokens for this server.
  const metadata = {
    resource,
    resource_name: 'Holster reading library',
    authorization_servers: [`${supabaseUrl.replace(/\/$/, '')}/auth/v1`],
    bearer_methods_supported: ['header'],
  }
  const unauthorized = (description: string) => Response.json(
    { error: 'invalid_token', error_description: description },
    { status: 401, headers: { 'WWW-Authenticate': `Bearer resource_metadata="${metadataUrl}", error="invalid_token", error_description="${description}"` } },
  )

  return async (request: Request): Promise<Response> => {
    const path = new URL(request.url).pathname
    if (path.endsWith('/oauth-protected-resource')) return Response.json(metadata, { headers: { 'Cache-Control': 'public, max-age=3600' } })
    const token = request.headers.get('Authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1]
    if (!token) return unauthorized('Sign in to Holster to use this server.')
    const userId = await verify(token)
    if (!userId) return unauthorized('The access token is invalid or has expired.')
    // A fresh, stateless server for each request, working with the library as this reader.
    const source = sourceFor(token, userId)
    return createMcpHandler(() => createLibraryServer(source), { onerror: error => console.error(error) }).fetch(request)
  }
}
