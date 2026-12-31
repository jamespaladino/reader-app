// Holster's hosted MCP server (see server/remote-mcp.ts and "Use your library from Claude" in the README). Clients
// connect to https://<project-ref>.supabase.co/functions/v1/holster-mcp. The gateway's JWT check is off (--no-verify-jwt) because
// clients must reach the OAuth metadata before they have a token; every other request's token is verified here.
import { methodNamed } from '../../../server/recommend-mcp.ts'
import { createRemoteHandler } from '../../../server/remote-mcp.ts'

const supabaseUrl = Deno.env.get('SUPABASE_URL')
const supabaseKey = Deno.env.get('HOLSTER_SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY')
if (!supabaseUrl || !supabaseKey) throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY (or HOLSTER_SUPABASE_PUBLISHABLE_KEY) must be set.')

// HOLSTER_RECOMMENDATIONS tries another way of choosing books: steps or guided. Without it, nothing changes.
const method = methodNamed(Deno.env.get('HOLSTER_RECOMMENDATIONS'))
Deno.serve(createRemoteHandler({ supabaseUrl, supabaseKey, method, resource: `${supabaseUrl}/functions/v1/holster-mcp` }))
