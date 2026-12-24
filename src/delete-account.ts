// Deletes the reader's account and everything kept for it: photo files, then the account with all its rows
// (supabase/migrations/009_delete_account.sql), then what this browser saved for it.
import type { SupabaseClient } from '@supabase/supabase-js'
import { assetBucket } from './notebook/supabase'

const pageSize = 100

export async function deleteAccount(client: SupabaseClient, userId: string, storage: Storage = localStorage) {
  const verify = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message) }
  // Asks first whether the account can be deleted, so a refusal comes before any photo is gone.
  verify(await client.rpc('delete_account', { confirmed: false }))
  const photos = client.storage.from(assetBucket)
  for (;;) {
    const listed = await photos.list(userId, { limit: pageSize })
    verify(listed)
    if (!listed.data?.length) break
    const removed = await photos.remove(listed.data.map(file => userId + '/' + file.name))
    verify(removed)
    // Storage skips files it can't remove without an error, which would otherwise repeat forever.
    if (!removed.data?.length) throw new Error('Your photos could not be deleted. Try again.')
  }
  verify(await client.rpc('delete_account', { confirmed: true }))
  // The account is gone, so nothing after this may stop the reader being signed out. Its sign-in no longer exists on the
  // server, so only this browser's copy is cleared.
  await client.auth.signOut({ scope: 'local' }).catch(() => undefined)
  try {
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
    for (const key of keys) if (key?.startsWith('holster-') && key.endsWith(':' + userId)) storage.removeItem(key)
  } catch { /* storage is blocked, so nothing was saved */ }
}
