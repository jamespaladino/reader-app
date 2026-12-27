import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it, vi } from 'vitest'
import { noteSaver, type NoteDraft } from '../src/notebook/autosave'
import { createLocalNotebook } from '../src/notebook/local'

const open = () => createLocalNotebook('test', { factory: new IDBFactory(), storage: { getItem: () => null } })
const draft = (correctedText: string, bookId = 'a'): NoteDraft => ({ bookId, correctedText, captureMethod: 'manual' })
async function texts(notebook: ReturnType<typeof open>, bookId = 'a') {
  const entries = await notebook.listEntries(bookId)
  return (await notebook.getPassages(entries.flatMap(entry => entry.passageIds))).map(passage => passage.correctedText)
}

describe('saving a note as it is written', () => {
  it('creates one note, then updates it and its title', async () => {
    const notebook = open(), saver = noteSaver(notebook)
    await saver.save(draft(''))
    expect(await texts(notebook)).toEqual([])
    await saver.save(draft('First'))
    await saver.save(draft('First thought'))
    expect(await texts(notebook)).toEqual(['First thought'])
    expect(saver.current()?.entry.title).toBe('First thought')
  })

  it('makes one note when saves overlap, ending with the newest text', async () => {
    const notebook = open(), saver = noteSaver(notebook)
    await Promise.all(['a', 'ab', 'abc'].map(text => saver.save(draft(text))))
    expect(await texts(notebook)).toEqual(['abc'])
  })

  it('carries on after a failed save without making a second note', async () => {
    const notebook = open(), saver = noteSaver(notebook)
    vi.spyOn(notebook, 'createEntry').mockRejectedValueOnce(new Error('Offline'))
    await expect(saver.save(draft('One'))).rejects.toThrow('Offline')
    await saver.save(draft('One two'))
    expect(await texts(notebook)).toEqual(['One two'])
  })

  it('removes a new note that is emptied, and keeps a saved one', async () => {
    const notebook = open(), saver = noteSaver(notebook)
    await saver.save(draft('Never mind'))
    await saver.save(draft(' '))
    expect(await texts(notebook)).toEqual([])
    await saver.save(draft('Kept'))
    await noteSaver(notebook, saver.current()).save(draft(''))
    expect(await texts(notebook)).toEqual(['Kept'])
  })

  it('moves the note when its book changes', async () => {
    const notebook = open(), saver = noteSaver(notebook)
    await saver.save(draft('Moved'))
    await saver.save(draft('Moved', 'b'))
    expect(await texts(notebook)).toEqual([])
    expect(await texts(notebook, 'b')).toEqual(['Moved'])
  })

  it('keeps a title the reader chose', async () => {
    const notebook = open()
    const passage = await notebook.createPassage(draft('Text'))
    const entry = await notebook.createEntry({ bookId: 'a', passageIds: [passage.id], title: 'Mine' })
    const saver = noteSaver(notebook, { entry, passage })
    await saver.save(draft('New text'))
    expect(saver.current()?.entry.title).toBe('Mine')
  })

  it('deletes the note, even while it is being saved', async () => {
    const notebook = open(), saver = noteSaver(notebook)
    const saving = saver.save(draft('Gone'))
    await saver.remove()
    await saving
    expect(await texts(notebook)).toEqual([])
  })
})
