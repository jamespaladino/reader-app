import { MarkdownManager } from '@tiptap/markdown'
import { describe, expect, it } from 'vitest'
import { fromEditor, markedOptions, noteExtensions, toEditor } from '../src/notebook/note-schema'

const manager = new MarkdownManager({ extensions: noteExtensions, markedOptions })
// A note's Markdown after opening it in the editor and saving.
const reopened = (note: string) => fromEditor(manager.serialize(manager.parse(toEditor(note))))

describe('editing a note', () => {
  it.each([
    ['styles', '## Heading\n\n**bold** *italic* <u>underlined **both**</u> ~~gone~~ `code`'],
    ['lists', '1. one\n   - inside\n   - inside\n2. two'],
    ['quotes', '> first\n> second\n\nafter'],
    ['plain text', '5 * 3 * 2 snake_case_name [brackets] R&D x > y'],
    ['a year at the start', '1984. It was'],
    ['web addresses', 'https://example.com/a_b_c'],
    ['blank lines', 'a\n\n\n\nb'],
    ['code', '```js\nconst a = <b>\n```'],
  ])('keeps %s', (_, note) => { expect(reopened(note)).toBe(note) })

  it('keeps tables', () => { expect(reopened('| a | b |\n| - | - |\n| x | **z** |')).toMatch(/\| x\s+\| \*\*z\*\*\s*\|/) })
  it('changes nothing more the second time', () => {
    for (const note of ['- [ ] todo\n- [x] done', '<b>x</b> 3 < 4', 'A line\n---\nnext', '    indented\n    more', 'a\\b', 'note[^1]\n\n[^1]: foot']) {
      expect(reopened(reopened(note))).toBe(reopened(note))
    }
  })
})
