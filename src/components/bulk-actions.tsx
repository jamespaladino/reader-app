// The Actions menu for selected books, in the Library and on the import's Review step. It lists the statuses, then the
// page's own commands. Choosing Read opens the date and rating, as when marking one book.
import { useState, type ReactNode } from 'react'
import { Command } from '@/components/ui/command'
import { statuses, type Reading, type Status } from '../library'
import { CommandPalette, CommandResults, CommandRow, CommandSection } from './command'
import { ReadStep } from './mark-book'
import { statusIcons } from './status-icons'

export function BulkActions({ title, count, status, completion, setStatus, changeCompletion, close, children }: {
  title: string; count: number
  // The selected books' status, or empty when they don't share one; and the date and rating of those marked Read.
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
    description={completing ? 'Choose a date and rating for the selected books.' : 'Choose an action for the selected books.'}>
    {/* Outside the Command, which would take the arrow keys from the year. */}
    {completing ? <div className="p-4"><ReadStep reading={completion} change={changeCompletion} back={() => setCompleting(false)} close={close} /></div>
      // No search field: the root takes focus, so the arrow keys still move through the actions.
      : <Command label={title} tabIndex={0} className="outline-none">
        <CommandResults className="pt-1">
          <CommandSection heading="Status">
            {(Object.entries(statuses) as [Status, string][]).map(([value, label]) => {
              const Icon = statusIcons[value]
              // The selected books' shared status is checked. Read stays available when every book is already Read, to
              // change their date or rating.
              return <CommandRow key={value} value={label} keywords={['reading status']} data-checked={status === value}
                disabled={value !== 'finished' && status === value} onSelect={() => choose(value)}>
                <Icon />{label}
              </CommandRow>
            })}
          </CommandSection>
          {children}
        </CommandResults>
      </Command>}
  </CommandPalette>
}
