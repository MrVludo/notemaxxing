import { changeEvents, deleteEvents, eventNoteId, inSeries, linkOne, linkSeries, sameTitle } from '../data/actions'
import { get, put } from '../data/store'
import type { CalEvent } from '../data/types'
import { toast } from './overlay'

export function deleteWithUndo(events: CalEvent[]) {
  const notes = events.map(e => get('notes', eventNoteId(e.id))).filter(n => n !== undefined)
  deleteEvents(events)
  toast(events.length > 1 ? `${events.length} events deleted` : 'Event deleted', {
    label: 'Undo',
    run() {
      put('events', events)
      put('notes', notes)
    },
  })
}

/** Imported events come back with every update, so they are hidden instead of deleted. */
export function hideEvents(events: CalEvent[]) {
  put('events', events.map(e => ({ ...e, hidden: true })))
  toast(events.length > 1 ? `${events.length} events hidden` : 'Event hidden', { label: 'Undo', run: () => put('events', events) })
}

export function moveEvent(old: CalEvent, next: CalEvent) {
  const later = inSeries(old, 'later').length - 1
  changeEvents(old, next, 'one')
  if (later < 1) return
  toast('Only this one was moved', {
    label: later > 1 ? `Move the ${later} later ones too` : 'Move the later one too',
    run() {
      put('events', [old])
      changeEvents(old, next, 'later')
    },
  })
}

/** Set the course of an event and of the whole series it belongs to, with a way back to just this one. */
export function changeCourse(e: CalEvent, courseId: string | null) {
  const before = sameTitle(e)
  const link = (id: string | null) => (e.calendarId ? linkSeries(e, id) : put('events', before.map(o => ({ ...o, courseId: id }))))
  link(courseId)
  if (before.length < 2) return
  toast(`Changed for all ${before.length} events with this title`, {
    label: 'Only this one',
    run() {
      link(e.courseId)
      put('events', before.filter(o => o.id !== e.id))
      linkOne(e, courseId)
    },
  })
}
