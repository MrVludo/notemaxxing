import { colorStyle } from '../lib/color'
import { get, put, remove, useTable } from '../data/store'
import { closeTab } from '../data/tabs'
import { NoteEditor } from '../editor/NoteEditor'
import { fmtDate } from '../lib/dates'
import { CoursePicker } from '../ui/CoursePicker'
import { Icon } from '../ui/Icon'
import { Back } from '../ui/Tabs'
import { toast } from '../ui/overlay'
import { Missing } from './Missing'

export function NotePage({ id }: { id: string }) {
  useTable('notes')
  useTable('courses')
  const note = get('notes', id)
  if (!note) return <Missing what="note" />
  const course = get('courses', note.courseId)

  function del() {
    closeTab(location.pathname)
    remove('notes', [id])
    toast('Note deleted', { label: 'Undo', run: () => put('notes', [note!]) })
  }

  return (
    <article className="page-scroll" style={colorStyle(course?.hue)}>
      <header className="sheet-head">
        <div className="crumbs">
          <Back from="note" />
          <CoursePicker courseId={note.courseId} onChange={courseId => put('notes', [{ ...note, courseId }])} />
          <span className="spacer" />
          <button className="icon-btn" onClick={del} aria-label="Delete note" title="Delete note"><Icon name="trash" /></button>
        </div>
        <input
          className="h1-input"
          key={id}
          autoFocus={!note.title && !note.text}
          value={note.title}
          placeholder="Untitled"
          aria-label="Title"
          onChange={e => put('notes', [{ ...note, title: e.target.value }])}
          onKeyDown={e => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            document.querySelector<HTMLElement>('.prose')?.focus()
          }}
        />
        <p className="when">Created {fmtDate(note.createdAt)}</p>
      </header>
      <NoteEditor noteId={id} placeholder="Start writing" create={() => note} />
    </article>
  )
}
