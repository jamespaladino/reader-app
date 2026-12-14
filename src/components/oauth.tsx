// Bolster as an OAuth provider for its hosted MCP server (server/remote-mcp.ts): the consent screen Supabase Auth sends
// readers to when an app such as Claude asks to read their library, and the Settings section listing connected apps.
import { useEffect, useState, type ReactNode } from 'react'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import type { OAuthAuthorizationDetails, OAuthGrant } from '@supabase/supabase-js'
import { supabase } from '@/store'
import { errorMessage } from './book-forms'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'

// The address MCP clients connect to: the `bolster-mcp` Edge Function.
export const mcpServerUrl = import.meta.env.VITE_SUPABASE_URL ? import.meta.env.VITE_SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/bolster-mcp' : ''

// Supabase Auth sends readers to /oauth/consent/index.html?authorization_id=…; public/oauth/consent/index.html forwards that to
// the #oauth/consent?authorization_id=… route.
export const consentRoute = 'oauth/consent'
export function authorizationIdFrom(route: string) {
  return new URLSearchParams(route.split('?')[1] ?? '').get('authorization_id') ?? ''
}

const host = (url: string) => { try { return new URL(url).host } catch { return url } }

export function OAuthConsent({ authorizationId, brand }: { authorizationId: string; brand: ReactNode }) {
  const [details, setDetails] = useState<OAuthAuthorizationDetails>()
  const [error, setError] = useState('')
  const [deciding, setDeciding] = useState<'allow' | 'deny'>()

  useEffect(() => {
    if (!supabase) return
    if (!authorizationId) { setError('This link is missing its authorization request. Start connecting again from the app.'); return }
    supabase.auth.oauth.getAuthorizationDetails(authorizationId).then(({ data, error }) => {
      if (error) throw error
      // Already allowed before: go straight back to the app.
      if ('redirect_url' in data) window.location.replace(data.redirect_url)
      else setDetails(data)
    }).catch(cause => setError(errorMessage(cause)))
  }, [authorizationId])

  async function decide(choice: 'allow' | 'deny') {
    if (!supabase) return
    setDeciding(choice)
    setError('')
    const { error } = choice === 'allow'
      ? await supabase.auth.oauth.approveAuthorization(authorizationId)
      : await supabase.auth.oauth.denyAuthorization(authorizationId)
    // On success Supabase sends the browser back to the app, so the buttons stay busy until the page changes.
    if (error) { setError(errorMessage(error)); setDeciding(undefined) }
  }

  const name = details?.client.name || 'An app'
  return <Card className="auth-inner">
    <CardHeader>{brand}<CardTitle className="mt-4"><h1>{details ? `Connect ${name} to Bolster` : 'Connect an app to Bolster'}</h1></CardTitle>
      {details && <CardDescription>Signed in as {details.user.email}</CardDescription>}
    </CardHeader>
    <CardContent className="flex flex-col gap-3 text-sm">
      {error ? <p className="error" role="alert">{error}</p>
        : !details ? <p role="status" className="flex items-center gap-2 text-muted-foreground"><Spinner /> Loading the request…</p>
        : <>
          <p>{name} will be able to <strong>read</strong> your library: books, statuses, ratings and reading dates, highlights, and conversations with the reading companion. It can't change anything.</p>
          <p className="text-muted-foreground">Afterwards you'll return to {host(details.redirect_uri)}. You can disconnect it at any time in Settings.</p>
        </>}
    </CardContent>
    {details && !error && <CardFooter className="justify-end gap-2">
      <Button variant="outline" disabled={!!deciding} onClick={() => void decide('deny')}>{deciding === 'deny' ? 'Denying…' : 'Deny'}</Button>
      <Button disabled={!!deciding} onClick={() => void decide('allow')}>{deciding === 'allow' ? 'Connecting…' : 'Allow'}</Button>
    </CardFooter>}
  </Card>
}

export function ConnectedAppsSettings() {
  const [grants, setGrants] = useState<OAuthGrant[]>()
  const [error, setError] = useState('')
  const [revoking, setRevoking] = useState('')

  function load() {
    supabase?.auth.oauth.listGrants().then(({ data, error }) => {
      if (error) throw error
      setGrants(data)
    }).catch(cause => setError(errorMessage(cause)))
  }
  useEffect(load, [])

  async function revoke(grant: OAuthGrant) {
    if (!supabase) return
    setRevoking(grant.client.id)
    const { error } = await supabase.auth.oauth.revokeGrant({ clientId: grant.client.id })
    setRevoking('')
    if (error) { toast.error(errorMessage(error)); return }
    toast.success(`Disconnected ${grant.client.name || 'the app'}.`)
    setGrants(current => current?.filter(item => item.client.id !== grant.client.id))
  }

  async function copyAddress() {
    try { await navigator.clipboard.writeText(mcpServerUrl); toast.success('Server address copied.') }
    catch { toast.error('Copying isn’t available here. Select the address to copy it.') }
  }

  return <section>
    <h2>Connected apps</h2>
    <p className="text-sm text-muted-foreground">Let an AI app such as Claude read your library. Add a custom connector with this address, then sign in when it asks.</p>
    <InputGroup className="mt-3">
      <InputGroupInput readOnly value={mcpServerUrl} aria-label="MCP server address" onFocus={event => event.target.select()} />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size="icon-xs" aria-label="Copy server address" title="Copy" onClick={() => void copyAddress()}><Copy /></InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
    <div className="settings-data-rows">
      {error ? <p role="alert" className="py-3 text-sm text-muted-foreground">{error}</p>
        : !grants ? <p role="status" className="py-3 text-sm text-muted-foreground">Loading…</p>
        : !grants.length ? <p className="py-3 text-sm text-muted-foreground">No apps are connected.</p>
        : grants.map(grant => <div key={grant.client.id} className="settings-data-row">
          <div><h3>{grant.client.name || 'Unnamed app'}</h3>
            <p>Connected {new Date(grant.granted_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}{grant.client.uri ? ' · ' + host(grant.client.uri) : ''}</p></div>
          <Button variant="outline" disabled={revoking === grant.client.id} onClick={() => void revoke(grant)}>
            {revoking === grant.client.id ? 'Disconnecting…' : 'Disconnect'}</Button>
        </div>)}
    </div>
  </section>
}
