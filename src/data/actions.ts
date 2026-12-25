import { addDays, atMinutes, daysBetween, minutesOf, startOfDay } from '../lib/dates'
import { spanAt } from '../lib/repeat'
import { matchCourse } from './ics-match'
import { get, list, put, remove } from './store'
import type { CalEvent, Color, Course, Note } from './types'

export const HUES = [255, 25, 145, 305, 75, 205, 350, 115, 280, 50, 175, 330]

export const nextHue = () => {
  const used = list('courses').map(c => c.hue)
  const uses = (h: Color) => used.filter(u => u === h).length
  return HUES.reduce((best, h) => (uses(h) < uses(best) ? h : best))
}

/* ---------- courses ---------- */

export function saveCourse(c: Omit<Course, 'updatedAt'>) {
  put('courses', [c])
  applyRules()
}

/** Re-link imported events after courses or their rules changed. Hand-picked links stay. */
export function applyRules() {
  const courses = list('courses')
  put(
    'events',
    list('events')
      .filter(e => e.calendarId && !e.pinned)
      .map(e => ({ ...e, courseId: matchCourse(e, courses) }))
      .filter(e => e.courseId !== get('events', e.id)!.courseId),
  )
}

/** Notes and events of a deleted course stay, just without a course. */
export function deleteCourse(id: string) {
  remove('courses', [id])
  put('notes', list('notes').filter(n => n.courseId === id).map(n => ({ ...n, courseId: null })))
  put(
    'events',
    list('events').filter(e => e.courseId === id).map(e => ({ ...e, courseId: null, pinned: false })),
  )
  applyRules()
}

/* ---------- events ---------- */

export const eventColor = (e: CalEvent): Color | undefined => e.hue ?? get('courses', e.courseId)?.hue

export const sameTitle = (e: CalEvent) =>
  e.calendarId ? list('events').filter(o => o.calendarId === e.calendarId && o.title === e.title) : inSeries(e, 'all')

export type Scope = 'one' | 'later' | 'all'

/** Events that were created together by repeating. */
export const inSeries = (e: CalEvent, scope: Scope) =>
  e.seriesId && scope !== 'one' ? list('events').filter(o => o.seriesId === e.seriesId && (scope === 'all' || o.start >= e.start)) : [e]

const SHARED = ['title', 'kind', 'allDay', 'courseId', 'hue', 'remind', 'location'] as const

/** Make the change from `old` to `next` also in the rest of the series, each event on its own day. */
export function changeEvents(old: CalEvent, next: CalEvent, scope: Scope) {
  const changed = Object.fromEntries(SHARED.filter(k => old[k] !== next[k]).map(k => [k, next[k]]))
  const moved = old.start !== next.start || old.end !== next.end
  const days = daysBetween(old.start, next.start)
  put('events', inSeries(old, scope).map(e => {
    if (e.id === old.id) return next
    const start = atMinutes(addDays(startOfDay(e.start), days), minutesOf(next.start))
    return { ...e, ...changed, ...(moved && spanAt(next, start)) }
  }))
}

/** Link every imported event with this title to the course, now and in later imports. */
export function linkSeries(e: CalEvent, courseId: string | null) {
  put(
    'courses',
    list('courses').flatMap(c => {
      const others = c.rules.filter(r => r !== e.title)
      const rules = c.id === courseId ? [...others, e.title] : others
      return rules.length === c.rules.length && c.id !== courseId ? [] : [{ ...c, rules }]
    }),
  )
  // Without a course there is no rule to hold the choice, so pin it on the events.
  put('events', sameTitle(e).map(o => ({ ...o, courseId, pinned: courseId === null })))
}

export const linkOne = (e: CalEvent, courseId: string | null) =>
  put('events', [{ ...e, courseId, pinned: true }])

export function removeCalendar(id: string) {
  const events = list('events').filter(e => e.calendarId === id)
  const withNotes = events.filter(e => hasNote(e.id))
  // Lectures with notes become ordinary events, so the notes keep their place.
  put('events', withNotes.map(e => ({ ...e, calendarId: null })))
  remove('events', events.filter(e => !hasNote(e.id)).map(e => e.id))
  remove('calendars', [id])
}

/* ---------- notes ---------- */

/** Fixed ID: two devices opening the same lecture offline write to the same note. */
export const eventNoteId = (eventId: string) => `note:${eventId}`

export const hasNote = (eventId: string) => !!get('notes', eventNoteId(eventId))?.text.trim()

export const noteCourse = (n: Note) => (n.eventId ? get('events', n.eventId)?.courseId : n.courseId) ?? null

export const noteColor = (n: Note) => get('courses', noteCourse(n))?.hue

export const noteTitle = (n: Note) => (n.eventId ? get('events', n.eventId)?.title : n.title) || 'Untitled'

export const notePath = (n: Note) =>
  n.eventId && get('events', n.eventId) ? `/event/${encodeURIComponent(n.eventId)}` : `/note/${encodeURIComponent(n.id)}`

export const eventPath = (e: { id: string }) => `/event/${encodeURIComponent(e.id)}`

export function createNote(courseId: string | null): Note {
  const now = Date.now()
  const note: Note = { id: crypto.randomUUID(), title: '', courseId, eventId: null, text: '', createdAt: now, updatedAt: now }
  put('notes', [note])
  return note
}

/** "CS-A1110 Programming 1, Lecture" -> "Programming 1, Lecture": the colour already says which course it is. */
export function shortTitle(e: CalEvent, course?: Course) {
  return without(e.title, course?.code)
}

/** Next to the course itself its name is noise too: "Calculus 1 (SCI), Lecture" -> "Lecture" */
export const sessionTitle = (e: CalEvent, course?: Course) =>
  without(shortTitle(e, course), course?.name).replace(/^\([^)]*\),\s*/, '')

const without = (title: string, part = '') =>
  (part && title.replace(part, '').replace(/^[\s\-–:|,]+|[\s\-–:|,]+$/g, '')) || title

/** Notes written for a deleted event stay in its course as ordinary notes. */
export function deleteEvents(events: CalEvent[]) {
  put('notes', events.flatMap(e => {
    const note = get('notes', eventNoteId(e.id))
    return note?.text.trim() ? [{ ...note, eventId: null, title: e.title, courseId: e.courseId }] : []
  }))
  remove('events', events.map(e => e.id))
}
