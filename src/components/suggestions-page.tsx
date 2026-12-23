// The Suggestions page (see SPEC.md). It shows a SuggestionsModel and holds no logic of its own.
import type { SuggestionsModel } from '@/suggestions/types'
import { Page } from './common'

export function SuggestionsPage({ model }: { model: SuggestionsModel }) {
  return <Page title="Suggestions"><pre>{JSON.stringify(model, null, 1)}</pre></Page>
}
