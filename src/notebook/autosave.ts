// Saves a note as it's written. The first save creates it; later ones update it, one at a time, always with the newest text.
import { deriveTitle, isDerivedTitle, type NewPassage, type NotebookRepository } from './repository'
import type { NotebookEntry, Passage } from './types'

export type NoteDraft = NewPassage
export type SavedNote = { entry: NotebookEntry; passage: Passage }

export function noteSaver(notebook: NotebookRepository, start?: { entry: NotebookEntry; passage?: Passage }) {
  let entry = start?.entry, passage = start?.passage
  let pending: NoteDraft | undefined, running: Promise<void> | undefined, removed = false
  // Notes to delete once their replacement is saved: one whose book was changed.
  const replaced: string[] = []

  async function write({ bookId, captureMethod, ...content }: NoteDraft) {
    if (!content.correctedText.trim()) {
      // A new note that's emptied again goes. A saved one keeps its last text: Delete is how to remove it.
      if (entry && !start) { await notebook.deleteEntry(entry.id); entry = passage = undefined }
      return
    }
    if (entry && entry.bookId !== bookId) { replaced.push(entry.id); entry = passage = undefined }
    const derived = !entry || isDerivedTitle(entry, passage)
    passage = passage ? await notebook.updatePassage(passage.id, content) : await notebook.createPassage({ bookId, captureMethod, ...content })
    const title = derived ? deriveTitle(passage.correctedText) : entry!.title
    entry = entry ? await notebook.updateEntry(entry.id, { title, passageIds: [passage.id] })
      : await notebook.createEntry({ bookId, passageIds: [passage.id] })
    while (replaced.length) { await notebook.deleteEntry(replaced[0]); replaced.shift() }
  }

  async function run() {
    while (pending && !removed) {
      const next = pending
      pending = undefined
      try { await write(next) } catch (cause) { pending ??= next; throw cause }
    }
  }
  function flush(): Promise<void> {
    if (running) return running.then(flush, flush)
    running = run().finally(() => { running = undefined })
    return running
  }

  return {
    save(draft: NoteDraft) { pending = draft; return flush() },
    current: (): SavedNote | undefined => entry && passage && { entry, passage },
    async remove() {
      removed = true
      await running?.catch(() => undefined)
      try { if (entry) await notebook.deleteEntry(entry.id) } catch (cause) { removed = false; throw cause }
    },
  }
}
