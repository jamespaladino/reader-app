// The classifications every account shares, one per Open Library work (supabase/migrations/008). Shared by the page and the MCP
// server, so keep it free of browser- or Node-only code.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Classification } from './types.ts'

export interface ClassificationStore {
  load(workIds: string[]): Promise<Record<string, Classification>>
  // Saves the ones that are new, and returns what's stored for all of them.
  save(items: Record<string, Classification>): Promise<Record<string, Classification>>
}

type Row = { work_id: string; artist: number; warrior: number; philosopher: number; benefits: string[]; rationale: string; model: string }

export function classificationTable(client: SupabaseClient): ClassificationStore {
  const check = (error: { code?: string; message: string } | null) => {
    if (!error) return
    // The table doesn't exist until migration 008 is run.
    if (error.code === 'PGRST205' || error.code === '42P01') throw new Error('Run migration 008 in Supabase to turn on recommendations.')
    throw new Error(error.message)
  }
  const store: ClassificationStore = {
    async load(ids) {
      const found: Record<string, Classification> = {}
      for (let start = 0; start < ids.length; start += 100) {
        const { data, error } = await client.from('book_classifications')
          .select('work_id,artist,warrior,philosopher,benefits,rationale,model').in('work_id', ids.slice(start, start + 100))
        check(error)
        for (const row of (data ?? []) as Row[]) found[row.work_id] = { benefits: row.benefits, rationale: row.rationale, model: row.model,
          weights: { Artist: row.artist, Warrior: row.warrior, Philosopher: row.philosopher } }
      }
      return found
    },
    async save(items) {
      const rows: Row[] = Object.entries(items).map(([work_id, { weights, benefits, rationale, model }]) =>
        ({ work_id, artist: weights.Artist, warrior: weights.Warrior, philosopher: weights.Philosopher, benefits, rationale, model }))
      if (!rows.length) return {}
      check((await client.from('book_classifications').upsert(rows, { onConflict: 'work_id', ignoreDuplicates: true })).error)
      return store.load(Object.keys(items))
    },
  }
  return store
}
