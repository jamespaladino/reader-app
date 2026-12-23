// The Usage tab of the Suggestions page: what each run cost. Settings has the totals and the budget.
import { useEffect, useState, type MouseEvent } from 'react'
import type { UsageSummary } from '@/ai/types'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Item, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item'
import { money } from './ai-usage'
import { ListCard } from './common'

const names: Record<string, string> = { 'classify-books': 'Classify', 'suggest-books': 'Search for books' }
const when = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// Such as "24 s" or "1 min 34 s".
export function duration(ms: number) {
  const seconds = Math.round(ms / 1000)
  return (seconds >= 60 ? Math.floor(seconds / 60) + ' min ' : '') + seconds % 60 + ' s'
}

// Loads again whenever `requests`, the number finished, goes up.
export function SuggestionsUsage({ load, requests }: { load: () => Promise<UsageSummary>; requests: number }) {
  const [usage, setUsage] = useState<UsageSummary>()
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const retry = (event: MouseEvent<HTMLElement>) => {
    // The button goes while it loads.
    event.currentTarget.closest<HTMLElement>('[role="tabpanel"]')?.focus({ preventScroll: true })
    setFailed(false)
    setTries(tries + 1)
  }

  useEffect(() => {
    let open = true
    load().then(
      next => { if (open) { setUsage(next); setFailed(false) } },
      () => { if (open) setFailed(true) })
    return () => { open = false }
  }, [load, requests, tries])

  const error = failed && <Alert>
    <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-foreground">
      Couldn’t load the latest costs.
      <Button variant="outline" onClick={retry}>Try again</Button>
    </AlertDescription>
  </Alert>
  if (!usage) return error || <p role="status" className="text-sm text-muted-foreground">Loading…</p>
  return <section aria-label="Usage" className="grid max-w-xl grid-cols-1 gap-3">
    {error}
    <p className="text-sm">{money(usage.monthUsd)} of {money(usage.limitUsd)} used this month across Holster</p>
    {usage.runs.length ? <><div role="list" aria-label="Runs"><ListCard>
      {usage.runs.map(run => <Item key={run.id} role="listitem" className="flex-nowrap rounded-none border-0 px-4 py-3">
        <ItemContent>
          <ItemTitle>{names[run.feature]}</ItemTitle>
          <ItemDescription className="line-clamp-none">
            {[when.format(new Date(run.at)), run.requests > 1 && run.requests + ' requests',
              run.inputTokens + run.outputTokens > 0 && (run.inputTokens + run.outputTokens).toLocaleString() + ' tokens',
              run.durationMs > 0 && 'AI took ' + duration(run.durationMs),
              run.stopped && 'Stopped early, cost is a maximum',
            ].filter(Boolean).join(' · ')}
          </ItemDescription>
        </ItemContent>
        {/* Always four decimals, so runs that cost fractions of a cent can be compared. */}
        <span className="text-sm font-medium tabular-nums">${run.costUsd.toFixed(4)}</span>
      </Item>)}
    </ListCard></div>
      <p className="text-sm text-muted-foreground">Estimates from Anthropic’s prices, not your invoice.</p>
    </> : <p className="text-sm text-muted-foreground">No paid runs yet.</p>}
  </section>
}
