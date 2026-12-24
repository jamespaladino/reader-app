// The Admin page: what the Recommendations page is based on and what it costs, for whoever runs the experiment.
import { useId, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { NutritionRow, SuggestionsModel } from '@/suggestions/types'
import { ArchetypeWeightRows } from './archetype-weights'
import { Cover, ListCard, Modal, Page, PageLoader } from './common'
import { Benefits, greyscale, Mix } from './suggested-book'
import { SuggestionsRules } from './suggestions-rules'
import { SuggestionsRuns } from './suggestions-runs'
import { count, LeftOut, ModelError } from './suggestions-shared'

// A published build leaves out Runs and Rules.
const testing = import.meta.env.DEV

// Not a stop of its own when tabbing, but focus lands here when a Try again button goes.
const panel = { tabIndex: -1, className: 'rounded-lg text-base focus-visible:ring-1 focus-visible:ring-ring' }

export function SuggestionsAdmin({ model, tab = 'insights' }: { model: SuggestionsModel; tab?: 'insights' | 'runs' | 'rules' }) {
  if (model.loading) return <Page title="Admin"><PageLoader label="Loading your reading…" /></Page>
  return <Page title="Admin" className={greyscale}>
    <div className="grid grid-cols-1 gap-6">
      <ModelError model={model} />
      <Tabs defaultValue={tab} className="gap-6">
        <TabsList>
          <TabsTrigger value="insights">Insights</TabsTrigger>
          {testing && <><TabsTrigger value="runs">Runs</TabsTrigger>
            <TabsTrigger value="rules">Rules</TabsTrigger></>}
        </TabsList>
        <TabsContent value="insights" {...panel}><Nutrition model={model} /></TabsContent>
        {testing && <><TabsContent value="runs" {...panel}><SuggestionsRuns model={model} /></TabsContent>
          <TabsContent value="rules" {...panel}><SuggestionsRules /></TabsContent></>}
      </Tabs>
    </div>
  </Page>
}

function Nutrition({ model }: { model: SuggestionsModel }) {
  const heading = useId()
  const [open, setOpen] = useState<string>()
  const row = model.rows.find(item => item.label === open)
  const { rows, unmatched } = model

  if (!rows.length) return <div className="grid gap-3">
    <p className="text-sm text-muted-foreground">No books classified yet.</p>
    <LeftOut books={unmatched} />
  </div>

  return <section aria-labelledby={heading} className="grid grid-cols-1 gap-3">
    <h2 id={heading} className="text-2xl">Reading nutrition</h2>

    <div className="@container">
      <ListCard>
        {rows.map(item => <Item asChild key={item.label} className="rounded-none border-0 px-4 py-3 text-left hover:bg-muted focus-visible:bg-muted">
          <button type="button" onClick={() => setOpen(item.label)}>
            <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 @lg:grid-cols-[5.5rem_4.5rem_minmax(0,1fr)]">
              <span className="font-medium tabular-nums">{item.label}</span>
              <span className="text-sm text-muted-foreground tabular-nums">{count(item.books.length)}</span>
              <Mix weights={item.weights} className="col-span-full @lg:col-span-1" />
            </span>
            <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
          </button>
        </Item>)}
      </ListCard>
    </div>

    <LeftOut books={unmatched} />

    {row && <RowBooks row={row} close={() => setOpen(undefined)} />}
  </section>
}

// A row's books, and one book's classification in the same dialog.
function RowBooks({ row, close }: { row: NutritionRow; close: () => void }) {
  const [chosen, setChosen] = useState<string>()
  // The book just left, which takes focus again on the way back.
  const [last, setLast] = useState<string>()
  const selected = row.books.find(({ entry }) => entry.id === chosen)
  const title = selected ? selected.entry.book.title : row.label
  const description = selected ? selected.entry.book.authors.join(', ') || 'Unknown author' : count(row.books.length)

  return <Modal title={title} description={description} close={close}>
    <div className={greyscale}>
      {selected ? <div className="grid justify-items-start gap-4">
        <Button variant="ghost" className="-ml-2.5" autoFocus onClick={() => setChosen(undefined)}><ChevronLeft />All books</Button>
        <div className="w-full"><ArchetypeWeightRows weights={selected.classification.weights} /></div>
        <Benefits benefits={selected.classification.benefits} />
        <p role="note" aria-label="Rationale" className="text-sm">{selected.classification.rationale}</p>
      </div>
      : <ItemGroup aria-label="Books" className="gap-1 has-data-[size=sm]:gap-1">
        {row.books.map(({ entry }) => <div role="listitem" key={entry.id}>
          <Item asChild size="sm" className="text-left hover:bg-muted focus-visible:bg-muted">
            <button type="button" autoFocus={entry.id === last} onClick={() => { setChosen(entry.id); setLast(entry.id) }}>
              <ItemMedia className="self-center!"><Cover book={entry.book} size="sm" /></ItemMedia>
              <ItemContent className="min-w-0">
                <ItemTitle className="wrap-anywhere">{entry.book.title}</ItemTitle>
                <ItemDescription>{entry.book.authors.join(', ') || 'Unknown author'}</ItemDescription>
              </ItemContent>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
            </button>
          </Item>
        </div>)}
      </ItemGroup>}
    </div>
  </Modal>
}
