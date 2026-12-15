// The Actions menu for selected books, in the Library and on the import's Review step. It lists the statuses, then the
// page's own commands. Choosing Read opens a second pane with only the completion year or date, and Back.
import { ChevronLeft } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Command } from '@/components/ui/command'
import { statuses, type Reading, type Status } from '../library'
import { Completion } from './book-forms'
import { CommandPalette, CommandResults, CommandRow, CommandSection } from './command'
import { statusIcons } from './status-icons'

export function BulkActions({ title, count, status, completion, setStatus, changeCompletion, close, children }: {
  title: string; count: number
  // The selected books' status, or empty when they don't share one; and the completion of those marked Read.
  status: Status | ''; completion: Reading
  setStatus: (status: Status) => void; changeCompletion: (patch: Partial<Reading>) => void
  close: () => void; children?: ReactNode
}) {
  const [completing, setCompleting] = useState(false)
  function choose(next: Status) {
    if (next !== status) setStatus(next)
    if (next === 'finished') setCompleting(true)
    else close()
  }
  return <CommandPalette open onOpenChange={open => { if (!open) close() }} title={title}
    description={completing ? 'Choose a completion year or date for the selected books.' : 'Choose an action for the selected books.'}>
    {/* No search field: the root takes focus, so the arrow keys still move through the actions. */}
    <Command label={title} tabIndex={0} className="outline-none">
      <CommandResults className="pt-1">
        {completing
          // Choosing Read opens a pane with only the completion year or date, and Back to the actions.
          ? <>
            <Button variant="ghost" size="xs" onClick={() => setCompleting(false)}><ChevronLeft data-icon="inline-start" />Back</Button>
            <div className="px-2 pt-2 pb-2"><Completion reading={completion} change={changeCompletion} /></div>
          </>
          : <>
            <CommandSection heading="Status">
              {(Object.entries(statuses) as [Status, string][]).map(([value, label]) => {
                const Icon = statusIcons[value]
                // The selected books' shared status is checked. Read stays available when every book is already Read, to
                // change their completion year or date.
                return <CommandRow key={value} value={label} keywords={['reading status']} data-checked={status === value}
                  disabled={value !== 'finished' && status === value} onSelect={() => choose(value)}>
                  <Icon />{label}
                </CommandRow>
              })}
            </CommandSection>
            {children}
          </>}
      </CommandResults>
    </Command>
  </CommandPalette>
}
