// Loads the renderer for styled notes the first time there are notes to show. The Notebook waits for it along with the
// notes, so they never change after they appear. If it can't load, notes show as plain text.
import { useState, type ComponentProps } from 'react'
import { plainText } from '@/notebook/markdown'
import type { NoteText as Text } from './note-text'
import { noteText } from './note-styles'

let loaded: typeof Text | undefined
export async function loadNoteText() {
  try { loaded ??= (await import('./note-text')).NoteText } catch { /* offline: plain text */ }
}

export function NoteText(props: ComponentProps<typeof Text>) {
  // Kept from the first render, so a note on the page doesn't change under the reader.
  const [Styled] = useState(() => loaded)
  return Styled ? <Styled {...props} /> : <div className={noteText + ' preserve-lines'}>{plainText(props.text)}</div>
}
