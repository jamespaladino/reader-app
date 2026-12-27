import { cn } from '@/lib/utils'

// A note's text size. Every line is 24px, so spacing is counted in lines.
export const noteText = 'text-base leading-6'

// How a note looks, the same while reading and writing it: shadcn's typography in the body's sans-serif, scaled to its
// size. Two sizes of heading: the note's title, and the sections in it whatever level they used.
export const noteStyles = cn(noteText, 'wrap-anywhere [&>*:first-child]:mt-0 [&>*:last-child]:mb-0',
  '[&_p]:my-3 [&_strong]:font-semibold [&_a]:underline [&_a]:underline-offset-4 [&_u]:underline [&_u]:underline-offset-4',
  '[&_:is(h1,h2,h3,h4,h5,h6)]:mt-6 [&_:is(h1,h2,h3,h4,h5,h6)]:mb-0 [&_:is(h1,h2,h3,h4,h5,h6)]:font-sans [&_:is(h1,h2,h3,h4,h5,h6)]:text-base [&_:is(h1,h2,h3,h4,h5,h6)]:leading-6 [&_:is(h1,h2,h3,h4,h5,h6)]:font-semibold [&_:is(h1,h2,h3,h4,h5,h6)]:tracking-tight',
  '[&_:is(h2,h3,h4,h5,h6)+p]:mt-0 [&_:is(h1,[data-title])]:mb-3! [&_:is(h1,[data-title])]:text-lg! [&_:is(h1,[data-title])]:leading-6!',
  '[&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1.5 [&_li]:pl-1 [&_li::marker]:text-muted-foreground [&_li::marker]:tabular-nums [&_li_:is(p,ul,ol)]:my-1.5',
  '[&_blockquote]:my-6 [&_blockquote]:border-l-2 [&_blockquote]:pl-6 [&_blockquote]:italic [&_blockquote>:first-child]:mt-0 [&_blockquote>:last-child]:mb-0',
  '[&_code]:font-mono [&_code]:text-sm [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:leading-6',
  '[&_table]:text-left [&_table]:text-sm [&_table]:leading-6 [&_:is(th,td)]:min-w-28 [&_:is(th,td)]:py-1.5 [&_:is(th,td)]:pr-6 [&_:is(th,td)]:align-top [&_:is(th,td)]:wrap-normal [&_th]:font-medium [&_:is(th,td)_p]:my-0',
  // A divider is space.
  '[&_hr]:my-3 [&_hr]:border-0')
