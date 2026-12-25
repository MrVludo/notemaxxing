import { toast } from '../ui/overlay'
import { applyRules, hasNote, nextHue } from './actions'
import type { FoundCourse, ParsedCalendar } from './ics'
import { list, put, remove } from './store'
import type { Calendar } from './types'

const REFRESH_AFTER = 60 * 60_000

/** Loads the calendar behind a link. Throws an error whose message can be shown. */
export async function fetchCalendar(url: string): Promise<ParsedCalendar> {
  let res: Response
  try {
    // In the body, not the address: whoever has the link can read the calendar.
    res = await fetch('/api/ics', { method: 'POST', body: url })
  } catch {
    throw new Error('No connection. The calendar can be updated when you are online.')
  }
  const text = await res.text()
  if (res.status === 422 || res.status === 401) throw new Error(text)
  if (!res.ok || !/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text)) throw new Error('Links don’t work here yet. Add the calendar as a file instead.')
  return (await import('./ics')).parseIcs(text)
}

interface Options {
  name: string
  url?: string
  /** Set when updating a calendar that is already here. */
  calendar?: Calendar
  newCourses?: FoundCourse[]
}

export async function applyImport(parsed: ParsedCalendar, { name, url, calendar, newCourses = [] }: Options) {
  const { planImport } = await import('./ics')
  for (const { code, name } of newCourses) put('courses', [{ id: crypto.randomUUID(), code, name, hue: nextHue(), rules: [code] }])
  const plan = planImport(parsed, { events: list('events'), calendars: list('calendars'), courses: list('courses'), hasNote }, calendar)
  put('calendars', [{ ...plan.calendar, name: name.trim() || plan.calendar.name, url: url ?? plan.calendar.url }])
  put('events', plan.upserts)
  remove('events', plan.removed)
  applyRules()
  return plan
}

/** Quietly bring linked calendars up to date. A failure keeps what is already here. */
async function refresh() {
  if (!navigator.onLine) return
  for (const c of list('calendars')) {
    if (!c.url || Date.now() - c.importedAt < REFRESH_AFTER) continue
    try {
      const { added, updated, removed } = await applyImport(await fetchCalendar(c.url), { name: c.name, calendar: c })
      if (added + updated + removed.length) toast(`${c.name} updated: ${added + updated + removed.length} changes`)
    } catch (e) {
      console.warn(`${c.name} was not updated`, e)
    }
  }
}

export function keepFresh() {
  void refresh()
  setInterval(refresh, REFRESH_AFTER)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refresh())
}
