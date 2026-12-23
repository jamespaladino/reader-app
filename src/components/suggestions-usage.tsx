// The Usage tab of the Suggestions page: what each run cost. Settings has the totals and the budget.
import { useEffect, useState } from 'react'
import type { UsageSummary } from '@/ai/types'
import { Item, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item'
import { money } from './ai-usage'
import { ListCard } from './common'

const names: Record<string, string> = { 'classify-books': 'Classify', 'suggest-books': 'Search for books' }
const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// `progress` changes as requests finish, which loads the costs again.
export function SuggestionsUsage({ load, progress }: { load: () => Promise<UsageSummary>; progress?: number }) {
  const [usage, setUsage] = useState<UsageSummary>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    let open = true
    load().then(
      next => { if (open) { setUsage(next); setError(undefined) } },
      cause => { if (open) setError(cause instanceof Error ? cause.message : 'Could not load usage.') })
    return () => { open = false }
  }, [load, progress])

  if (error) return <p role="alert" className="text-sm text-muted-foreground">{error}</p>
  if (!usage) return <p role="status" className="text-sm text-muted-foreground">Loading…</p>
  return <section aria-label="Usage" className="grid max-w-xl grid-cols-1 gap-3">
    <p className="text-sm">{money(usage.monthUsd)} of {money(usage.limitUsd)} used this month across Holster</p>
    {usage.runs.length ? <ListCard>
      {usage.runs.map(run => <Item key={run.id} role="group" aria-label={names[run.feature]} className="flex-nowrap rounded-none border-0 px-4 py-3">
        <ItemContent>
          <ItemTitle>{names[run.feature]}</ItemTitle>
          <ItemDescription className="line-clamp-none">
            {[when.format(new Date(run.at)), run.requests > 1 && run.requests + ' requests',
              run.stopped ? 'Stopped early, so this is the most it could cost' : (run.inputTokens + run.outputTokens).toLocaleString() + ' tokens',
            ].filter(Boolean).join(' · ')}
          </ItemDescription>
        </ItemContent>
        {/* Always four decimals, so runs that cost fractions of a cent can be compared. */}
        <span className="text-sm font-medium tabular-nums">${run.costUsd.toFixed(4)}</span>
      </Item>)}
    </ListCard> : <p className="text-sm text-muted-foreground">No paid runs yet.</p>}
    <p className="text-sm text-muted-foreground">Estimates from Anthropic’s prices, not your invoice.</p>
  </section>
}
