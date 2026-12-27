// What the note editor can hold, and how it reads and writes a note's Markdown.
import { TableKit } from '@tiptap/extension-table'
import Underline from '@tiptap/extension-underline'
import StarterKit from '@tiptap/starter-kit'

// Markdown has no underline, so it's kept as <u>, which other apps understand too.
const NoteUnderline = Underline.extend({
  markdownTokenizer: {
    name: 'underline', level: 'inline', start: '<u>',
    tokenize(source, _tokens, lexer) {
      const match = /^<u>([\s\S]+?)<\/u>/i.exec(source)
      return match ? { type: 'underline', raw: match[0], text: match[1], tokens: lexer.inlineTokens(match[1]) } : undefined
    },
  },
  parseMarkdown: (token, helpers) => helpers.applyMark('underline', helpers.parseInline(token.tokens ?? [])),
  renderMarkdown: (node, helpers) => '<u>' + helpers.renderChildren(node) + '</u>',
})

export const noteExtensions = [
  StarterKit.configure({ underline: false, link: { openOnClick: false } }),
  NoteUnderline,
  TableKit.configure({ table: { resizable: false } }),
]
export const markedOptions = { gfm: true, breaks: true }

// The editor reads a little more of Markdown than notes show (see markdown.ts), and drops what it has no place for.
// This rewrites those parts so that opening and saving a note keeps every word, and plain notes stay plain.
export function toEditor(markdown: string) {
  let fence = '', previous = '', inList = false
  return markdown.split('\n').flatMap(line => {
    const mark = /^ {0,3}(```+|~~~+)/.exec(line)?.[1]
    if (fence) { if (mark?.startsWith(fence)) fence = ''; return [line] }
    if (mark) { fence = mark; return [line] }
    if (/^\s*([-*+]|\d+[.)])\s/.test(line)) inList = true
    else if (/^\S/.test(line)) inList = false
    const underline = previous.trim() && /^ {0,3}(=+|-+)\s*$/.test(line)
    previous = line
    const text = (inList ? line : line.replace(/^(?: {4,}|\t+)\s*/, ''))
      .replace(/!\[([^\]\n]*)\](?=\()/g, '[$1]')
      .replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[( |x)\](?=\s)/i, (_, start: string, done: string) => start + (done === ' ' ? '☐' : '☑'))
      .replace(/^( {0,3})\[(?=\^)/, '$1\\[')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<(?=[a-z/!?])(?!\/?u>|https?:|mailto:)/gi, '\\<')
    return underline ? ['', text] : [text]
  }).join('\n')
}

// Goes back without the marks Markdown doesn't need: the two spaces at a line break, and most escapes. A plain note is
// stored as it was typed, so searching it finds what was written.
export function fromEditor(markdown: string) {
  return markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/).map((part, index) => index % 2 ? part : part
    .replace(/&nbsp;/g, '').replace(/[ \t]+(?=\n)/g, '')
    .replace(/&lt;(?![a-z/!?])/gi, '<').replace(/(?<!^\s*)&gt;/gm, '>').replace(/&amp;(?!#?\w+;)/g, '&')
    .replace(/(?<=\w)\\_(?=\w)/g, '_').replace(/(?<=\s)\\\*(?=\s)/g, '*')
    .replace(/(?<!\\)\\\[([^\]\n]*?)\\\](?![([:])/g, '[$1]')
    .replace(/\[(https?:[^\]\s]+)\]\(([^)\s]+)\)/g, (link, text: string, address: string) => text.replace(/\\/g, '') === address ? address : link),
  ).join('').trim()
}
