import { colorStyle } from '../lib/color'
import { eventNoteId, eventPath, sessionTitle, shortTitle } from '../data/actions'
import { get, put, useTable } from '../data/store'
import type { CalEvent, Kind } from '../data/types'
import { act } from '../data/undo'
import { NoteEditor } from '../editor/NoteEditor'
import { fmtRelativeDay, fmtWhen } from '../lib/dates'
import { Link } from '../lib/router'
import { CoursePicker } from '../ui/CoursePicker'
import { Icon } from '../ui/Icon'
import { changeCourse, setDone } from '../ui/eventActions'
import { dialog } from '../ui/overlay'
import { Back } from '../ui/Tabs'
import { Missing } from './Missing'

export function EventPage({ id }: { id: string }) {
  const events = useTable('events')
  useTable('courses')
  const event = get('events', id)
  if (!event) return <Missing what="event" />

  const course = get('courses', event.courseId)
  const imported = event.calendarId !== null
  const siblings = events
    .filter(e => !e.hidden && e.kind === event.kind && (course ? e.courseId === course.id : e.title === event.title))
    .sort((a, b) => a.start - b.start)
  const at = siblings.findIndex(e => e.id === id)

  return (
    <article className="page-scroll" style={colorStyle(course?.hue)}>
      <header className="sheet-head">
        <div className="crumbs">
          <Back from="note" />
          <CoursePicker courseId={event.courseId} onChange={c => changeCourse(event, c)} />
          <span className="spacer" />
          {event.kind === 'deadline' && (
            <label className="check">
              <input type="checkbox" checked={!!event.done} onChange={e => setDone(event, e.target.checked)} /> Done
            </label>
          )}
          {imported ? (
            <select className="quiet" aria-label="Type" value={event.kind} onChange={e => act('Type changed', () => put('events', [{ ...event, kind: e.target.value as Kind }]))}>
              <option value="class">Class</option>
              <option value="exam">Exam</option>
              <option value="deadline">Deadline</option>
              <option value="event">Event</option>
            </select>
          ) : (
            <button className="btn" onClick={() => dialog.set({ type: 'event', event })}><Icon name="edit" /> Edit</button>
          )}
        </div>
        <h1>{shortTitle(event, course)}</h1>
        <p className="when">
          {fmtWhen(event)}
          {event.location && <span className="place"><Icon name="pin" />{event.location}</span>}
        </p>
        {event.cancelled && <p className="error">Cancelled, or no longer in the imported calendar.</p>}
        {event.description && (
          <details className="description">
            <summary>Details from the calendar</summary>
            <p>{event.description}</p>
          </details>
        )}
      </header>

      <NoteEditor
        noteId={eventNoteId(id)}
        autoFocus
        placeholder={`Write notes for this ${event.kind}`}
        create={() => ({ id: eventNoteId(id), title: '', courseId: null, eventId: id, createdAt: Date.now() })}
      />

      {siblings.length > 1 && (
        <nav className="siblings" aria-label={event.kind === 'deadline' ? 'Other deadlines' : 'Other sessions'}>
          <Sibling event={siblings[at - 1]} label="Previous" />
          <Sibling event={siblings[at + 1]} label="Next" />
        </nav>
      )}
    </article>
  )
}

function Sibling({ event, label }: { event?: CalEvent; label: string }) {
  if (!event) return <span />
  return (
    <Link to={eventPath(event)} sameTab>
      <small>{label}</small>
      {sessionTitle(event, get('courses', event.courseId))}, {fmtRelativeDay(event.start)}
    </Link>
  )
}
