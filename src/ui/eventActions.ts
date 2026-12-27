import { changeEvents, deleteEvents, inSeries, linkOne, linkSeries, sameTitle } from '../data/actions'
import { put } from '../data/store'
import type { CalEvent } from '../data/types'
import { act, redo, undo, type Step } from '../data/undo'
import { fmtRelativeDay, fmtTime, inText } from '../lib/dates'
import { closeDialog, toast, type Action } from './overlay'

/* ---------- undo ---------- */

const CHANGED = 'It has been changed since, so it stays as it is'

const undoButton = (step: Step): Action => ({
  label: 'Undo',
  run: () => undo(step)?.changes.length === 0 && toast(CHANGED),
})

/** For what is easy to do by accident: says what was done and offers to take it back. */
export const actWithUndo = (what: string, run: () => void) => {
  const step = act(what, run)
  toast(what, undoButton(step))
}

/** Ctrl+Z and Ctrl+Shift+Z. What went back may be off the screen, so it is said in words. */
export function step(back: boolean) {
  const s = back ? undo() : redo()
  if (!s) return
  closeDialog() // the menu of an event that may be gone
  toast(s.changes.length ? `${back ? 'Undone' : 'Done again'}: ${s.what}` : CHANGED)
}

/* ---------- events ---------- */

const counted = (events: CalEvent[], done: string) => (events.length > 1 ? `${events.length} events ${done}` : `Event ${done}`)

export const deleteWithUndo = (events: CalEvent[]) => actWithUndo(counted(events, 'deleted'), () => deleteEvents(events))

/** Imported events come back with every update, so they are hidden instead of deleted. */
export const hideEvents = (events: CalEvent[]) =>
  actWithUndo(counted(events, 'hidden'), () => put('events', events.map(e => ({ ...e, hidden: true }))))

/** A finger is less exact than a mouse and has no Ctrl+Z, so it gets to see where the event went. */
export function moveEvent(old: CalEvent, next: CalEvent, touch: boolean) {
  const later = inSeries(old, 'later').length - 1
  const moved = act('Event moved', () => changeEvents(old, next, 'one'))
  const buttons = touch ? [undoButton(moved)] : []
  if (later > 0) {
    toast('Only this one was moved', {
      label: later > 1 ? `Move the ${later} later ones too` : 'Move the later one too',
      run() {
        undo(moved)
        actWithUndo(`${later + 1} events moved`, () => changeEvents(old, next, 'later'))
      },
    }, ...buttons)
  } else if (touch) {
    const day = inText(fmtRelativeDay(next.start))
    toast(next.start === old.start ? `Ends at ${fmtTime(next.end)}` : `Moved to ${day}${next.allDay ? '' : `, ${fmtTime(next.start)}`}`, ...buttons)
  }
}

export const setDone = (e: CalEvent, done: boolean) =>
  void act(done ? 'Marked as done' : 'Marked as not done', () => put('events', [{ ...e, done }]))

/** Set the course of an event and of the whole series it belongs to, with a way back to just this one. */
export function changeCourse(e: CalEvent, courseId: string | null) {
  const before = sameTitle(e)
  const linked = act('Course changed', () =>
    e.calendarId ? linkSeries(e, courseId) : put('events', before.map(o => ({ ...o, courseId }))))
  if (before.length < 2) return
  toast(`Changed for all ${before.length} events with this title`, {
    label: 'Only this one',
    run() {
      undo(linked)
      act('Course changed', () => linkOne(e, courseId))
    },
  })
}
