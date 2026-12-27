import { useState } from 'react'
import { useCourses } from '../data/courses'
import type { Course } from '../data/types'
import { colorStyle } from '../lib/color'
import { createNote, notePath, noteTitle } from '../data/actions'
import { useTable } from '../data/store'
import { fmtMonthShort, fmtRelativeDay, fmtTime } from '../lib/dates'
import { Link, navigate } from '../lib/router'
import { SyncButton } from '../ui/Account'
import { CalendarList } from '../ui/CalendarList'
import { Icon } from '../ui/Icon'
import { dialog } from '../ui/overlay'

export function CoursesPage() {
  const { current, past, ended } = useCourses()
  const [all, setAll] = useState(false)
  const events = useTable('events')
  const loose = useTable('notes').filter(n => !n.eventId && !n.courseId)
  const now = Date.now()

  const card = (c: Course) => {
    const mine = events.filter(e => e.courseId === c.id && !e.cancelled && !e.hidden)
    const due = mine.filter(e => e.kind === 'deadline' && !e.done && e.start >= now).length
    const next = mine.filter(e => e.kind === 'class' && e.end > now).sort((a, b) => a.start - b.start)[0]
    const last = ended.get(c.id)
    return (
      <li key={c.id}>
        <Link to={`/course/${c.id}`} style={colorStyle(c.hue)}>
          <b>{c.name}</b>
          {last !== 0 && <span>{last ? `Ended ${fmtMonthShort(last)}` : next ? `${fmtRelativeDay(next.start)}, ${fmtTime(next.start)}` : 'No upcoming classes'}</span>}
          {due > 0 && <span>{due === 1 ? '1 deadline' : `${due} deadlines`}</span>}
        </Link>
      </li>
    )
  }

  return (
    <div className="page-scroll">
      <header className="section-head top">
        <h1>Courses</h1>
        <div className="only-narrow to-settings"><Link to="/settings" className="icon-btn" aria-label="Settings"><Icon name="settings" /></Link></div>
        <button className="btn primary" onClick={() => dialog.set({ type: 'course' })}><Icon name="plus" /> New course</button>
      </header>
      {current.length + past.length === 0 && (
        <p className="empty">Add your timetable under Calendars and the courses in it are created for you, or add one by hand.</p>
      )}
      {current.length > 0 && <ul className="shelf">{current.map(card)}</ul>}
      {past.length > 0 && (
        <section className="past">
          <button className="more-toggle" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Hide past courses' : `Past courses (${past.length})`}
          </button>
          {all && <ul className="shelf">{past.map(card)}</ul>}
        </section>
      )}
      <section>
        <div className="section-head">
          <h2>Notes without a course</h2>
          <button className="btn" onClick={() => navigate(notePath(createNote(null)))}><Icon name="plus" /> New note</button>
        </div>
        <ul className="notes">
          {loose.sort((a, b) => b.updatedAt - a.updatedAt).map(n => (
            <li key={n.id}>
              <Link to={notePath(n)}>
                <b>{noteTitle(n)}</b>
                <time>{fmtRelativeDay(n.updatedAt)}</time>
                <span>{n.text.slice(0, 160) || 'Empty'}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <div className="only-narrow"><CalendarList /><SyncButton /></div>
    </div>
  )
}
