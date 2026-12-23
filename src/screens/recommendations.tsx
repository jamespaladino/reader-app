import { useMemo } from 'react'
import { SuggestionsPage } from '@/components/suggestions-page'
import { sampleSetup } from '@/suggestions/sample'
import { useSuggestions } from '@/suggestions/use-suggestions'

export function RecommendationsScreen({ state }: { state: string }) {
  const { entries, services, start } = useMemo(() => sampleSetup(state), [state])
  // As in the app, phones show panes as pages here.
  return <main className="main-content"><SuggestionsPage model={useSuggestions(entries, services, start)} /><div id="entry-page-root" /></main>
}
