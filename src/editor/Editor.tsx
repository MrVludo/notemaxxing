import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { Mathematics } from '@tiptap/extension-mathematics'
import { Placeholder } from '@tiptap/extensions'
import { EditorContent, useEditor, useEditorState, type Editor as TiptapEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import bash from 'highlight.js/lib/languages/bash'
import cpp from 'highlight.js/lib/languages/cpp'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import python from 'highlight.js/lib/languages/python'
import scala from 'highlight.js/lib/languages/scala'
import sql from 'highlight.js/lib/languages/sql'
import 'katex/dist/katex.min.css'
import { createLowlight } from 'lowlight'
import { useEffect, useRef, useState } from 'react'
import { loadBody, onBodyChange, onFlush, saveBody } from '../data/store'
import { Icon } from '../ui/Icon'

const lowlight = createLowlight({ bash, cpp, java, javascript, python, scala, sql })

interface MathEdit {
  latex: string
  /** Position of the formula being edited; null inserts a new one. */
  pos: number | null
  block: boolean
}

interface Props {
  noteId: string
  placeholder: string
  autoFocus?: boolean
  onText(text: string): void
}

/** Where each note was left, so that switching tabs does not lose the place. */
const places = new Map<string, { top: number; from: number; to: number }>()

export default function Editor({ noteId, placeholder, autoFocus, onText }: Props) {
  const [math, setMath] = useState<MathEdit | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef(onText)
  latest.current = onText

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ codeBlock: false, heading: { levels: [1, 2, 3] }, link: { openOnClick: true, defaultProtocol: 'https' } }),
      CodeBlockLowlight.configure({ lowlight }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder }),
      Mathematics.configure({
        katexOptions: { throwOnError: false },
        inlineOptions: { onClick: (node, pos) => setMath({ latex: node.attrs.latex, pos, block: false }) },
        blockOptions: { onClick: (node, pos) => setMath({ latex: node.attrs.latex, pos, block: true }) },
      }),
    ],
    editable: false, // until the body is loaded
    editorProps: { attributes: { class: 'prose', 'aria-label': 'Note' } },
  })

  useEffect(() => {
    if (!editor) return
    let timer = 0
    let dirty = false

    const save = () => {
      clearTimeout(timer)
      if (!dirty) return
      dirty = false
      const saved = saveBody(noteId, editor.getJSON())
      latest.current(editor.getText({ blockSeparator: '\n' }))
      return saved
    }
    const load = () =>
      loadBody(noteId).then(doc => {
        if (editor.isDestroyed) return
        if (doc) editor.commands.setContent(doc, { emitUpdate: false })
        editor.setEditable(true, false)
      })
    const update = () => {
      dirty = true
      clearTimeout(timer)
      timer = window.setTimeout(save, 400)
    }
    const hidden = () => document.visibilityState === 'hidden' && save()

    const scroller = box.current?.closest('.page-scroll')
    const place = places.get(noteId)
    let loaded = false
    const remember = () => {
      const { from, to } = editor.state.selection
      if (loaded) places.set(noteId, { top: scroller?.scrollTop ?? 0, from, to })
    }
    load().then(() => {
      if (editor.isDestroyed) return
      loaded = true
      // On a phone this would pop up the keyboard over the page.
      const focus = matchMedia('(pointer: fine)').matches
      if (place) {
        editor.commands.setTextSelection(place)
        if (focus) editor.commands.focus(null, { scrollIntoView: false })
        if (scroller) scroller.scrollTop = place.top
      } else if (autoFocus && focus) editor.commands.focus('end')
    })
    scroller?.addEventListener('scroll', remember, { passive: true })
    editor.on('selectionUpdate', remember)
    editor.on('update', update)
    // The phone may kill the page right after it goes to the background.
    document.addEventListener('visibilitychange', hidden)
    const off = onBodyChange(id => id === noteId && !dirty && load())
    const offFlush = onFlush(save)
    return () => {
      save()
      scroller?.removeEventListener('scroll', remember)
      editor.off('selectionUpdate', remember)
      off()
      offFlush()
      editor.off('update', update)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [editor, noteId, autoFocus])

  if (!editor) return null
  return (
    <div className="editor" ref={box}>
      <Toolbar editor={editor} onMath={() => setMath({ latex: '', pos: null, block: false })} />
      {math && <MathForm key={String(math.pos)} editor={editor} math={math} close={() => setMath(null)} />}
      <EditorContent editor={editor} />
    </div>
  )
}

function Toolbar({ editor, onMath }: { editor: TiptapEditor; onMath(): void }) {
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h1: e.isActive('heading', { level: 1 }),
      h2: e.isActive('heading', { level: 2 }),
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      bullets: e.isActive('bulletList'),
      numbers: e.isActive('orderedList'),
      tasks: e.isActive('taskList'),
      quote: e.isActive('blockquote'),
      code: e.isActive('codeBlock'),
      undo: e.can().undo(),
      redo: e.can().redo(),
    }),
  })
  const c = () => editor.chain().focus()
  const tool = (label: string, content: React.ReactNode, run: () => void, pressed?: boolean, disabled?: boolean) => (
    // Keep focus in the text, so the phone keyboard stays open.
    <button type="button" title={label} aria-label={label} aria-pressed={pressed} disabled={disabled} onPointerDown={e => e.preventDefault()} onMouseDown={e => e.preventDefault()} onClick={run}>
      {content}
    </button>
  )
  return (
    <div className="tools" role="toolbar" aria-label="Formatting">
      {tool('Heading', 'H1', () => c().toggleHeading({ level: 1 }).run(), on.h1)}
      {tool('Subheading', 'H2', () => c().toggleHeading({ level: 2 }).run(), on.h2)}
      {tool('Bold', <b>B</b>, () => c().toggleBold().run(), on.bold)}
      {tool('Italic', <i>I</i>, () => c().toggleItalic().run(), on.italic)}
      {tool('Bulleted list', <Icon name="bullets" />, () => c().toggleBulletList().run(), on.bullets)}
      {tool('Numbered list', <Icon name="numbers" />, () => c().toggleOrderedList().run(), on.numbers)}
      {tool('To-do list', <Icon name="tasks" />, () => c().toggleTaskList().run(), on.tasks)}
      {tool('Quote', <Icon name="quote" />, () => c().toggleBlockquote().run(), on.quote)}
      {tool('Code', <Icon name="code" />, () => c().toggleCodeBlock().run(), on.code)}
      {tool('Formula', <span className="sigma">∑</span>, onMath)}
      {tool('Undo', <Icon name="undo" />, () => c().undo().run(), undefined, !on.undo)}
      {tool('Redo', <Icon name="redo" />, () => c().redo().run(), undefined, !on.redo)}
    </div>
  )
}

function MathForm({ editor, math, close }: { editor: TiptapEditor; math: MathEdit; close(): void }) {
  const [latex, setLatex] = useState(math.latex)
  const [block, setBlock] = useState(math.block)
  const isNew = math.pos === null

  function save(e: React.FormEvent) {
    e.preventDefault()
    const c = editor.chain().focus()
    const pos = math.pos ?? undefined
    if (isNew) {
      if (latex.trim()) (block ? c.insertBlockMath({ latex }) : c.insertInlineMath({ latex })).run()
    } else if (!latex.trim()) (block ? c.deleteBlockMath({ pos }) : c.deleteInlineMath({ pos })).run()
    else (block ? c.updateBlockMath({ latex, pos }) : c.updateInlineMath({ latex, pos })).run()
    close()
  }

  return (
    <form className="math-form" onSubmit={save} onKeyDown={e => e.key === 'Escape' && close()}>
      <input autoFocus value={latex} onChange={e => setLatex(e.target.value)} placeholder="\int_0^1 x^2 \, dx" aria-label="Formula in LaTeX" spellCheck={false} autoCapitalize="off" />
      {isNew && (
        <label className="check"><input type="checkbox" checked={block} onChange={e => setBlock(e.target.checked)} /> Own line</label>
      )}
      <button className="btn primary">{isNew ? 'Insert' : 'Save'}</button>
    </form>
  )
}
