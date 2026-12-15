// Saving a note from the MCP servers writes the same Notebook rows as the app's Note, as the signed-in reader.
import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { supabaseSource } from '../server/library-source.ts'

// Just enough of a Supabase client for inserting rows and reading one back by id.
function fakeClient() {
  const tables = new Map<string, Record<string, unknown>[]>()
  const rows = (name: string) => tables.get(name) ?? tables.set(name, []).get(name)!
  const client = {
    from: (name: string) => ({
      insert: async (row: Record<string, unknown>) => { rows(name).push(row); return { data: null, error: null } },
      select: () => ({
        eq: (column: string, value: unknown) => ({
          maybeSingle: async () => ({ data: rows(name).find(row => row[column] === value) ?? null, error: null }),
        }),
      }),
    }),
  }
  return { client: client as unknown as SupabaseClient, tables }
}

describe('supabaseSource.addNote', () => {
  it('saves a passage and a Notebook entry for the book, titled from the text', async () => {
    const { client, tables } = fakeClient()
    const source = supabaseSource(client, { userId: async () => 'user-1' })
    const note = await source.addNote({ bookId: 'book-1', text: 'Losing well is how you learn.', pageNumber: 30 })

    const [passage] = tables.get('notebook_passages')!
    expect(passage).toMatchObject({ user_id: 'user-1', user_book_id: 'book-1', corrected_text: 'Losing well is how you learn.', page_number: 30, capture_method: 'paste-text' })
    const [entry] = tables.get('notebook_entries')!
    expect(entry).toMatchObject({ user_id: 'user-1', user_book_id: 'book-1', type: 'highlight', passage_ids: [passage.id], title: 'Losing well is how you learn.' })
    expect(note).toEqual({ id: entry.id, title: 'Losing well is how you learn.' })
  })

  it('refuses an empty note', async () => {
    const { client, tables } = fakeClient()
    await expect(supabaseSource(client, { userId: async () => 'user-1' }).addNote({ bookId: 'book-1', text: '   ' })).rejects.toThrow()
    expect(tables.get('notebook_passages') ?? []).toEqual([])
  })
})
