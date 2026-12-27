// A note's text. Notes are stored as Markdown, which is also what ChatGPT and Claude send, and shown with its styles:
// headings, bold, italic, lists, quotes and links. Anything else reads as plain text or is left out.
import { isValidElement, memo, type ComponentProps } from 'react'
import { Streamdown, defaultRemarkPlugins } from 'streamdown'
import { cn } from '@/lib/utils'
import { noteSyntax, markTerm } from '@/notebook/markdown'

// The same while writing a note and reading it. Every line is 24px, so spacing is counted in lines.
export const noteText = 'text-base leading-6'

type Props<Tag extends keyof React.JSX.IntrinsicElements> = ComponentProps<Tag> & { node?: unknown }
const title = ({ node: _, className: _class, ...props }: Props<'h4'>) => <h4 className="mt-9 mb-3 font-serif text-lg leading-6" {...props} />
const heading = ({ node: _, className: _class, ...props }: Props<'h5'>) => <h5 className="mt-6 mb-0 font-semibold [&+p]:mt-0" {...props} />

// Two sizes of heading, no larger than the page's own (h3): the note's title, and the sections in it.
const components = {
  h1: title, h2: heading, h3: heading, h4: heading, h5: heading, h6: heading,
  p: ({ node: _, ...props }: Props<'p'>) => <p className="my-3" {...props} />,
  strong: ({ node: _, ...props }: Props<'strong'>) => <strong className="font-semibold" {...props} />,
  em: ({ node: _, ...props }: Props<'em'>) => <em {...props} />,
  ul: ({ node: _, className: _class, ...props }: Props<'ul'>) => <ul className="my-3 list-disc pl-5 marker:text-muted-foreground [&_ol]:my-1.5 [&_ul]:my-1.5" {...props} />,
  ol: ({ node: _, className: _class, ...props }: Props<'ol'>) => <ol className="my-3 list-decimal pl-6 marker:text-muted-foreground marker:tabular-nums [&_ol]:my-1.5 [&_ul]:my-1.5" {...props} />,
  li: ({ node: _, className: _class, ...props }: Props<'li'>) => <li className="my-1.5 pl-1 [&>p]:my-1.5" {...props} />,
  // The author's words, in the book face and set in, so they stand apart from the reader's own.
  blockquote: ({ node: _, ...props }: Props<'blockquote'>) => <blockquote className="my-6 pl-6 font-serif [&>p]:my-3" {...props} />,
  // Only web and mail links open; any other address is shown as its text.
  a: ({ node: _, className: _class, href, children }: Props<'a'>) => /^(https?:|mailto:)/i.test(href ?? '')
    ? <a className="underline underline-offset-4" href={href} target="_blank" rel="noreferrer">{children}</a> : <>{children}</>,
  // A divider is space.
  hr: () => <div className="h-6" />,
  // Pictures would load from other sites, so only their description shows.
  img: ({ alt }: Props<'img'>) => alt ? <span>{alt}</span> : null,
  code: ({ node: _, className: _class, children }: Props<'code'>) => <code className="font-mono text-[.9em]">{children}</code>,
  pre: ({ children }: Props<'pre'>) => <pre className="my-3 overflow-x-auto font-mono text-sm leading-6">
    {isValidElement<{ children?: React.ReactNode }>(children) ? children.props.children : children}</pre>,
  table: ({ node: _, className: _class, ...props }: Props<'table'>) => <div className="my-3 overflow-x-auto" tabIndex={0} role="group" aria-label="Table">
    <table className="text-left text-sm leading-6" {...props} /></div>,
  thead: ({ node: _, className: _class, ...props }: Props<'thead'>) => <thead {...props} />,
  tbody: ({ node: _, className: _class, ...props }: Props<'tbody'>) => <tbody {...props} />,
  tr: ({ node: _, className: _class, ...props }: Props<'tr'>) => <tr {...props} />,
  th: ({ node: _, className: _class, ...props }: Props<'th'>) => <th className="min-w-28 py-1.5 pr-6 align-top font-medium" {...props} />,
  td: ({ node: _, className: _class, ...props }: Props<'td'>) => <td className="min-w-28 py-1.5 pr-6 align-top" {...props} />,
}

const remarkPlugins = [...Object.values(defaultRemarkPlugins), noteSyntax]

export const NoteText = memo(function NoteText({ text, term, className }: { text: string; term?: string; className?: string }) {
  return <Streamdown mode="static" className={cn(noteText, 'min-w-0 space-y-0 wrap-anywhere [&>*:first-child]:mt-0 [&>*:last-child]:mb-0', className)}
    components={components} remarkPlugins={remarkPlugins} rehypePlugins={term ? [[markTerm, term]] : []}>{text}</Streamdown>
})
