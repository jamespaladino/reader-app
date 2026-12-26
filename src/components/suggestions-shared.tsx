// Shared by the Recommendations and Admin pages.
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import type { SuggestionsModel } from '@/suggestions/types'

export const count = (n: number) => n + (n === 1 ? ' book' : ' books')

export function ModelError({ model }: { model: SuggestionsModel }) {
  return model.error && <Alert>
    <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-foreground">
      {model.error}
      {model.retry && <Button variant="outline" onClick={model.retry}>Try again</Button>}
    </AlertDescription>
  </Alert>
}

export function LeftOut({ books }: { books: number }) {
  return books > 0 && <p className="text-sm text-muted-foreground">{count(books)} left out: no match on Open Library.</p>
}
