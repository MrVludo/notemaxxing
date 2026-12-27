import { useEffect } from 'react'
import { eventColor, eventPath, hasNote, inSeries, sameTitle, shortTitle } from '../data/actions'
import { get, put, useTable } from '../data/store'
import type { CalEvent } from '../data/types'
import { act } from '../data/undo'
import { colorStyle } from '../lib/color'
import { fmtWhen } from '../lib/dates'
import { navigate } from '../lib/router'
import { changeCourse, deleteWithUndo, hideEvents, setDone } from '../ui/eventActions'
import { ColorPicker } from '../ui/ColorPicker'
import { CourseOptions } from '../ui/CourseOptions'
import { RemindSelect } from '../ui/RemindSelect'
import { deviceState, reminderSettings } from '../data/reminders'
import { describe, groupOf } from '../lib/reminders'
import { Icon } from '../ui/Icon'
import { closeDialog, dialog, Dialog, toast, type Anchor } from '../ui/overlay'

const DOUBLE_CLICK = 400

/**
 * The menu opens on the first click, so the second click of a double click lands on the
 * menu or its backdrop. Catch it before they do: on a phone it could hit "Delete".
 */
function useSecondClick({ left, right, top, bottom }: Anchor, run: () => void) {
  useEffect(() => {
    const opened = performance.now()
    let second = false
    const down = (e: PointerEvent) => {
      const { clientX: x, clientY: y } = e
      second = !e.button && performance.now() - opened < DOUBLE_CLICK && x >= left && x <= right && y >= top && y <= bottom
      if (second) e.stopPropagation()
    }
    const click = (e: MouseEvent) => {
      if (!second) return
      e.stopPropagation()
      e.preventDefault()
      run()
    }
    addEventListener('pointerdown', down, true)
    addEventListener('click', click, true)
    return () => {
      removeEventListener('pointerdown', down, true)
      removeEventListener('click', click, true)
    }
  }, []) // the menu is mounted anew for every event
}

/** What can be done with an event, shown next to it when it is pressed in the calendar. */
export function EventMenu({ id, anchor }: { id: string; anchor: Anchor }) {
  useTable('events')
  useTable('courses')
  const usual = reminderSettings.use()
  const event = get('events', id)
  const go = (path: string) => {
    closeDialog()
    navigate(path)
  }
  useSecondClick(anchor, () => go(eventPath({ id })))
  if (!event) return null
  const course = get('courses', event.courseId)
  const series = sameTitle(event)
  const later = inSeries(event, 'later')
  const remind = (events: CalEvent[], value: number[] | undefined) => {
    act('Reminder changed', () => put('events', events.map(e => ({ ...e, remind: value }))))
    if (value?.length === 0 || deviceState.get() === 'on') return
    closeDialog() // or it would cover the toast
    toast('Reminders are off on this device', { label: 'Set up', run: () => dialog.set({ type: 'reminders' }) })
  }
  const color = (events: CalEvent[], hue: CalEvent['hue']) => act('Colour changed', () => put('events', events.map(e => ({ ...e, hue }))))
  const leave = (run: () => void) => () => {
    closeDialog()
    run()
  }

  return (
    <Dialog title={event.title} anchor={anchor}>
      <div className="menu" style={colorStyle(eventColor(event))}>
        <header>
          <b>{shortTitle(event, course)}</b>
          <small>{fmtWhen(event)}</small>
          {event.location && <small>{event.location}</small>}
        </header>
        <button className="nav-item" onClick={() => go(eventPath(event))}>
          <Icon name="note" /> <span>{hasNote(id) ? 'Open notes' : 'Write notes'}</span>
        </button>
        {course && (
          <button className="nav-item" onClick={() => go(`/course/${course.id}`)}>
            <Icon name="book" /> <span>Open {course.name}</span>
          </button>
        )}
        <label className="nav-item over-select">
          <i className="dot" style={colorStyle(course?.hue)} /> <span>{course ? 'Change course' : 'Add to a course'}</span>
          <select aria-label="Course" value={course?.id ?? ''} onChange={e => {
            closeDialog() // or it would cover the toast that offers "Only this one"
            changeCourse(event, e.target.value || null)
          }}>
            <CourseOptions none="No course" />
          </select>
        </label>
        <ColorPicker
          value={event.hue}
          onChange={hue => color([get('events', id)!], hue)}
          inherit={{ label: course ? 'Same as the course' : 'No colour', color: course?.hue }}
        />
        {series.some(e => e.hue !== event.hue) && (
          <button className="nav-item small" onClick={() => color(series, event.hue)}>
            Use for all {series.length} with this title
          </button>
        )}
        {event.end >= Date.now() && !event.cancelled && (
          <>
            <label className="nav-item over-select">
              <Icon name="bell" /> <span>Reminder: {describe(event.remind ?? usual[groupOf(event)], event.allDay).toLowerCase()}</span>
              <RemindSelect event={event} onChange={value => remind([event], value)} />
            </label>
            {event.remind && series.some(e => String(e.remind) !== String(event.remind)) && (
              <button className="nav-item small" onClick={() => remind(series, event.remind)}>Same reminder for all {series.length} with this title</button>
            )}
          </>
        )}
        {event.kind === 'deadline' && (
          <label className="nav-item">
            <input type="checkbox" checked={!!event.done} onChange={e => setDone(event, e.target.checked)} /> Done
          </label>
        )}
        {!event.calendarId && (
          <button className="nav-item" onClick={() => dialog.set({ type: 'event', event })}>
            <Icon name="edit" /> Edit
          </button>
        )}
        <button className="nav-item" onClick={() => dialog.set({ type: 'event', event: { ...event, id: undefined, seriesId: undefined } })}>
          <Icon name="copy" /> Duplicate
        </button>
        {event.calendarId ? (
          <>
            <button className="nav-item" onClick={leave(() => hideEvents([event]))}><Icon name="hide" /> Hide</button>
            {series.length > 1 && (
              <button className="nav-item" onClick={leave(() => hideEvents(series))}><Icon name="hide" /> Hide all {series.length} with this title</button>
            )}
          </>
        ) : (
          <>
            <button className="nav-item danger" onClick={leave(() => deleteWithUndo([event]))}><Icon name="trash" /> Delete</button>
            {later.length > 1 && (
              <button className="nav-item danger" onClick={leave(() => deleteWithUndo(later))}><Icon name="trash" /> Delete this and {later.length - 1} later</button>
            )}
          </>
        )}
      </div>
    </Dialog>
  )
}
