// Loads the note form when it first opens: its editor is large.
import { lazy, Suspense, type ComponentProps } from 'react'
import type { EntryDialog as Dialog } from './capture'

const LazyDialog = lazy(() => import('./capture').then(module => ({ default: module.EntryDialog })))

export function EntryDialog(props: ComponentProps<typeof Dialog>) {
  return <Suspense fallback={null}><LazyDialog {...props} /></Suspense>
}
