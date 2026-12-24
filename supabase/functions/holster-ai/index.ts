// The AI for the published site (see server/remote-ai.ts and "AI on the published site" in the README). The gateway's JWT check is off
// (--no-verify-jwt) so browsers can ask permission before sending a token; the token on every other request is verified here.
import { supabaseVerifier } from '../../../server/auth.ts'
import { anthropicProvider } from '../../../server/providers.ts'
import { createRemoteAi } from '../../../server/remote-ai.ts'

const supabaseUrl = Deno.env.get('SUPABASE_URL')
const supabaseKey = Deno.env.get('HOLSTER_SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY')
if (!supabaseUrl || !supabaseKey) throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY (or HOLSTER_SUPABASE_PUBLISHABLE_KEY) must be set.')
// Without a key, the AI is off.
const apiKey = Deno.env.get('ANTHROPIC_API_KEY')

Deno.serve(createRemoteAi({ provider: apiKey ? anthropicProvider(apiKey) : undefined, verify: supabaseVerifier(supabaseUrl, supabaseKey) }))
