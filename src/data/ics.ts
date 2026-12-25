import ICAL from 'ical.js'
import { addDays, daysBetween, startOfDay } from '../lib/dates'
import { matchCourse } from './ics-match'
import { tidySisu } from './sisu'
import type { CalEvent, Calendar, Course, Kind } from './types'

export interface ParsedEvent {
  /** Same event in a later export of the calendar gives the same key, even if it was moved. */
  key: string
  title: string
  start: number
  end: number
  allDay: boolean
  location: string
  description: string
  categories: string
  cancelled: boolean
}

export interface ParsedCalendar {
  name: string
  events: ParsedEvent[]
}

const MAX_OCCURRENCES = 1000

export function parseIcs(text: string): ParsedCalendar {
  const root = new ICAL.Component(ICAL.parse(text))
  for (const tz of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz)

  const masters = new Map<string, ICAL.Event[]>()
  const overrides: ICAL.Event[] = []
  for (const c of root.getAllSubcomponents('vevent')) {
    const e = new ICAL.Event(c)
    if (!e.startDate) continue
    if (e.isRecurrenceException()) overrides.push(e)
    else masters.set(e.uid, [...(masters.get(e.uid) ?? []), e])
  }

  const events: ParsedEvent[] = []
  const horizon = addDays(Date.now(), 730)
  for (const o of overrides) {
    const master = masters.get(o.uid)?.[0]
    if (master?.isRecurring()) master.relateException(o)
    else events.push(convert(o, `${o.uid}:${o.recurrenceId}`))
  }
  for (const [uid, group] of masters) {
    for (const e of group) {
      if (!e.isRecurring()) {
        // Some exporters reuse one UID for unrelated events; the start time tells them apart.
        events.push(convert(e, group.length > 1 ? `${uid}:${e.startDate}` : uid))
        continue
      }
      const it = e.iterator()
      for (let n = 0, next = it.next(); next && n < MAX_OCCURRENCES; n++, next = it.next()) {
        if (next.toJSDate().getTime() > horizon) break
        const o = e.getOccurrenceDetails(next)
        events.push(convert(o.item, `${uid}:${o.recurrenceId}`, o.startDate, o.endDate))
      }
    }
  }
  const name = root.getFirstPropertyValue('x-wr-calname')
  const sisu = /\bSISU\b/.test(String(root.getFirstPropertyValue('prodid')))
  return { name: name ? String(name) : sisu ? 'Lectures' : '', events: sisu ? tidySisu(events) : events }
}

function convert(e: ICAL.Event, key: string, from = e.startDate, to = e.endDate): ParsedEvent {
  const allDay = from.isDate
  const start = from.toJSDate().getTime()
  const end = to ? to.toJSDate().getTime() : start
  const categories = e.component
    .getAllProperties('categories')
    .flatMap(p => p.getValues())
    .join(', ')
  return {
    key,
    title: (e.summary ?? '').trim() || 'Untitled',
    start,
    end: allDay ? addDays(startOfDay(start), Math.max(1, daysBetween(start, end))) : Math.max(start, end),
    allDay,
    location: (e.location ?? '').trim(),
    description: (e.description ?? '').trim(),
    categories,
    cancelled: String(e.component.getFirstPropertyValue('status') ?? '').toUpperCase() === 'CANCELLED',
  }
}

const DEADLINE = /\b(deadline|dl|is due|due date|closes|palautus|määräaika|sulkeutuu)\b/i

const EXAM = /(tentti|välikoe|\bexam)/i

export const guessKind = (e: ParsedEvent): Kind =>
  EXAM.test(e.title) ? 'exam' : DEADLINE.test(e.title) || (!e.allDay && e.end === e.start) ? 'deadline' : e.allDay ? 'event' : 'class'

/* ---------- courses ---------- */

// CS-A1110, MS-A0111, LC-1114, 37E00100
const CODE = /(?<![\w-])(?:[A-ZÄÖ]{2,5}-[A-Z]{0,2}\d{3,5}|\d{2}[A-Z]\d{5})(?![\w])/

export interface FoundCourse {
  code: string
  name: string
  count: number
}

/** Course codes in the calendar that no existing course covers yet. */
export function findCourses(events: ParsedEvent[], courses: Course[]): FoundCourse[] {
  const found = new Map<string, FoundCourse>()
  for (const e of events) {
    if (matchCourse(e, courses)) continue
    const source = [e.title, e.categories].find(s => CODE.test(s))
    const code = source?.match(CODE)?.[0]
    if (!source || !code) continue
    const f = found.get(code) ?? { code, name: guessName(source, code), count: 0 }
    f.count++
    found.set(code, f)
  }
  return [...found.values()].sort((a, b) => b.count - a.count)
}

/** "CS-A1110 - Programming 1, Lecture" -> "Programming 1" */
function guessName(source: string, code: string) {
  const [before, after] = source.split(code, 2).map(s => s.replace(/^[\s\-–:|,(/]+|[\s\-–:|,(/]+$/g, ''))
  return (after || before).split(/\s[-–|]\s|[,(/]/)[0].trim() || code
}

/* ---------- merging into what is already stored ---------- */

export interface ImportPlan {
  calendar: Calendar
  upserts: CalEvent[]
  /** Gone from the calendar and nothing written about them. */
  removed: string[]
  added: number
  updated: number
}

const slot = (e: { title: string; start: number }) => `${e.start}|${e.title}`

export function planImport(
  parsed: ParsedCalendar,
  state: { events: CalEvent[]; calendars: Calendar[]; courses: Course[]; hasNote: (eventId: string) => boolean },
  target?: Calendar,
): ImportPlan {
  const imported = state.events.filter(e => e.calendarId)
  const byId = new Map(imported.map(e => [e.id, e]))
  const bySlot = new Map(imported.map(e => [slot(e), e]))

  // Same title and time is the same event, whatever its ID: Sisu numbers the lectures of
  // a series, so IDs may shift when one is dropped. IDs then find the ones that moved.
  const claimed = new Set<string>()
  const claim = (e?: CalEvent) => {
    if (!e || claimed.has(e.id)) return undefined
    claimed.add(e.id)
    return e
  }
  const matched = parsed.events.map(e => claim(bySlot.get(slot(e))))
  parsed.events.forEach((e, i) => (matched[i] ??= claim(byId.get(`ics:${e.key}`))))
  const newId = (e: ParsedEvent) => (byId.has(`ics:${e.key}`) ? `ics:${e.key}@${e.start}` : `ics:${e.key}`)

  // Something that shares events with an imported calendar is a newer version of it.
  const known = target ?? state.calendars.find(c => c.id === matched.find(Boolean)?.calendarId)
  const calendar: Calendar = {
    ...known,
    id: known?.id ?? crypto.randomUUID(),
    name: known?.name ?? (parsed.name || 'Calendar'),
    importedAt: Date.now(),
    updatedAt: 0,
  }

  // A new lecture of a series that was hidden as a whole stays hidden too.
  const hiddenTitles = new Set(imported.filter(e => e.hidden).map(e => e.title))
  for (const e of imported) if (!e.hidden) hiddenTitles.delete(e.title)

  let added = 0
  let updated = 0
  const upserts: CalEvent[] = []
  const kept = new Set<string>()
  parsed.events.forEach((p, i) => {
    const { key: _, ...e } = p
    const old = matched[i]
    if (old && old.calendarId !== calendar.id) return // already here through another calendar
    const next: CalEvent = {
      ...e,
      id: old?.id ?? newId(p),
      calendarId: calendar.id,
      kind: old?.kind ?? guessKind(p),
      courseId: old?.pinned ? old.courseId : matchCourse(e, state.courses),
      pinned: old?.pinned,
      done: old?.done,
      hue: old?.hue,
      remind: old?.remind,
      hidden: old ? old.hidden : hiddenTitles.has(p.title) || undefined,
      updatedAt: 0,
    }
    if (kept.has(next.id)) return
    kept.add(next.id)
    if (!old) added++
    else if (same(old, next)) return
    else updated++
    upserts.push(next)
  })

  // Exports often start from today, so older events missing from the file are not deletions.
  const from = Math.min(...parsed.events.map(e => e.start))
  const gone = imported.filter(e => e.calendarId === calendar.id && !kept.has(e.id) && e.start >= from)
  const removed = gone.filter(e => !state.hasNote(e.id)).map(e => e.id)
  const orphans = gone.filter(e => state.hasNote(e.id) && !e.cancelled)
  upserts.push(...orphans.map(e => ({ ...e, cancelled: true })))

  return { calendar, upserts, removed, added, updated: updated + orphans.length }
}

const COMPARED = [
  'title', 'start', 'end', 'allDay', 'location', 'description', 'categories', 'cancelled', 'courseId', 'calendarId',
] as const
const same = (a: CalEvent, b: CalEvent) => COMPARED.every(k => (a[k] || null) === (b[k] || null))
