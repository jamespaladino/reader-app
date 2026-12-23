import { useMemo } from 'react'
import { SuggestionsPage } from '@/components/suggestions-page'
import { sampleSetup } from '@/suggestions/sample'
import { useSuggestions } from '@/suggestions/use-suggestions'

export function SuggestionsScreen({ state }: { state: string }) {
  const { entries, services, start } = useMemo(() => sampleSetup(state), [state])
  return <main className="main-content"><SuggestionsPage model={useSuggestions(entries, services, start)}
    tab={state === 'insights' || state === 'diagnostics' || state === 'usage' ? state : undefined} /></main>
}
