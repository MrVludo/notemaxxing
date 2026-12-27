import { useMemo, useState } from 'react'
import { colorStyle } from '../lib/color'
import { createNote, eventPath, noteCourse, notePath, noteTitle, sessionTitle } from '../data/actions'
import { get, useTable } from '../data/store'
import type { CalEvent } from '../data/types'
import { fmtRelativeDay, fmtTime, fmtWhen, startOfDay } from '../lib/dates'
import { Link, navigate } from '../lib/router'
import { Icon } from '../ui/Icon'
import { setDone } from '../ui/eventActions'
import { dialog } from '../ui/overlay'
import { Back } from '../ui/Tabs'
import { Missing } from './Missing'

export function CoursePage({ id }: { id: string }) {
  useTable('courses')
  const events = useTable('events')
  const notes = useTable('notes')
  const course = get('courses', id)

  const mine = useMemo(() => {
    const today = startOfDay(Date.now())
    const all = events.filter(e => e.courseId === id && !e.hidden).sort((a, b) => a.start - b.start)
    // An exam is over once it has been held; a deadline stays until it is ticked off.
    const over = (e: CalEvent) => e.done || e.cancelled || (e.kind === 'exam' && e.end <= today)
    const due = all.filter(e => e.kind === 'deadline' || e.kind === 'exam')
    const classes = all.filter(e => !due.includes(e))
    return {
      open: due.filter(e => !over(e)),
      done: due.filter(over).reverse(),
      next: classes.filter(e => e.end > today),
      past: classes.filter(e => e.end <= today).reverse(),
    }
  }, [events, id])

  // `events` matters here too: lecture notes follow the course of their event.
  const myNotes = useMemo(
    () => notes.filter(n => noteCourse(n) === id && (!n.eventId || n.text.trim())).sort((a, b) => b.updatedAt - a.updatedAt),
    [notes, events, id],
  )

  if (!course) return <Missing what="course" />
  const row = (e: CalEvent) => <EventRow key={e.id} event={e} />

  return (
    <div className="page-scroll course" style={colorStyle(course.hue)}>
      <div className="crumbs"><Back from="course" /></div>
      <header className="cover">
        <h1>{course.name}</h1>
        <p>{course.code}</p>
        <button className="btn" onClick={() => dialog.set({ type: 'course', course })}><Icon name="edit" /> Edit</button>
      </header>
      <div className="course-cols">
        <section>
          <div className="section-head">
            <h2>Notes</h2>
            <button className="btn primary" onClick={() => navigate(notePath(createNote(id)))}><Icon name="plus" /> New note</button>
          </div>
          {myNotes.length ? (
            <ul className="notes">
              {myNotes.map(n => (
                <li key={n.id}>
                  <Link to={notePath(n)}>
                    <b>{n.eventId ? sessionTitle(get('events', n.eventId)!, course) : noteTitle(n)}</b>
                    <time>{fmtRelativeDay(get('events', n.eventId)?.start ?? n.updatedAt)}</time>
                    <span>{n.text.slice(0, 160) || 'Empty'}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Open any class to write notes for it, or start a separate note.</p>
          )}
        </section>
        <aside>
          <section>
            <div className="section-head">
              <h2>Deadlines and exams</h2>
              <button className="btn" onClick={() => dialog.set({ type: 'event', event: { kind: 'deadline', courseId: id, start: new Date().setHours(23, 59, 0, 0) }, loose: true })}>
                <Icon name="plus" /> Add
              </button>
            </div>
            {mine.open.length ? <ul className="events">{mine.open.map(row)}</ul> : <p className="empty">Nothing due.</p>}
            <More label="done" items={mine.done} row={row} />
          </section>
          <section>
            <div className="section-head"><h2>Classes</h2></div>
            {mine.next.length ? <ul className="events">{mine.next.slice(0, 5).map(row)}</ul> : <p className="empty">No upcoming classes.</p>}
            <More label="later" items={mine.next.slice(5)} row={row} />
            <More label="past" items={mine.past} row={row} />
          </section>
        </aside>
      </div>
    </div>
  )
}

function More({ label, items, row }: { label: string; items: CalEvent[]; row: (e: CalEvent) => React.ReactNode }) {
  const [open, setOpen] = useState(false)
  if (!items.length) return null
  return (
    <>
      <button className="more-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? 'Hide' : 'Show'} {items.length} {label}
      </button>
      {open && <ul className="events">{items.map(row)}</ul>}
    </>
  )
}

function EventRow({ event: e }: { event: CalEvent }) {
  const course = get('courses', e.courseId)
  const late = e.kind === 'deadline' && !e.done && !e.cancelled && Math.max(e.end, e.start) < Date.now()
  const noted = !!get('notes', `note:${e.id}`)?.text.trim()
  return (
    <li className={e.done || e.cancelled ? 'off' : undefined}>
      {e.kind === 'deadline' && (
        <input type="checkbox" checked={!!e.done} aria-label={`Done: ${e.title}`} onChange={ev => setDone(e, ev.target.checked)} />
      )}
      <Link to={eventPath(e)}>
        <b>{sessionTitle(e, course)}</b>
        <span className={late ? 'late' : undefined}>
          {e.kind === 'deadline' && !e.allDay ? `${fmtRelativeDay(e.start)}, ${fmtTime(e.start)}` : fmtWhen(e)}
          {late && ', overdue'}
          {noted && ', has notes'}
        </span>
      </Link>
    </li>
  )
}
