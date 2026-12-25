import { useState, type FormEvent } from 'react'
import { changeEvents, inSeries, type Scope } from '../data/actions'
import { get, put, useTable } from '../data/store'
import type { CalEvent, Kind } from '../data/types'
import { addDays, addMonths, fromInputs, HOUR, toDateInput, fmtTime } from '../lib/dates'
import { occurrences, REPEATS, spanAt, type Repeat } from '../lib/repeat'
import { navigate } from '../lib/router'
import { ColorPicker } from './ColorPicker'
import { deleteWithUndo } from './eventActions'
import { RemindSelect } from './RemindSelect'
import { closeDialog, Dialog } from './overlay'

const KINDS: { id: Kind; label: string }[] = [
  { id: 'event', label: 'Event' },
  { id: 'class', label: 'Class' },
  { id: 'exam', label: 'Exam' },
  { id: 'deadline', label: 'Deadline' },
]
const SCOPES: { id: Scope; label: string }[] = [
  { id: 'one', label: 'This one' },
  { id: 'later', label: 'This and later' },
  { id: 'all', label: 'All' },
]

/** Create an event, or edit one made here. Imported events are read-only and never open this. */
export function EventDialog({ event }: { event: Partial<CalEvent> }) {
  const courses = useTable('courses')
  const start = event.start ?? Date.now()
  const end = event.end ?? start + HOUR
  const [title, setTitle] = useState(event.title ?? '')
  const [kind, setKind] = useState<Kind>(event.kind ?? 'event')
  const [allDay, setAllDay] = useState(event.allDay ?? false)
  const [courseId, setCourseId] = useState(event.courseId ?? '')
  const [date, setDate] = useState(toDateInput(start))
  const [from, setFrom] = useState(event.allDay ? '10:00' : fmtTime(start))
  const [to, setTo] = useState(event.allDay ? '12:00' : fmtTime(end > start ? end : start + HOUR))
  const [lastDate, setLastDate] = useState(toDateInput(event.allDay ? addDays(end, -1) : start))
  const [hue, setHue] = useState(event.hue)
  const [remind, setRemind] = useState(event.remind)
  const [repeat, setRepeat] = useState<Repeat | ''>('')
  const [until, setUntil] = useState(() => toDateInput(addMonths(start, 4) - 1))
  const [scope, setScope] = useState<Scope>('one')
  const [location, setLocation] = useState(event.location ?? '')

  function save(e: FormEvent) {
    e.preventDefault()
    let s = fromInputs(date, allDay ? undefined : from)
    let t: number
    if (allDay) t = addDays(Math.max(s, fromInputs(lastDate)), 1)
    else if (kind === 'deadline') t = s
    else {
      t = fromInputs(date, to)
      if (t <= s) t = addDays(t, 1) // ends after midnight
    }
    if (Number.isNaN(s) || Number.isNaN(t)) return
    const old = get('events', event.id)
    const next = {
      description: '', categories: '', calendarId: null, updatedAt: 0,
      ...old,
      id: old?.id ?? crypto.randomUUID(),
      title: title.trim() || (kind === 'deadline' ? 'Deadline' : kind === 'class' ? 'Class' : kind === 'exam' ? 'Exam' : 'Event'),
      kind, allDay, start: s, end: t,
      courseId: courseId || null,
      hue,
      remind,
      location: location.trim(),
    }
    if (old?.seriesId) changeEvents(old, next, scope)
    else if (repeat) {
      const seriesId = crypto.randomUUID()
      const starts = occurrences(s, repeat, Math.max(s, fromInputs(until)))
      put('events', starts.map((at, i) => ({ ...next, ...spanAt(next, at), seriesId, id: i ? crypto.randomUUID() : next.id })))
    } else put('events', [next])
    closeDialog()
  }

  function del() {
    const e = get('events', event.id)
    if (!e) return
    closeDialog()
    navigate('/', { replace: true })
    deleteWithUndo(inSeries(e, scope))
  }

  return (
    <Dialog title={event.id ? 'Edit event' : 'New event'}>
      <form onSubmit={save} className="form">
        <input className="title-input" value={title} onChange={e => setTitle(e.target.value)} placeholder="Title" aria-label="Title" autoFocus />
        <div className="segments" role="group" aria-label="Type">
          {KINDS.map(k => (
            <button key={k.id} type="button" aria-pressed={k.id === kind} onClick={() => setKind(k.id)}>{k.label}</button>
          ))}
        </div>
        <label className="field">
          Course
          <select value={courseId} onChange={e => setCourseId(e.target.value)}>
            <option value="">No course</option>
            {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <div className="row">
          <label className="field grow">
            {allDay ? 'First day' : 'Date'}
            <input type="date" required value={date} onChange={e => setDate(e.target.value)} />
          </label>
          {allDay ? (
            <label className="field grow">
              Last day
              <input type="date" required min={date} value={lastDate < date ? date : lastDate} onChange={e => setLastDate(e.target.value)} />
            </label>
          ) : (
            <>
              <label className="field time">
                {kind === 'deadline' ? 'Due' : 'From'}
                <input type="time" required value={from} onChange={e => setFrom(e.target.value)} />
              </label>
              {kind !== 'deadline' && (
                <label className="field time">
                  To
                  <input type="time" required value={to} onChange={e => setTo(e.target.value)} />
                </label>
              )}
            </>
          )}
        </div>
        <label className="check">
          <input type="checkbox" checked={allDay} onChange={e => {
            setAllDay(e.target.checked)
            setRemind(undefined) // the choices are different
          }} /> All day
        </label>
        {event.seriesId ? (
          <div className="field">
            This event repeats. Change or delete
            <div className="segments" role="group" aria-label="Which events">
              {SCOPES.map(s => (
                <button key={s.id} type="button" aria-pressed={s.id === scope} onClick={() => setScope(s.id)}>{s.label}</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="row">
            <label className="field grow">
              Repeat
              <select value={repeat} onChange={e => setRepeat(e.target.value as Repeat | '')}>
                <option value="">Never</option>
                {REPEATS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </label>
            {repeat && (
              <label className="field grow">
                Last day
                <input type="date" required min={date} value={until} onChange={e => setUntil(e.target.value)} />
              </label>
            )}
          </div>
        )}
        <label className="field">
          Reminder
          <RemindSelect event={{ allDay, kind, remind }} onChange={setRemind} />
        </label>
        <label className="field">
          Place
          <input value={location} onChange={e => setLocation(e.target.value)} />
        </label>
        <ColorPicker value={hue} onChange={setHue} inherit={{ label: courseId ? 'Same as the course' : 'No colour', color: get('courses', courseId)?.hue }} />
        <div className="actions">
          {event.id && <button type="button" className="btn danger" onClick={del}>Delete</button>}
          <span className="spacer" />
          <button type="button" className="btn" onClick={closeDialog}>Cancel</button>
          <button className="btn primary">Save</button>
        </div>
      </form>
    </Dialog>
  )
}
