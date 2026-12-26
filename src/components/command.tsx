import type { ComponentProps } from 'react'
import { Command, CommandDialog, CommandGroup, CommandItem, CommandList } from '@/components/ui/command'
import { cn } from '@/lib/utils'

export function CommandPalette(props: ComponentProps<typeof CommandDialog>) {
  return <CommandDialog {...props} className={cn('top-[min(25dvh,10rem)] sm:max-w-xl', props.className)} />
}

// `page` lets the results run down a page, as on Search, instead of scrolling in a box.
export function CommandResults({ className, page = false, ...props }: ComponentProps<typeof CommandList> & { page?: boolean }) {
  return <CommandList {...props} className={cn(
    'max-h-[min(24rem,60dvh,calc(75dvh-4rem))] px-1 pt-2 pb-1',
    page && 'flex max-h-none flex-1 flex-col overflow-visible [&>[cmdk-list-sizer]]:flex [&>[cmdk-list-sizer]]:flex-1 [&>[cmdk-list-sizer]]:flex-col',
    className,
  )} />
}

// A Command laid out in a page rather than a palette: no card around it, and its field lines up with the page's title.
// With something typed (`searching`) and the field in focus, the current row is marked and Enter opens it; otherwise no
// row is marked and Enter does nothing, so focusing the field doesn't seem to choose one.
export function CommandPage({ className, searching, ...props }: ComponentProps<typeof Command> & { searching: boolean }) {
  return <Command {...props} onKeyDown={event => { if (event.key === 'Enter' && !searching) event.preventDefault() }} className={cn(
    '-mx-1 h-auto w-auto flex-1 overflow-visible bg-transparent p-0 [&:not(:focus-within)_[cmdk-item]]:bg-transparent',
    !searching && '[&_[cmdk-item]]:bg-transparent', className)} />
}

export function CommandSection(props: ComponentProps<typeof CommandGroup>) {
  return <CommandGroup {...props} className={cn('p-0 [&+&]:mt-2', props.className)} />
}

export function CommandRow({ variant = 'default', className, ...props }: ComponentProps<typeof CommandItem> & {
  variant?: 'default' | 'destructive'
}) {
  return <CommandItem {...props} className={cn(
    'rounded-lg data-selected:bg-accent data-selected:text-accent-foreground data-selected:*:[svg]:text-accent-foreground',
    variant === 'destructive' && 'text-destructive data-selected:bg-destructive/10 dark:data-selected:bg-destructive/20 data-selected:text-destructive *:[svg]:text-destructive data-selected:*:[svg]:text-destructive',
    className,
  )} />
}
