import { colorStyle } from '../lib/color'
import { createNote, notePath, noteTitle } from '../data/actions'
import { useTable } from '../data/store'
import { fmtRelativeDay, fmtTime } from '../lib/dates'
import { Link, navigate } from '../lib/router'
import { CalendarList } from '../ui/CalendarList'
import { DataActions } from '../ui/DataActions'
import { Icon } from '../ui/Icon'
import { dialog } from '../ui/overlay'

export function CoursesPage() {
  const courses = useTable('courses')
  const events = useTable('events')
  const loose = useTable('notes').filter(n => !n.eventId && !n.courseId)
  const now = Date.now()

  return (
    <div className="page-scroll">
      <header className="section-head top">
        <h1>Courses</h1>
        <button className="btn primary" onClick={() => dialog.set({ type: 'course' })}><Icon name="plus" /> New course</button>
      </header>
      {courses.length === 0 && (
        <p className="empty">Add your timetable under Calendars and the courses in it are created for you, or add one by hand.</p>
      )}
      <ul className="shelf">
        {courses.map(c => {
          const mine = events.filter(e => e.courseId === c.id && !e.cancelled && !e.hidden)
          const due = mine.filter(e => e.kind === 'deadline' && !e.done && e.start >= now).length
          const next = mine.filter(e => e.kind === 'class' && e.end > now).sort((a, b) => a.start - b.start)[0]
          return (
            <li key={c.id}>
              <Link to={`/course/${c.id}`} style={colorStyle(c.hue)}>
                <b>{c.name}</b>
                <span>{next ? `Next ${fmtRelativeDay(next.start)}, ${fmtTime(next.start)}` : 'No upcoming classes'}</span>
                {due > 0 && <span>{due === 1 ? '1 deadline' : `${due} deadlines`}</span>}
              </Link>
            </li>
          )
        })}
      </ul>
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
      <div className="only-narrow"><CalendarList /><DataActions /></div>
    </div>
  )
}
