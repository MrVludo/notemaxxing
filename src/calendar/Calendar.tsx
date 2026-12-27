import { useEffect, useMemo, useRef, useState } from 'react'
import { useTable } from '../data/store'
import { addDays, fmtMonth, fmtMonthShort, HOUR, MIN } from '../lib/dates'
import { isTyping, letter } from '../lib/keys'
import { moveEvent } from '../ui/eventActions'
import { Icon } from '../ui/Icon'
import { dialog, toast } from '../ui/overlay'
import type { Lookup } from './EventChip'
import { MonthGrid } from './MonthGrid'
import { calendar, COLUMNS, followToday, goToday, leaveDay, pageStart, scroll, setView, showHour, slide, turn, VIEWS, type View } from './state'
import { TimeGrid, useToday } from './TimeGrid'
import { useGestures, type Drag } from './useGestures'

const newAt = (start: number, loose = false) => dialog.set({ type: 'event', event: { start, end: start + HOUR }, loose })

/** Next full hour today, or 10:00 on another visible day. */
function newEvent() {
  const { view, anchor } = calendar.get()
  const now = Date.now()
  const start = pageStart(calendar.get())
  const onScreen = view === 'month' || (now >= start && now < addDays(start, COLUMNS[view]))
  newAt(onScreen ? Math.ceil(now / HOUR) * HOUR : new Date(anchor).setHours(10), true)
}

export function Calendar() {
  const place = calendar.use()
  const { view, anchor, back } = place
  const all = useTable('events')
  const calendars = useTable('calendars')
  const events = useMemo(() => {
    const hidden = new Set(calendars.filter(c => c.hidden).map(c => c.id))
    return all.filter(e => !e.hidden && !(e.calendarId && hidden.has(e.calendarId))).sort((a, b) => a.start - b.start)
  }, [all, calendars])
  const courses = useTable('courses')
  const notes = useTable('notes')
  const [ghost, setGhost] = useState<Drag | null>(null)
  const [ahead, setAhead] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const today = useToday()
  useEffect(() => followToday(today), [today])

  const lookup = useMemo<Lookup>(
    () => ({
      courses: new Map(courses.map(c => [c.id, c])),
      noted: new Set(notes.filter(n => n.eventId && n.text.trim()).map(n => n.eventId!)),
    }),
    [courses, notes],
  )

  useGestures(root, {
    setGhost,
    turn,
    slide(n) {
      setAhead(0)
      slide(n)
    },
    ahead: setAhead,
    drop({ mode, zone, event, start, end }, touch) {
      if (mode !== 'create') return moveEvent(event!, { ...event!, start, end }, touch)
      dialog.set({ type: 'event', event: { start, end, allDay: zone === 'days' } })
    },
    tapEmpty(zone, time, touch) {
      if (zone === 'days') dialog.set({ type: 'event', event: { start: time, end: addDays(time, 1), allDay: true } })
      else if (touch) return // too easy to hit while scrolling; a long press creates
      else newAt(Math.floor(time / (30 * MIN)) * 30 * MIN)
    },
    locked: () => toast('This comes from an imported calendar, so its time can’t be changed here'),
    zoom(factor, clientY) {
      const el = root.current!.querySelector<HTMLElement>('[data-scroller]')
      if (!el) return
      // Keep the time under the fingers in place.
      const y = clientY - el.getBoundingClientRect().top
      const hour = Math.min(160, Math.max(el.clientHeight / 24, 24, scroll.hour * factor))
      const top = (el.scrollTop + y) * (hour / scroll.hour) - y
      showHour(el, hour)
      el.scrollTop = top
      localStorage.setItem('hour', String(hour))
    },
  })

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || dialog.get() || isTyping(e)) return
      const k = letter(e)
      const v = VIEWS.find(v => v.key === k)
      if (v) setView(v.id)
      else if (k === 't') goToday()
      else if (k === 'n') newEvent()
      else if (k === 'ArrowLeft') turn(-1)
      else if (k === 'ArrowRight') turn(1)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  const start = pageStart(place)
  // A week belongs to the month its Thursday is in, like its number does to the year.
  const month = view === 'week' ? addDays(start, 3) : anchor
  const isToday = pageStart({ view, anchor: today }) === start
  const backTo = back && VIEWS.find(v => v.id === back.view)!.label
  return (
    <div className="calendar">
      <header className="cal-bar">
        {backTo && (
          <button className="back" onClick={leaveDay} aria-label={`Back to ${backTo}`} title={`Back to ${backTo}`}>
            <Icon name="left" /> <span>{backTo}</span>
          </button>
        )}
        <h1>
          <span className="only-wide">{fmtMonth(month)}</span>
          <span className="only-narrow">{fmtMonthShort(month)}</span>
        </h1>
        <div className="only-wide pager">
          <button className="icon-btn" onClick={() => turn(-1)} aria-label="Previous"><Icon name="left" /></button>
          <button className="icon-btn" onClick={() => turn(1)} aria-label="Next"><Icon name="right" /></button>
        </div>
        <button className={back ? 'btn only-wide' : 'btn'} onClick={goToday} disabled={isToday}>Today</button>
        <span className="spacer" />
        <div className="segments only-wide" role="group" aria-label="View">
          {VIEWS.map(v => (
            <button key={v.id} aria-pressed={v.id === view} onClick={() => setView(v.id)} title={`${v.label} (${v.key.toUpperCase()})`}>
              {v.label}
            </button>
          ))}
        </div>
        <select className="only-narrow" aria-label="View" value={view} onChange={e => setView(e.target.value as View)}>
          {VIEWS.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
        </select>
        <button className="btn primary" onClick={newEvent} aria-label="New event">
          <Icon name="plus" /> <span className="only-wide">New event</span>
        </button>
      </header>
      <div ref={root} className={ghost ? 'surface dragging' : 'surface'}>
        {view === 'month' ? (
          <MonthGrid anchor={anchor} events={events} lookup={lookup} ghost={ghost} />
        ) : (
          <TimeGrid key={view} view={view} start={start} ahead={ahead} events={events} lookup={lookup} ghost={ghost} />
        )}
      </div>
    </div>
  )
}
