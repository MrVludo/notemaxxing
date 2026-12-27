import { useMemo, useState, type FormEvent } from 'react'
import { COLUMNS, calendar, pageStart } from '../calendar/state'
import { changeEvents, eventColor, inSeries, type Scope } from '../data/actions'
import { useCourses } from '../data/courses'
import { get, put } from '../data/store'
import type { CalEvent, Color, Kind } from '../data/types'
import { act } from '../data/undo'
import { colorStyle } from '../lib/color'
import { addDays, addMonths, atMinutes, daysBetween, fmtDate, fmtDay, fmtRelativeDay, fmtTime, fmtWeekday, fmtWhen, fromInputs, HOUR, inText, minutesOf, startOfDay, toDateInput } from '../lib/dates'
import { guessCourse, readLine, type Quick } from '../lib/quick'
import { occurrences, REPEATS, spanAt, type Repeat } from '../lib/repeat'
import { navigate } from '../lib/router'
import { ColorPicker } from './ColorPicker'
import { CourseOptions } from './CourseOptions'
import { DayPicker } from './DayPicker'
import { deleteWithUndo } from './eventActions'
import { RemindSelect } from './RemindSelect'
import { closeDialog, Dialog, toast } from './overlay'
import { TitleLine } from './TitleLine'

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

interface Fields {
  kind: Kind
  allDay: boolean
  courseId: string
  date: string
  from: string
  to: string
  lastDate: string
  hue?: Color
  remind?: number[]
  repeat: Repeat | 'days' | ''
  until: string
  /** The other days: chosen one by one, or repeating too, as in "every mon and wed". */
  days: number[]
  location: string
}

const clock = (minutes: number) => fmtTime(atMinutes(0, minutes))

/** What the line says, as fields of the form. `loose`: the time in the form is only a guess. */
function toFields(q: Quick, courseId: string | undefined, before: Fields, loose: boolean): Partial<Fields> {
  const kind = q.kind ?? before.kind
  const [day, ...others] = q.days
  const timed = q.start !== undefined
  return {
    ...(q.kind && { kind }),
    ...(courseId && { courseId }),
    ...(day !== undefined && { date: toDateInput(day), lastDate: toDateInput(q.lastDay ?? day) }),
    ...(others.length > 0 && { repeat: 'days', days: others }),
    ...(q.repeat && { repeat: q.repeat }),
    ...(q.until && { until: toDateInput(q.until) }),
    ...(timed && { allDay: false, from: clock(q.start!), to: clock(q.end ?? q.start! + 60) }),
    // A day without a time: due by midnight, or the whole day unless a time was chosen in the calendar.
    ...(!timed && day !== undefined && loose && (kind === 'deadline' ? { from: '23:59' } : { allDay: true })),
    ...(q.allDay && { allDay: true }),
    ...(q.place && { location: q.place }),
  }
}

/** The start and end that the form describes; undefined while a field is empty. */
function span({ kind, allDay, date, from, to, lastDate }: Fields) {
  const start = fromInputs(date, allDay ? undefined : from)
  let end = start
  if (allDay) end = addDays(Math.max(start, fromInputs(lastDate)), 1)
  else if (kind !== 'deadline') {
    end = fromInputs(date, to)
    if (end <= start) end = addDays(end, 1) // ends after midnight
  }
  return Number.isNaN(start) || Number.isNaN(end) ? undefined : { start, end }
}

/** Create an event, or edit one made here. Imported events are read-only and never open this. */
export function EventDialog({ event, loose = false }: { event: Partial<CalEvent>; loose?: boolean }) {
  const { current } = useCourses()
  const [initial] = useState((): Fields => {
    const start = event.start ?? Date.now()
    const end = event.end ?? start + HOUR
    return {
      kind: event.kind ?? 'event',
      allDay: event.allDay ?? false,
      courseId: event.courseId ?? '',
      date: toDateInput(start),
      from: event.allDay ? '10:00' : fmtTime(start),
      to: event.allDay ? '12:00' : fmtTime(end > start ? end : start + HOUR),
      lastDate: toDateInput(event.allDay ? addDays(end, -1) : start),
      hue: event.hue,
      remind: event.remind,
      repeat: '',
      until: '',
      days: [],
      location: event.location ?? '',
    }
  })
  const isNew = event.title === undefined
  const [text, setText] = useState(event.title ?? '')
  /** Fields set by hand. They win over the line, until the line says something new about them. */
  const [own, setOwn] = useState<Partial<Fields>>({})
  const [literal, setLiteral] = useState(!isNew)
  const [open, setOpen] = useState(!isNew)
  const [scope, setScope] = useState<Scope>('one')

  const read = (line: string) => {
    const q = readLine(line, event.start ?? Date.now())
    return { q, fields: toFields(q, event.courseId ? undefined : guessCourse(q.title, current), initial, loose) }
  }
  const said = useMemo(() => (literal ? undefined : read(text)), [text, literal, current])
  const f: Fields = { ...initial, ...said?.fields, ...own }
  if (own.until === undefined) f.until ||= toDateInput(addMonths(fromInputs(f.date) || Date.now(), 4) - 1) // about a term
  const set = (change: Partial<Fields>) => setOwn({ ...own, ...change })
  /** The last day moves along, so the event stays as long as it is. */
  const setDate = (date: string) => {
    const days = daysBetween(fromInputs(f.date), fromInputs(date))
    set({ date, ...(f.repeat !== 'days' && { days: [] }), ...(days && { lastDate: toDateInput(addDays(fromInputs(f.lastDate), days)) }) })
  }

  function type(line: string) {
    setText(line)
    if (literal) {
      if (isNew && !line) setLiteral(false)
      return
    }
    const next = read(line).fields
    const news = (k: string) => k in next && String(next[k as keyof Fields]) !== String(said?.fields[k as keyof Fields])
    setOwn(Object.fromEntries(Object.entries(own).filter(([k]) => !news(k === 'remind' ? 'allDay' : k))))
  }

  const title = (said ? said.q.title : text.trim()) || KINDS.find(k => k.id === f.kind)!.label
  const time = span(f)
  const others = f.repeat && time ? f.days.filter(d => d !== startOfDay(time.start)) : []
  const several = others.length > 0 && time && [...new Set([time.start, ...others].map(f.repeat.endsWith('week') || f.repeat === '2weeks' ? fmtWeekday : fmtDay))].join(', ').replace(/, ([^,]*)$/, ' and $1')

  function save(e: FormEvent) {
    e.preventDefault()
    if (!time) return
    const old = get('events', event.id)
    const next = {
      description: '', categories: '', calendarId: null, updatedAt: 0,
      ...old,
      ...time,
      id: old?.id ?? crypto.randomUUID(),
      title, kind: f.kind, allDay: f.allDay,
      courseId: f.courseId || null,
      hue: f.hue,
      remind: f.remind,
      location: f.location.trim(),
    }
    const { repeat } = f
    const chosen = [time.start, ...others.map(d => (f.allDay ? d : atMinutes(d, minutesOf(time.start))))]
    const starts = !repeat || repeat === 'days' ? chosen
      : [...new Set(chosen.flatMap(at => occurrences(at, repeat, Math.max(at, fromInputs(f.until)))))]
    act(old ? 'Event changed' : starts.length > 1 ? `${starts.length} events added` : 'Event added', () => {
      if (old?.seriesId) return changeEvents(old, next, scope)
      const seriesId = starts.length > 1 ? crypto.randomUUID() : undefined
      put('events', starts.map((at, i) => ({ ...next, ...spanAt(next, at), ...(seriesId && { seriesId }), id: i ? crypto.randomUUID() : next.id })))
    })
    closeDialog()
    if (!old) tellWhere(next)
  }

  function del() {
    const e = get('events', event.id)
    if (!e) return
    closeDialog()
    navigate('/', { replace: true })
    deleteWithUndo(inSeries(e, scope))
  }

  const repeats = !open && (
    f.repeat === 'days' ? others.length > 0 && `and ${others.length} more ${others.length > 1 ? 'days' : 'day'}`
    : f.repeat && `${REPEATS.find(r => r.id === f.repeat)!.label.toLowerCase()}${several ? ` on ${several}` : ''} until ${fmtDate(fromInputs(f.until))}`
  )
  const year = time && time.start > addMonths(Date.now(), 6) ? ` ${new Date(time.start).getFullYear()}` : ''

  return (
    <Dialog title={event.id ? 'Edit event' : 'New event'}>
      <form onSubmit={save} className="form">
        <TitleLine value={text} onChange={type} marks={said?.q.marks ?? []} placeholder={isNew ? 'Lab fri 14-16 T1' : 'Title'} />
        {!open && time && (
          <button type="button" className={`draft${f.kind === 'deadline' || f.kind === 'exam' ? ' solid' : ''}`}
            style={colorStyle(eventColor({ hue: f.hue, courseId: f.courseId || null } as CalEvent))} onClick={() => setOpen(true)}>
            <b>{title}</b>
            <span>{f.kind === 'deadline' && 'Due '}{f.kind === 'deadline' ? inText(fmtWhen({ ...time, allDay: f.allDay })) : fmtWhen({ ...time, allDay: f.allDay })}{year}</span>
            {repeats && <span>{repeats[0].toUpperCase() + repeats.slice(1)}</span>}
            {(f.location || f.courseId) && <span>{[f.location, get('courses', f.courseId)?.name].filter(Boolean).join(', ')}</span>}
          </button>
        )}
        {!open && (
          <div className="row">
            <button type="button" className="more-toggle" onClick={() => setOpen(true)}>Type, course, repeat, reminder</button>
            <span className="spacer" />
            {!!said?.q.marks.length && <button type="button" className="more-toggle" onClick={() => setLiteral(true)}>Keep text as it is</button>}
          </div>
        )}
        {open && (
          <>
            <div className="row">
              <label className="field grow">
                {f.allDay ? 'First day' : 'Date'}
                <input type="date" required value={f.date} onChange={e => setDate(e.target.value)} />
              </label>
              {f.allDay ? (
                <label className="field grow">
                  Last day
                  <input type="date" required min={f.date} value={f.lastDate < f.date ? f.date : f.lastDate} onChange={e => set({ lastDate: e.target.value })} />
                </label>
              ) : (
                <>
                  <label className="field time">
                    {f.kind === 'deadline' ? 'Due' : 'From'}
                    <input type="time" required value={f.from} onChange={e => set({ from: e.target.value })} />
                  </label>
                  {f.kind !== 'deadline' && (
                    <label className="field time">
                      To
                      <input type="time" required value={f.to} onChange={e => set({ to: e.target.value })} />
                    </label>
                  )}
                </>
              )}
            </div>
            <label className="check">
              {/* The choices of reminders are different. */}
              <input type="checkbox" checked={f.allDay} onChange={e => set({ allDay: e.target.checked, remind: undefined })} /> All day
            </label>
            <div className="segments" role="group" aria-label="Type">
              {KINDS.map(k => (
                <button key={k.id} type="button" aria-pressed={k.id === f.kind} onClick={() => set({ kind: k.id })}>{k.label}</button>
              ))}
            </div>
            <label className="field">
              Course
              <select value={f.courseId} onChange={e => set({ courseId: e.target.value })}><CourseOptions none="No course" /></select>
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
              <>
                <div className="row">
                  <label className="field grow">
                    Repeat{several && f.repeat !== 'days' && ` on ${several}`}
                    <select value={f.repeat} onChange={e => set({ repeat: e.target.value as Fields['repeat'], ...(e.target.value !== 'days' && { days: [] }) })}>
                      <option value="">Never</option>
                      {REPEATS.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}
                      <option value="days">On the days I choose</option>
                    </select>
                  </label>
                  {f.repeat && f.repeat !== 'days' && (
                    <label className="field grow">
                      Last day
                      <input type="date" required min={f.date} value={f.until} onChange={e => set({ until: e.target.value })} />
                    </label>
                  )}
                </div>
                {f.repeat === 'days' && time && <DayPicker own={time.start} days={others} onChange={days => set({ days })} />}
              </>
            )}
            <label className="field">
              Reminder
              <RemindSelect event={f} onChange={remind => set({ remind })} />
            </label>
            <label className="field">
              Place
              <input value={f.location} onChange={e => set({ location: e.target.value })} />
            </label>
            <ColorPicker value={f.hue} onChange={hue => set({ hue })} inherit={{ label: f.courseId ? 'Same as the course' : 'No colour', color: get('courses', f.courseId)?.hue }} />
          </>
        )}
        <div className="actions">
          {event.id && <button type="button" className="btn danger" onClick={del}>Delete</button>}
          <span className="spacer" />
          <button type="button" className="btn" onClick={closeDialog}>Cancel</button>
          <button className="btn primary">{f.repeat === 'days' && others.length ? `Save ${others.length + 1} events` : 'Save'}</button>
        </div>
      </form>
    </Dialog>
  )
}

/** An event named by its day may land off the screen, and then it would seem that nothing happened. */
function tellWhere({ start }: CalEvent) {
  const place = calendar.get()
  const first = pageStart(place)
  const last = place.view === 'month' ? addMonths(first, 1) : addDays(first, COLUMNS[place.view])
  if (location.pathname !== '/' || (start >= first && start < last)) return
  toast(`Added on ${inText(fmtRelativeDay(start))}`, { label: 'Show', run: () => calendar.set({ view: place.view, anchor: startOfDay(start) }) })
}
