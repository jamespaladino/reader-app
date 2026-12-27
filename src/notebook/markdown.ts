// How a note's Markdown is read. Most notes are plain text (typed, pasted or read from a photo), so the parts of
// Markdown that would change ordinary prose are off.
import type { Plugin } from 'unified'

type Node = { type: string; data?: Record<string, unknown>; value?: string; children?: Node[]; tagName?: string; properties?: Record<string, unknown> }

// Markdown has no underline, so notes keep it as <u>. <br> is a line break, as in the tables assistants write. Any other
// HTML shows as the text it is.
function readHtml(node: Node) {
  const children: Node[] = []
  for (let index = 0; index < (node.children?.length ?? 0); index++) {
    const child = node.children![index]
    const tag = child.type === 'html' ? child.value?.trim().toLowerCase() : undefined
    const end = tag === '<u>' ? node.children!.findIndex((item, at) => at > index && item.type === 'html' && item.value?.toLowerCase() === '</u>') : -1
    if (end > 0) {
      children.push({ type: 'emphasis', data: { hName: 'u' }, children: node.children!.slice(index + 1, end) })
      index = end
    } else if (/^<br\s*\/?>$/.test(tag ?? '')) children.push({ type: 'break' })
    else children.push(child)
  }
  if (node.children) node.children = children
  node.children?.forEach(readHtml)
}

// Turns off code by indenting and headings by underlining, which pasted or scanned text can set off by accident, and
// keeps every line break.
export const noteSyntax: Plugin = function () {
  const data = this.data() as { micromarkExtensions?: unknown[] }
  ;(data.micromarkExtensions ??= []).push({ disable: { null: ['codeIndented', 'setextUnderline'] } })
  return tree => { readHtml(tree as Node); breakLines(tree as Node) }
}

function breakLines(node: Node) {
  node.children = node.children?.flatMap(child => {
    if (child.type !== 'text' || !child.value?.includes('\n')) { breakLines(child); return [child] }
    return child.value.split('\n').flatMap((value, index) => [...(index ? [{ type: 'break' }] : []), ...(value ? [{ type: 'text', value }] : [])])
  })
}

// Marks each place a search term appears.
export const markTerm: Plugin<[string]> = function (term) {
  const pattern = new RegExp('(' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'iu')
  const visit = (node: Node) => {
    node.children = node.children?.flatMap((child): Node[] => {
      if (child.type !== 'text') { visit(child); return [child] }
      return (child.value ?? '').split(pattern).flatMap((value, index): Node[] => !value ? [] : index % 2
        ? [{ type: 'element', tagName: 'mark', properties: { 'data-notebook-match': '', className: ['rounded-sm', 'bg-primary/25', 'text-foreground'] }, children: [{ type: 'text', value }] }]
        : [{ type: 'text', value }])
    })
  }
  return tree => visit(tree as Node)
}

// The words without their Markdown, for titles, search results and copying as plain text.
export function plainText(markdown: string) {
  return markdown
    .replace(/^ {0,3}(```|~~~).*$/gm, '')
    .replace(/^ {0,3}#{1,6}[ \t]+(.*?)[ \t]*#*$/gm, '$1')
    .replace(/^(?: {0,3}>[ \t]?)+/gm, '')
    .replace(/^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/gm, '')
    .replace(/^([ \t]*)[*+-][ \t]+/gm, '$1• ')
    .replace(/!?\[([^\]\n]*)\]\([^()\s]*(?:\s+"[^"]*")?\)/g, '$1')
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/(?<![\w*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\w*])/g, '$1')
    .replace(/(?<![\w_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\w_])/g, '$1')
    .replace(/<\/?u>/gi, '').replace(/<br\s*\/?>/gi, ' ')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n').trim()
}
