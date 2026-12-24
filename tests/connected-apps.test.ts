import type { OAuthGrant } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { groupByApp } from '../src/connected-apps'

const grant = (id: string, name: string, granted_at: string) => ({ client: { id, name, uri: '', logo_uri: '' }, scopes: [], granted_at }) as unknown as OAuthGrant

describe('connected apps', () => {
  it('lists each app once, by its latest connection, holding all of them', () => {
    const apps = groupByApp([grant('a', 'ChatGPT', '2026-12-13T10:00:00Z'), grant('b', 'Claude', '2026-12-23T09:00:00Z'),
      grant('c', 'claude ', '2026-12-23T19:00:00Z'), grant('d', 'ChatGPT', '2026-12-22T10:00:00Z')])
    expect(apps.map(({ name, connectedAt, clientIds }) => [name, connectedAt, clientIds])).toEqual([
      ['claude', '2026-12-23T19:00:00Z', ['c', 'b']], ['ChatGPT', '2026-12-22T10:00:00Z', ['d', 'a']]])
  })

  it('keeps apps with no name apart', () => {
    expect(groupByApp([grant('a', '', '2026-12-13T10:00:00Z'), grant('b', '', '2026-12-14T10:00:00Z')])).toHaveLength(2)
  })
})
