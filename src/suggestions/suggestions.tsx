// Connects the Suggestions page to the library and the account it's opened in.
import { useMemo, useRef } from 'react'
import { SuggestionsPage } from '../components/suggestions-page'
import { blankBook, duplicate, type Entry, type Metadata, type Reading } from '../library'
import { bookDetails } from '../open-library'
import { createServices } from './services'
import { useSuggestions } from './use-suggestions'

export function Suggestions({ account, userId, entries, add, update }: {
  account: string; userId?: string; entries: Entry[]
  add: (book: Metadata, reading: Reading) => Promise<unknown>; update: (entry: Entry, reading: Partial<Reading>) => Promise<unknown>
}) {
  const library = useRef({ entries, add, update })
  library.current = { entries, add, update }
  const services = useMemo(() => createServices(account, userId, blankBook, async (book, reading) => {
    const { entries, add, update } = library.current
    const existing = entries.find(entry => duplicate(entry.book, book))
    // Already on the To Read list, so its status changes in place.
    if (existing) {
      const { status, rating, finished_at, finished_year } = reading
      if (status !== existing.status) await update(existing, { status, rating, finished_at, finished_year })
      return
    }
    // The description and subjects, as when adding a book from search. The book is added without them if that fails.
    await add(await bookDetails({ book }).catch(() => book), reading)
  }), [account, userId])
  return <SuggestionsPage model={useSuggestions(entries, services)} />
}
