// Holster as an OAuth provider for its hosted MCP server (server/remote-mcp.ts): the consent screen Supabase Auth sends
// readers to when an app such as Claude asks to read their library, and the Settings section listing connected apps.
import { useEffect, useState, type ReactNode } from 'react'
import { MoreHorizontal, Unplug, X } from 'lucide-react'
import { toast } from 'sonner'
import type { OAuthAuthorizationDetails, OAuthGrant } from '@supabase/supabase-js'
import { groupByApp, type ConnectedApp } from '@/connected-apps'
import { supabase } from '@/store'
import { errorMessage } from './book-forms'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { chatGPTLogo, claudeCodeLogo, claudeLogo, geminiLogo } from './app-logos'
import { Menu } from './common'
import { SettingsHeader } from './settings-page'
import { Spinner } from '@/components/ui/spinner'

// The address MCP clients connect to: the `holster-mcp` Edge Function.
export const mcpServerUrl = import.meta.env.VITE_SUPABASE_URL ? import.meta.env.VITE_SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/holster-mcp' : ''

// Supabase Auth sends readers to /oauth/consent/index.html?authorization_id=…; public/oauth/consent/index.html forwards that to
// the #oauth/consent?authorization_id=… route.
export const consentRoute = 'oauth/consent'
export function authorizationIdFrom(route: string) {
  return new URLSearchParams(route.split('?')[1] ?? '').get('authorization_id') ?? ''
}

const host = (url: string) => { try { return new URL(url).host } catch { return url } }

async function copy(text: string, done: string) {
  try { await navigator.clipboard.writeText(text); toast.success(done) }
  catch { toast.error('Copying isn’t available here.', { description: text }) }
}

// Each app's own link for adding an MCP server, with Holster filled in; the app asks before adding it. ChatGPT's page can't be
// filled in, so the address is copied for pasting there. Gemini CLI has no link, so its command is copied.
const claudeCodePrompt = `Run "claude mcp add --transport http --scope user holster ${mcpServerUrl}", then tell me to use /mcp to sign in to Holster.`
const clients: { name: string; logo: ReactNode; href?: string; copy?: { text: string; done: string } }[] = [
  { name: 'Claude', logo: claudeLogo, href: 'https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Holster&connectorUrl=' + encodeURIComponent(mcpServerUrl) },
  { name: 'Claude Code', logo: claudeCodeLogo, href: 'claude-cli://open?q=' + encodeURIComponent(claudeCodePrompt) },
  { name: 'ChatGPT', logo: chatGPTLogo, href: 'https://chatgpt.com/plugins', copy: { text: mcpServerUrl, done: 'Address copied. In ChatGPT, select + then Add custom MCP server.' } },
  { name: 'Gemini CLI', logo: geminiLogo, copy: { text: `gemini mcp add --transport http --scope user holster ${mcpServerUrl}`, done: 'Command copied. Paste it into a terminal.' } },
]

// Apps choose the name they connect with, so only the start is compared. Gemini connects as Google.
const logoFor = (name: string) => /^claude code/i.test(name) ? claudeCodeLogo : /^claude/i.test(name) ? claudeLogo : /^(chatgpt|openai)/i.test(name) ? chatGPTLogo
  : /^(gemini|google)/i.test(name) ? geminiLogo : <Unplug aria-hidden="true" />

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
    <CardHeader>{brand}<CardTitle className="mt-4"><h1>{details ? `Connect ${name} to Holster` : 'Connect an app to Holster'}</h1></CardTitle>
      {details && <CardDescription>Signed in as {details.user.email}</CardDescription>}
    </CardHeader>
    <CardContent className="flex flex-col gap-3 text-sm">
      {error ? <p className="error" role="alert">{error}</p>
        : !details ? <p role="status" className="flex items-center gap-2 text-muted-foreground"><Spinner /> Loading the request…</p>
        : <>
          <p>{name} will be able to <strong>read</strong> your library (books, statuses, ratings and reading dates, notes, and conversations with the reading companion) and <strong>add notes</strong> to your books when you ask it to. It can't change or delete anything.</p>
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

  // Removes every connection the app holds. Any that fail stay listed, to try again.
  async function disconnect(app: ConnectedApp) {
    if (!supabase) return
    const { oauth } = supabase.auth
    setRevoking(app.key)
    const results = await Promise.all(app.clientIds.map(async clientId => ({ clientId, error: (await oauth.revokeGrant({ clientId })).error })))
    setRevoking('')
    const gone = results.filter(result => !result.error).map(result => result.clientId)
    setGrants(current => current?.filter(grant => !gone.includes(grant.client.id)))
    const failed = results.find(result => result.error)
    if (failed) toast.error(errorMessage(failed.error))
    else toast.success(`Disconnected ${app.name || 'the app'}.`)
  }

  return <section>
    <SettingsHeader title="MCP" description="Let an AI app read your library, recommend books and add notes." />
    {error ? <p role="alert" className="text-sm text-muted-foreground">{error}</p>
      : !grants ? <p role="status" className="text-sm text-muted-foreground">Loading…</p>
      : grants.length > 0 && <ul aria-label="Connected" className="settings-data-rows">
        {groupByApp(grants).map(app => {
          const name = app.name || 'Unnamed app'
          return <li key={app.key} className="flex items-center gap-4 py-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-muted [&_svg]:size-5">{logoFor(app.name)}</span>
            <div className="min-w-0 flex-1">
              <h3 className="settings-item-title truncate">{name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{revoking === app.key ? 'Disconnecting…'
                : 'Last connected ' + new Date(app.connectedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
            </div>
            <Menu label={name + ' actions'} tooltip="More" trigger={<MoreHorizontal />} disabled={revoking === app.key}>
              <DropdownMenuItem variant="destructive" onSelect={() => void disconnect(app)}><X />Disconnect</DropdownMenuItem>
            </Menu>
          </li>
        })}
      </ul>}
    <div className="mt-2 grid w-full gap-4">
      <h3 className="settings-item-title">Connect an app</h3>
      <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4">
        {clients.map(({ name, logo, href, copy: copied }) => {
          const onClick = copied && (() => void copy(copied.text, copied.done))
          const tile = 'h-auto min-h-24 flex-col gap-3 [&_svg]:size-6!'
          return href
            ? <Button key={name} asChild variant="outline" className={tile}>
              <a href={href} onClick={onClick} {...href.startsWith('https:') && { target: '_blank', rel: 'noreferrer' }}>{logo}{name}</a></Button>
            : <Button key={name} variant="outline" className={tile} onClick={onClick}>{logo}{name}</Button>
        })}
      </div>
    </div>
  </section>
}
