// Classifications shared by every account, one per Open Library work (supabase/migrations/008). The demo keeps its own
// in the browser, and so does mock mode, so made-up answers never reach the shared table. A work that already has a
// classification keeps it.
import { supabase } from '../store'
import type { Classification } from './types'

export interface ClassificationStore {
  load(workIds: string[]): Promise<Record<string, Classification>>
  // Saves the ones that are new, and returns what's stored for all of them.
  save(items: Record<string, Classification>): Promise<Record<string, Classification>>
}

function createLocal(localKey: string): ClassificationStore {
  const read = () => JSON.parse(localStorage.getItem(localKey) ?? '{}') as Record<string, Classification>
  const pick = (all: Record<string, Classification>, ids: string[]) => Object.fromEntries(ids.flatMap(id => all[id] ? [[id, all[id]]] : []))
  return {
    async load(ids) { return pick(read(), ids) },
    async save(items) {
      const all = { ...items, ...read() }
      localStorage.setItem(localKey, JSON.stringify(all))
      return pick(all, Object.keys(items))
    },
  }
}

type Row = { work_id: string; artist: number; warrior: number; philosopher: number; benefits: string[]; rationale: string; model: string }

export function createClassificationStore(userId: string | undefined, mock: boolean): ClassificationStore {
  const client = supabase
  if (mock) return createLocal('holster-mock-classifications-v1')
  if (!client || !userId) return createLocal('holster-book-classifications-v1')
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
