// Checks a reader's Holster sign-in, for the hosted functions.
import { createClient } from '@supabase/supabase-js'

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
