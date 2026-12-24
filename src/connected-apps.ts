// Apps can register again each time they reconnect, so one app may hold several connections. Settings shows it once.
import type { OAuthGrant } from '@supabase/supabase-js'

export type ConnectedApp = { key: string; name: string; uri?: string; connectedAt: string; clientIds: string[] }

// Latest first. Apps that gave no name can't be told apart, so each stays on its own.
export function groupByApp(grants: OAuthGrant[]): ConnectedApp[] {
  const apps = new Map<string, ConnectedApp>()
  for (const { client, granted_at } of [...grants].sort((a, b) => Date.parse(b.granted_at) - Date.parse(a.granted_at))) {
    const name = client.name?.trim() ?? ''
    const key = name ? 'name:' + name.toLowerCase() : 'id:' + client.id
    const app = apps.get(key)
    if (app) app.clientIds.push(client.id)
    else apps.set(key, { key, name, uri: client.uri, connectedAt: granted_at, clientIds: [client.id] })
  }
  return [...apps.values()]
}
