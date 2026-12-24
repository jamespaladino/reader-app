// The last section of Settings, for signed-in readers: a single row, so its title is a row's title.
import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { deleteAccount } from '@/delete-account'
import { supabase } from '@/store'
import { errorMessage } from './book-forms'
import { ConfirmDelete } from './common'

export function DeleteAccountSettings({ userId }: { userId: string }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function confirm() {
    if (!supabase) return
    setBusy(true)
    setError('')
    // Signing out at the end replaces this page with the sign-in screen.
    try { await deleteAccount(supabase, userId); window.location.hash = 'all' }
    catch (cause) { setError(errorMessage(cause)); setBusy(false) }
  }

  return <section>
    <div className="settings-data-rows">
      <div className="settings-data-row">
        <div><h2 className="settings-item-title">Delete account</h2><p>Permanently delete your account and its data</p></div>
        <Button variant="destructive" onClick={() => { setError(''); setAsking(true) }}><Trash2 /> Delete account</Button>
      </div>
    </div>
    {asking && <ConfirmDelete title="Delete your account?" action="Delete account" busy={busy} error={error}
      description="This deletes your library, notes, photos and conversations, and disconnects your apps. It can’t be undone."
      close={() => setAsking(false)} confirm={() => void confirm()} />}
  </section>
}
