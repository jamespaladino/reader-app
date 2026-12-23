// Classifications shared by every account, one per Open Library work (supabase/migrations/008). The demo keeps its own
// in the browser, and so does mock mode, so made-up answers never reach the shared table. A work that already has a
// classification keeps it.
import { supabase } from '../store'
import { classificationTable, type ClassificationStore } from './classification-table'
import type { Classification } from './types'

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

export function createClassificationStore(userId: string | undefined, mock: boolean): ClassificationStore {
  const client = supabase
  if (mock) return createLocal('holster-mock-classifications-v1')
  if (!client || !userId) return createLocal('holster-book-classifications-v1')
  return classificationTable(client)
}
