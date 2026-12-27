// Writes a note with its styles showing. The note is still stored as Markdown.
import Placeholder from '@tiptap/extension-placeholder'
import { Markdown } from '@tiptap/markdown'
import { EditorContent, useEditor, useEditorState, type Editor } from '@tiptap/react'
import { Bold, Heading, Italic, List, ListOrdered, Quote, Underline } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Toggle } from '@/components/ui/toggle'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { fromEditor, markedOptions, noteExtensions, toEditor } from '@/notebook/note-schema'
import { usePhone } from './common'
import { noteStyles } from './note-styles'

const looksLikeMarkdown = /^ {0,3}(#{1,6} |[-*+] |\d+[.)] |> )|\*\*\S|\[[^\]]+\]\(/m
const placeholderStyle = '[&_.is-editor-empty:first-child]:before:pointer-events-none [&_.is-editor-empty:first-child]:before:float-left [&_.is-editor-empty:first-child]:before:h-0 [&_.is-editor-empty:first-child]:before:text-muted-foreground [&_.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]'

// `value` can also change from outside, as when a photo's text is added.
export function useNoteEditor(value: string, change: (value: string) => void, label: string, placeholder: string) {
  const emitted = useRef(value)
  const latest = useRef(change); latest.current = change
  const latestEditor = useRef<Editor | null>(null)
  const editor = useEditor({
    extensions: [...noteExtensions, Placeholder.configure({ placeholder }), Markdown.configure({ markedOptions })],
    content: toEditor(value), contentType: 'markdown', autofocus: value ? false : 'end',
    editorProps: {
      attributes: { 'aria-label': label, role: 'textbox', 'aria-multiline': 'true', class: cn(noteStyles, placeholderStyle, 'min-h-[40dvh] outline-none') },
      handlePaste(_view, event) {
        const text = event.clipboardData?.getData('text/plain') ?? ''
        if (event.clipboardData?.getData('text/html') || !looksLikeMarkdown.test(text)) return false
        return latestEditor.current?.commands.insertContent(toEditor(text), { contentType: 'markdown' }) ?? false
      },
    },
    onUpdate({ editor }) { emitted.current = fromEditor(editor.getMarkdown()); latest.current(emitted.current) },
  })
  latestEditor.current = editor
  useEffect(() => {
    if (!editor || value === emitted.current) return
    emitted.current = value
    editor.commands.setContent(toEditor(value), { contentType: 'markdown', emitUpdate: false })
  }, [editor, value])
  return editor
}

export function NoteBody({ editor, hidden }: { editor: Editor; hidden: boolean }) {
  return <EditorContent editor={editor} className={cn('flex flex-1 flex-col py-1 *:flex-1', hidden && 'invisible')} />
}

export function NoteStyleButtons({ editor }: { editor: Editor }) {
  const on = useEditorState({ editor, selector: ({ editor }) => ({ heading: editor.isActive('heading'), bold: editor.isActive('bold'),
    italic: editor.isActive('italic'), underline: editor.isActive('underline'), bullets: editor.isActive('bulletList'),
    numbers: editor.isActive('orderedList'), quote: editor.isActive('blockquote') }) })
  const run = () => editor.chain().focus()
  const phone = usePhone()
  const styles = [
    ['Heading', Heading, on.heading, () => run().toggleHeading({ level: 2 }).run()],
    ['Bold', Bold, on.bold, () => run().toggleBold().run()],
    ['Italic', Italic, on.italic, () => run().toggleItalic().run()],
    ['Underline', Underline, on.underline, () => run().toggleUnderline().run()],
    ['Bulleted list', List, on.bullets, () => run().toggleBulletList().run()],
    ['Numbered list', ListOrdered, on.numbers, () => run().toggleOrderedList().run()],
    ['Quote', Quote, on.quote, () => run().toggleBlockquote().run()],
  ] as const
  // Pressing a style keeps the cursor, and so the phone's keyboard, where it is.
  return <div role="group" aria-label="Text styles" className="flex max-md:min-w-0 max-md:flex-[7]" onMouseDown={event => event.preventDefault()}>
    {styles.map(([name, Icon, pressed, change]) => <Tooltip key={name}>
      {/* The tooltip's own state would replace the toggle's pressed one, so it goes on a wrapper. */}
      <TooltipTrigger asChild><span className="flex max-md:max-w-11 max-md:flex-1">
        <Toggle aria-label={name} pressed={pressed} onPressedChange={change} size={phone ? 'lg' : 'default'} className="max-md:min-w-0 max-md:flex-1 max-md:px-0"><Icon /></Toggle>
      </span></TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>)}
  </div>
}
