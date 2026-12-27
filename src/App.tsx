import { useEffect } from 'react'
import { Calendar } from './calendar/Calendar'
import { EventMenu } from './calendar/EventMenu'
import { get, useTable } from './data/store'
import { colorStyle } from './lib/color'
import { Link, segments, usePath } from './lib/router'
import { CoursePage } from './pages/CoursePage'
import { CoursesPage } from './pages/CoursesPage'
import { EventPage } from './pages/EventPage'
import { NotePage } from './pages/NotePage'
import { AccountDialog } from './ui/Account'
import { CalendarDialog } from './ui/CalendarDialog'
import { CalendarList } from './ui/CalendarList'
import { CourseDialog } from './ui/CourseDialog'
import { DataActions } from './ui/DataActions'
import { PasswordDialog } from './ui/PasswordDialog'
import { RemindersDialog } from './ui/RemindersDialog'
import { EventDialog } from './ui/EventDialog'
import { Icon } from './ui/Icon'
import { dialog, ToastHost } from './ui/overlay'
import { Search } from './ui/Search'
import { TabsButton, TabsDialog, TabStrip } from './ui/Tabs'

const openSearch = () => dialog.set({ type: 'search' })

export function App() {
  const [section = '', id] = segments(usePath())

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      if (!dialog.get()) openSearch()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  return (
    <div className="app">
      <Sidebar section={section} id={id} />
      <main>
        <TabStrip />
        <div className="view">
          {section === 'course' ? <CoursePage key={id} id={id} />
            : section === 'event' ? <EventPage key={id} id={id} />
            : section === 'note' ? <NotePage key={id} id={id} />
            : section === 'courses' ? <CoursesPage />
            : <Calendar />}
        </div>
      </main>
      <nav className="tabs" aria-label="Main">
        <Link to="/" aria-current={section === '' ? 'page' : undefined}><Icon name="calendar" /> Calendar</Link>
        <Link to="/courses" aria-current={section === 'courses' || section === 'course' ? 'page' : undefined}><Icon name="book" /> Courses</Link>
        <TabsButton />
        <button onClick={openSearch}><Icon name="search" /> Search</button>
      </nav>
      <DialogHost />
      <ToastHost />
    </div>
  )
}

function Sidebar({ section, id }: { section: string; id?: string }) {
  const courses = useTable('courses')
  useTable('events')
  useTable('notes')
  // Inside an event or a note, its course stays highlighted.
  const active =
    section === 'course' ? id : get(section === 'event' ? 'events' : 'notes', section === 'event' || section === 'note' ? id : null)?.courseId
  return (
    <nav className="sidebar" aria-label="Main">
      <Link to="/" className="nav-item" aria-current={section === '' ? 'page' : undefined}><Icon name="calendar" /> Calendar</Link>
      <button className="nav-item" onClick={openSearch}><Icon name="search" /> Search <kbd>Ctrl K</kbd></button>
      <div className="nav-head">
        <Link to="/courses" aria-current={section === 'courses' ? 'page' : undefined}>Courses</Link>
        <button className="icon-btn" onClick={() => dialog.set({ type: 'course' })} aria-label="New course" title="New course"><Icon name="plus" /></button>
      </div>
      <div className="nav-courses">
        {courses.map(c => (
          <Link key={c.id} to={`/course/${c.id}`} className="nav-item" style={colorStyle(c.hue)} aria-current={active === c.id ? 'page' : undefined}>
            <i className="dot" /> <span>{c.name}</span>
          </Link>
        ))}
      </div>
      <CalendarList />
      <DataActions />
    </nav>
  )
}

function DialogHost() {
  const d = dialog.use()
  if (!d) return null
  if (d.type === 'menu') return <EventMenu key={d.id} id={d.id} anchor={d.anchor} />
  if (d.type === 'event') return <EventDialog event={d.event} />
  if (d.type === 'course') return <CourseDialog course={d.course} />
  if (d.type === 'calendar') return <CalendarDialog calendar={d.calendar} />
  if (d.type === 'tabs') return <TabsDialog />
  if (d.type === 'account') return <AccountDialog />
  if (d.type === 'password') return <PasswordDialog />
  if (d.type === 'reminders') return <RemindersDialog />
  return <Search />
}
