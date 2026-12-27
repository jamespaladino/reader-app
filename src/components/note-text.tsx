// A note's text with its styles. Notes are stored as Markdown, which is also what ChatGPT and Claude send. Loaded by
// note-text-loader.tsx, because the renderer is large.
import { isValidElement, memo, type ComponentProps, type JSX } from 'react'
import { Streamdown, defaultRemarkPlugins, type Components } from 'streamdown'
import { markTerm, noteSyntax } from '@/notebook/markdown'
import { noteStyles } from './note-styles'

type Props<Tag extends keyof JSX.IntrinsicElements> = ComponentProps<Tag> & { node?: unknown }
// Plain elements in place of Streamdown's, so only a note's own styles apply. Headings sit below the page's (h3).
const plain = (Tag: 'h5' | 'p' | 'strong' | 'em' | 'ul' | 'ol' | 'li' | 'blockquote' | 'code' | 'hr' | 'thead' | 'tbody' | 'tr' | 'th' | 'td') =>
  ({ children, start }: Props<'ol'>) => Tag === 'hr' ? <hr /> : Tag === 'ol' ? <ol start={start}>{children}</ol> : <Tag>{children}</Tag>
const heading = plain('h5')

const components = {
  h1: ({ children }: Props<'h1'>) => <h4 data-title="">{children}</h4>,
  h2: heading, h3: heading, h4: heading, h5: heading, h6: heading,
  p: plain('p'), strong: plain('strong'), em: plain('em'), ul: plain('ul'), ol: plain('ol'), li: plain('li'), blockquote: plain('blockquote'),
  code: plain('code'), hr: plain('hr'), thead: plain('thead'), tbody: plain('tbody'), tr: plain('tr'), th: plain('th'), td: plain('td'),
  // Only web and mail links open; any other address is shown as its text.
  a: ({ href, children }: Props<'a'>) => /^(https?:|mailto:)/i.test(href ?? '')
    ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <>{children}</>,
  // Pictures would load from other sites, so only their description shows.
  img: ({ alt }: Props<'img'>) => alt ? <span>{alt}</span> : null,
  input: ({ checked }: Props<'input'>) => <span>{checked ? '☑' : '☐'} </span>,
  pre: ({ children }: Props<'pre'>) => <pre><code>{isValidElement<{ children?: React.ReactNode }>(children) ? children.props.children : children}</code></pre>,
  table: ({ children }: Props<'table'>) => <div className="my-3 overflow-x-auto" tabIndex={0} role="group" aria-label="Table"><table>{children}</table></div>,
} as Components

const remarkPlugins = [...Object.values(defaultRemarkPlugins), noteSyntax]

export const NoteText = memo(function NoteText({ text, term }: { text: string; term?: string }) {
  return <Streamdown mode="static" className={noteStyles + ' min-w-0 space-y-0'} components={components}
    remarkPlugins={remarkPlugins} rehypePlugins={term ? [[markTerm, term]] : []}>{text}</Streamdown>
})
