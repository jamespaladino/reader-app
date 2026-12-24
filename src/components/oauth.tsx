// Holster as an OAuth provider for its hosted MCP server (server/remote-mcp.ts): the consent screen Supabase Auth sends
// readers to when an app such as Claude asks to read their library, and the Settings section listing connected apps.
import { useEffect, useState, type ReactNode } from 'react'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import type { OAuthAuthorizationDetails, OAuthGrant } from '@supabase/supabase-js'
import { groupByApp, type ConnectedApp } from '@/connected-apps'
import { supabase } from '@/store'
import { errorMessage } from './book-forms'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupTextarea } from '@/components/ui/input-group'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Modal } from './common'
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

async function copy(text: string, what: string) {
  try { await navigator.clipboard.writeText(text); toast.success(`${what} copied.`) }
  catch { toast.error('Copying isn’t available here. Select the text to copy it.') }
}

const Code = ({ children }: { children: ReactNode }) => <code className="rounded-sm bg-muted px-1 py-0.5 font-mono text-xs">{children}</code>

// Read-only text with a copy button: the server address, a command or a config snippet.
function Copyable({ value, label, multiline = false }: { value: string; label: string; multiline?: boolean }) {
  const button = <InputGroupButton size="icon-xs" aria-label={'Copy ' + label.toLowerCase()} title="Copy" onClick={() => void copy(value, label)}><Copy /></InputGroupButton>
  return multiline
    ? <InputGroup><InputGroupTextarea readOnly value={value} aria-label={label} className="font-mono text-xs" onFocus={event => event.target.select()} />
      <InputGroupAddon align="block-end" className="justify-end">{button}</InputGroupAddon></InputGroup>
    : <InputGroup><InputGroupInput readOnly value={value} aria-label={label} onFocus={event => event.target.select()} />
      <InputGroupAddon align="inline-end">{button}</InputGroupAddon></InputGroup>
}

// Where each app adds a remote MCP server. Other apps' menus change often; the steps say what to look for.
function clients(url: string): { name: string; where: ReactNode; snippet?: { label: string; value: string; multiline?: boolean } }[] {
  return [
    { name: 'Claude (web, desktop and mobile)', where: <>In claude.ai, open <strong>Settings → Connectors → Add custom connector</strong>, paste the address and select <strong>Connect</strong>. A connector added once is available in the Claude desktop and mobile apps too.</> },
    { name: 'Claude Code', where: <>Run this in a terminal, then run <Code>/mcp</Code> in a Claude Code session to sign in.</>,
      snippet: { label: 'Command', value: `claude mcp add --transport http holster ${url}` } },
    { name: 'ChatGPT', where: <>Open <strong>Settings → Apps & Connectors → Advanced settings</strong> and turn on <strong>Developer mode</strong>, then create a connector with the address and OAuth sign-in. Needs a paid plan.</> },
    { name: 'Cursor', where: <>Add this to <Code>~/.cursor/mcp.json</Code>, then sign in when Cursor asks.</>,
      snippet: { label: 'Configuration', multiline: true, value: JSON.stringify({ mcpServers: { holster: { url } } }, null, 2) } },
    { name: 'VS Code (Copilot)', where: <>Add this to <Code>.vscode/mcp.json</Code> or your user MCP configuration, then start the server and sign in.</>,
      snippet: { label: 'Configuration', multiline: true, value: JSON.stringify({ servers: { holster: { type: 'http', url } } }, null, 2) } },
    { name: 'Gemini CLI', where: <>Add this to <Code>~/.gemini/settings.json</Code>, then sign in when Gemini asks.</>,
      snippet: { label: 'Configuration', multiline: true, value: JSON.stringify({ mcpServers: { holster: { httpUrl: url } } }, null, 2) } },
  ]
}

function ConnectHelp({ close }: { close: () => void }) {
  return <Modal title="Connect an AI app" description="Any app that supports remote MCP servers with OAuth sign-in can read your library and save notes to it." wide drawer="mobile" close={close}>
    <div className="flex flex-col gap-4 text-sm">
      <ol className="flex list-decimal flex-col gap-1.5 pl-5">
        <li className="flex flex-col gap-2">In the app, add an MCP server (often called a connector) with this address:
          <Copyable value={mcpServerUrl} label="Server address" /></li>
        <li>The app opens Holster. Sign in if asked, check what it can read and select <strong>Allow</strong>.</li>
        <li>Ask about your library, such as “What did I rate highest last year?”, or ask it to save an answer as a note on a book. The app is then listed under Connected apps, where you can disconnect it.</li>
      </ol>
      <Accordion type="single" collapsible>
        {clients(mcpServerUrl).map(client => <AccordionItem key={client.name} value={client.name}>
          <AccordionTrigger>{client.name}</AccordionTrigger>
          <AccordionContent className="flex flex-col gap-3">
            <p>{client.where}</p>
            {client.snippet && <Copyable {...client.snippet} />}
          </AccordionContent>
        </AccordionItem>)}
      </Accordion>
      <p className="text-muted-foreground">Menu names in other apps change; if one doesn't match, look in its settings for MCP, Connectors or Tools. Apps that only run MCP servers on your computer can use the local server in the Holster project (see its README). In apps without MCP, paste the summary from <strong>Copy context</strong> under Import & Export.</p>
    </div>
  </Modal>
}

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
  const [helping, setHelping] = useState(false)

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
    <h2>Connected apps</h2>
    <p className="text-sm text-muted-foreground">Let an AI app such as Claude read your library. Add a custom connector with this address, then sign in when it asks.{' '}
      <Button variant="link" className="h-auto p-0 align-baseline text-[length:inherit]" onClick={() => setHelping(true)}>Learn more</Button></p>
    <div className="mt-3"><Copyable value={mcpServerUrl} label="Server address" /></div>
    <div className="settings-data-rows">
      {error ? <p role="alert" className="py-3 text-sm text-muted-foreground">{error}</p>
        : !grants ? <p role="status" className="py-3 text-sm text-muted-foreground">Loading…</p>
        : !grants.length ? <p className="py-3 text-sm text-muted-foreground">No apps are connected.</p>
        : groupByApp(grants).map(app => <div key={app.key} className="settings-data-row">
          <div><h3>{app.name || 'Unnamed app'}</h3>
            <p>Last connected {new Date(app.connectedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}{app.uri ? ' · ' + host(app.uri) : ''}</p></div>
          <Button variant="outline" disabled={revoking === app.key} onClick={() => void disconnect(app)}>
            {revoking === app.key ? 'Disconnecting…' : 'Disconnect'}</Button>
        </div>)}
    </div>
    {helping && <ConnectHelp close={() => setHelping(false)} />}
  </section>
}
