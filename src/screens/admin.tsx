import { useMemo } from 'react'
import { SuggestionsAdmin } from '@/components/suggestions-admin'
import { sampleSetup } from '@/suggestions/sample'
import { useSuggestions } from '@/suggestions/use-suggestions'

export function AdminScreen({ state }: { state: string }) {
  const { entries, services, start } = useMemo(() => sampleSetup(state), [state])
  return <main className="main-content"><SuggestionsAdmin model={useSuggestions(entries, services, start)}
    tab={state === 'runs' || state === 'rules' ? state : undefined} /></main>
}
