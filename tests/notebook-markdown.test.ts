import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NoteText } from '../src/components/note-text'
import { isDerivedTitle } from '../src/components/capture'
import { plainText } from '../src/notebook/markdown'
import { deriveTitle, shorten } from '../src/notebook/repository'

const html = (text: string, term?: string) => renderToStaticMarkup(createElement(NoteText, { text, term })).replace(/ (class|data-streamdown)="[^"]*"/g, '')

describe('note styles', () => {
  it('shows Markdown as styles', () => {
    const out = html('# Title\n\nSome **bold** and *italic*.\n\n- one\n- two\n\n> Quoted\n\n[site](https://example.com)')
    expect(out).not.toMatch(/[*#]/)
    for (const tag of ['<h4>Title', '<strong>bold', '<em>italic', '<ul>', '<blockquote>', 'href="https://example.com']) expect(out).toContain(tag)
  })
  it('leaves plain notes as they were written', () => {
    expect(html('First line\nSecond line').match(/<br/g)).toHaveLength(1)
    expect(html('    indented by the scan')).not.toContain('<code')
    expect(html('A line\n---')).not.toContain('<h')
    expect(html('5 * 3 * 2, snake_case_name, a < b & c')).toContain('5 * 3 * 2, snake_case_name, a &lt; b &amp; c')
  })
  it('never runs or loads anything from a note', () => {
    const out = html('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[go](javascript:alert(1))\n\n![a cat](https://example.com/cat.png)')
    expect(out).not.toMatch(/<script|<img|href="javascript/)
    expect(out).toContain('a cat')
  })
  it('marks a search term inside styled text', () => {
    expect(html('Some **bold words**', 'bold')).toMatch(/<strong><mark[^>]*>bold<\/mark> words/)
  })
})

describe('plain text of a note', () => {
  it('drops the Markdown and keeps the words', () => {
    expect(plainText('## Title\n\n**Bold**, *italic* and [a link](https://example.com).\n\n- one\n\n> quoted')).toBe('Title\n\nBold, italic and a link.\n\n• one\n\nquoted')
    expect(plainText('5 * 3 * 2 and snake_case_name')).toBe('5 * 3 * 2 and snake_case_name')
  })
  it('titles a note by its heading, and still knows titles made before', () => {
    const text = '# On *games*\n\nBody'
    expect(deriveTitle(text)).toBe('On games')
    const item = { id: 'e', bookId: 'b', type: 'highlight' as const, passageIds: ['p'], createdAt: '', updatedAt: '' }
    const passage = { id: 'p', bookId: 'b', correctedText: text, captureMethod: 'manual' as const, createdAt: '', updatedAt: '' }
    expect(isDerivedTitle({ ...item, title: shorten(text) }, passage)).toBe(true)
    expect(isDerivedTitle({ ...item, title: 'Mine' }, passage)).toBe(false)
  })
})
