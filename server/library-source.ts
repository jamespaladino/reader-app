// Reads the reader's library and Notebook from Supabase for the MCP servers. The client it's given acts as the reader
// (a saved session locally, the OAuth access token when hosted), so row-level security limits every query to their
// records. Runs in Node and in Deno (the hosted Edge Function), so it imports nothing runtime-specific.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Entry, Status } from '../src/library.ts'
import { createSupabaseNotebook } from '../src/notebook/supabase.ts'
import { classificationTable } from '../src/suggestions/classification-table.ts'
import type { Classification } from '../src/suggestions/types.ts'

export interface Highlight {
  id: string
  bookId: string
  text: string
  pageNumber?: number
  chapter?: string
  createdAt: string
}

export interface ConversationSummary {
  id: string
  bookId: string
  title: string
  createdAt: string
  updatedAt: string
}

export interface ConversationMessage {
  role: 'user' | 'assistant'
  content: string
  createdAt: string
}

export interface LibraryData {
  entries: Entry[]
  highlights: Highlight[]
  conversations: ConversationSummary[]
}

export interface NewNote {
  bookId: string
  text: string
  pageNumber?: number
  chapter?: string
}

export interface LibrarySource {
  load(): Promise<LibraryData>
  messages(conversationId: string): Promise<ConversationMessage[]>
  // Saved classifications (Artist, Warrior, Philosopher), by Open Library work ID.
  classifications(workIds: string[]): Promise<Record<string, Classification>>
  // Saves a note to a book's Notebook, as the app's Note does, and returns its title.
  addNote(note: NewNote): Promise<{ id: string; title: string }>
}

type Row = Record<string, unknown>
type Page = PromiseLike<{ data: unknown; error: { message: string } | null }>

async function allRows(build: (from: number, to: number) => Page) {
  const rows: Row[] = []
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await build(offset, offset + 499)
    if (error) throw new Error(error.message)
    const page = (data ?? []) as Row[]
    rows.push(...page)
    if (page.length < 500) return rows
  }
}

const opt = <T>(value: T | null | undefined) => value ?? undefined

// `before` runs ahead of each request (the local server checks its session there); `cacheMs` keeps a loaded library
// briefly, since one question often takes several tool calls. `userId` is the reader's id, which new Notebook rows carry.
export function supabaseSource(client: SupabaseClient, { cacheMs = 0, before, userId }: {
  cacheMs?: number; before?: () => Promise<void>; userId: () => Promise<string>
}): LibrarySource {
  let cached: { at: number; data: Promise<LibraryData> } | undefined

  async function fetchAll(): Promise<LibraryData> {
    await before?.()
    const [books, highlightEntries, passages, conversations] = await Promise.all([
      allRows((from, to) => client.from('user_books').select('*, book:books(*)').order('id').range(from, to)),
      allRows((from, to) => client.from('notebook_entries').select('id,user_book_id,passage_ids,created_at').eq('type', 'highlight').order('id').range(from, to)),
      allRows((from, to) => client.from('notebook_passages').select('id,corrected_text,page_number,chapter').order('id').range(from, to)),
      allRows((from, to) => client.from('notebook_conversations').select('id,user_book_id,title,created_at,updated_at').order('id').range(from, to)),
    ])
    const passageById = new Map(passages.map(row => [row.id as string, row]))
    return {
      // Older records may still carry the removed 'dnf' status and book notes; the app reads them the same way.
      entries: books.map(row => {
        const { notes: _, status, ...rest } = row as unknown as Omit<Entry, 'status'> & { notes?: string; status: Status | 'dnf' }
        return { ...rest, status: status === 'dnf' ? 'want' : status }
      }),
      highlights: highlightEntries.flatMap(entry => (entry.passage_ids as string[]).flatMap(id => {
        const passage = passageById.get(id)
        return passage ? [{
          id, bookId: entry.user_book_id as string, text: passage.corrected_text as string,
          pageNumber: opt(passage.page_number as number | null), chapter: opt(passage.chapter as string | null),
          createdAt: entry.created_at as string,
        }] : []
      })),
      conversations: conversations.map(row => ({
        id: row.id as string, bookId: row.user_book_id as string, title: row.title as string,
        createdAt: row.created_at as string, updatedAt: row.updated_at as string,
      })),
    }
  }

  return {
    load() {
      if (!cached || Date.now() - cached.at > cacheMs) {
        const data = fetchAll()
        cached = { at: Date.now(), data }
        data.catch(() => { if (cached?.data === data) cached = undefined })
      }
      return cached.data
    },
    async addNote({ bookId, text, pageNumber, chapter }) {
      await before?.()
      // The app's own Notebook code, so the note is checked and stored exactly like one written in Holster.
      const notebook = createSupabaseNotebook(client, await userId())
      const passage = await notebook.createPassage({ bookId, correctedText: text, captureMethod: 'paste-text', pageNumber, chapter })
      const entry = await notebook.createEntry({ bookId, passageIds: [passage.id] })
      cached = undefined
      return { id: entry.id, title: entry.title }
    },
    async classifications(workIds) {
      await before?.()
      return classificationTable(client).load(workIds)
    },
    async messages(conversationId) {
      await before?.()
      const rows = await allRows((from, to) => client.from('notebook_messages').select('id,role,content,created_at,replaces,error')
        .eq('conversation_id', conversationId).order('created_at').order('id').range(from, to))
      // A regenerated reply replaces an earlier one; keep only the replies that are still current, and drop failures.
      const replaced = new Set(rows.map(row => row.replaces as string | null).filter(Boolean))
      return rows.filter(row => !replaced.has(row.id as string) && !row.error && (row.content as string).trim())
        .map(row => ({ role: row.role as ConversationMessage['role'], content: row.content as string, createdAt: row.created_at as string }))
    },
  }
}
