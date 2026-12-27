import { useState, type FormEvent } from 'react'
import { deleteCourse, nextHue, saveCourse } from '../data/actions'
import type { Color, Course } from '../data/types'
import { act } from '../data/undo'
import { navigate } from '../lib/router'
import { ColorPicker } from './ColorPicker'
import { actWithUndo } from './eventActions'
import { closeDialog, Dialog } from './overlay'

export function CourseDialog({ course }: { course?: Course }) {
  const [name, setName] = useState(course?.name ?? '')
  const [code, setCode] = useState(course?.code ?? '')
  const [hue, setHue] = useState<Color>(course?.hue ?? nextHue)
  const [rules, setRules] = useState(course?.rules.join('\n') ?? '')
  const [confirming, setConfirming] = useState(false)

  function save(e: FormEvent) {
    e.preventDefault()
    const id = course?.id ?? crypto.randomUUID()
    const list = rules.split('\n').map(r => r.trim()).filter(Boolean)
    // The course code is the natural rule; swap it when the code changes.
    const c = code.trim()
    const kept = list.filter(r => r !== course?.code)
    const saved = { id, name: name.trim() || c || 'Untitled course', code: c, hue, rules: [...new Set(c ? [c, ...kept] : kept)] }
    act(course ? 'Course changed' : 'Course added', () => saveCourse(saved))
    closeDialog()
    if (!course) navigate(`/course/${id}`)
  }

  function del() {
    closeDialog()
    navigate('/courses', { replace: true })
    actWithUndo(`${course!.name} deleted`, () => deleteCourse(course!.id))
  }

  return (
    <Dialog title={course ? 'Edit course' : 'New course'}>
      <form onSubmit={save} className="form">
        <input className="title-input" value={name} onChange={e => setName(e.target.value)} placeholder="Course name" aria-label="Course name" autoFocus />
        <label className="field">
          Course code
          <input value={code} onChange={e => setCode(e.target.value)} placeholder="CS-A1110" />
        </label>
        <ColorPicker value={hue} onChange={c => setHue(c!)} />
        <details>
          <summary>Matching calendar events</summary>
          <label className="field">
            Imported events with any of these in the title go to this course. One per line; the course code is always included.
            <textarea rows={3} value={rules} onChange={e => setRules(e.target.value)} />
          </label>
        </details>
        {confirming ? (
          <div className="actions">
            <p>Delete this course? Its notes and events stay, without a course.</p>
            <button type="button" className="btn" onClick={() => setConfirming(false)}>Keep</button>
            <button type="button" className="btn danger" onClick={del}>Delete course</button>
          </div>
        ) : (
          <div className="actions">
            {course && <button type="button" className="btn danger" onClick={() => setConfirming(true)}>Delete</button>}
            <span className="spacer" />
            <button type="button" className="btn" onClick={closeDialog}>Cancel</button>
            <button className="btn primary">{course ? 'Save' : 'Create course'}</button>
          </div>
        )}
      </form>
    </Dialog>
  )
}
