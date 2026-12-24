import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { deleteAccount } from '../src/delete-account'

function setup({ files = 0, refuse = '', stuck = false } = {}) {
  const did: string[] = []
  let photos = Array.from({ length: files }, (_, index) => index + '.jpg')
  const client = {
    rpc: async (name: string, { confirmed }: { confirmed: boolean }) => {
      did.push(name + (confirmed ? '' : '?'))
      return { error: refuse ? { message: refuse } : null }
    },
    storage: { from: () => ({
      list: async (_folder: string, { limit }: { limit: number }) => ({ data: photos.slice(0, limit).map(name => ({ name })), error: null }),
      remove: async (paths: string[]) => {
        did.push('remove ' + paths.length)
        if (stuck) return { data: [], error: null }
        photos = photos.filter(name => !paths.includes('me/' + name))
        return { data: paths, error: null }
      },
    }) },
    auth: { signOut: async ({ scope }: { scope: string }) => { did.push('sign out ' + scope); return { error: null } } },
  } as unknown as SupabaseClient
  const values = new Map([['holster-suggestions-v1:me', '1'], ['holster-recent-books-v1:me', '1'], ['holster-suggestions-v1:other', '1'], ['holster-theme', 'dark']])
  const storage = { get length() { return values.size }, key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => { values.delete(key) } } as Storage
  return { client, storage, did, saved: () => [...values.keys()] }
}

describe('deleting an account', () => {
  it('removes every photo, then the account, then what this browser kept for it', async () => {
    const { client, storage, did, saved } = setup({ files: 130 })
    await deleteAccount(client, 'me', storage)
    expect(did).toEqual(['delete_account?', 'remove 100', 'remove 30', 'delete_account', 'sign out local'])
    expect(saved()).toEqual(['holster-suggestions-v1:other', 'holster-theme'])
  })

  it('leaves everything alone when the account can’t be deleted', async () => {
    const { client, storage, did, saved } = setup({ files: 3, refuse: 'No.' })
    await expect(deleteAccount(client, 'me', storage)).rejects.toThrow('No.')
    expect(did).toEqual(['delete_account?'])
    expect(saved()).toHaveLength(4)
  })

  it('keeps the account when its photos can’t be removed', async () => {
    const { client, storage, did } = setup({ files: 3, stuck: true })
    await expect(deleteAccount(client, 'me', storage)).rejects.toThrow('photos')
    expect(did).toEqual(['delete_account?', 'remove 3'])
  })
})
