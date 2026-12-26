// Connects the Recommendations and Admin pages to the library and the account they're opened in.
import type { ComponentProps } from 'react'
import BookSearch from '../components/book-search'
import { SuggestionsAdmin } from '../components/suggestions-admin'
import { SuggestionsPage } from '../components/suggestions-page'
import { blankBook, duplicate, type Entry, type Metadata, type Reading } from '../library'
import { bookDetails } from '../open-library'
import { createServices, type Services } from './services'
import { useSuggestions } from './use-suggestions'

type Library = {
  entries: Entry[]
  add: (book: Metadata, reading: Reading) => Promise<unknown>; update: (entry: Entry, reading: Partial<Reading>) => Promise<unknown>
}
// Kept for as long as the app is open, so requests carry on when the page is left.
const accounts = new Map<string, { library: Library; services: Services }>()

function servicesFor(account: string, userId: string | undefined, library: Library) {
  const id = account + ':' + (userId ?? '')
  const known = accounts.get(id)
  if (known) { known.library = library; return known.services }
  const made = { library, services: createServices(account, userId, blankBook, async (book, reading) => {
    const { entries, add, update } = made.library
    const existing = entries.find(entry => duplicate(entry.book, book))
    // Already on the To Read list, so its status changes in place.
    if (existing) {
      const { status, rating, finished_at, finished_year } = reading
      if (status !== existing.status) await update(existing, { status, finished_at, finished_year, ...(rating && { rating }) })
      return
    }
    // The description and subjects, as when adding a book from search. The book is added without them if that fails.
    await add(await bookDetails({ book }).catch(() => book), reading)
  }) }
  accounts.set(id, made)
  return made.services
}

type Props = Library & { account: string; userId?: string }
const useModel = ({ account, userId, ...library }: Props, start?: 'visit') => useSuggestions(library.entries, servicesFor(account, userId, library), start)

export function Recommendations(props: Props) {
  return <SuggestionsPage model={useModel(props, 'visit')} />
}

export function Admin(props: Props) {
  return <SuggestionsAdmin model={useModel(props)} />
}

// Search (see SPEC-search.md), and the recommendations asked for from it.
export function Search({ found, search, ...props }: Props & {
  // The route is the recommendations' own, so the phone's back gesture returns from them to Search.
  found: boolean
  search: Omit<ComponentProps<typeof BookSearch>, 'entries' | 'ask'> }) {
  return <SuggestionsPage model={useModel(props, 'visit')} found={found} first={ask => <BookSearch {...search} entries={props.entries} ask={ask} />} />
}
