import type { CalEvent, Kind } from '../data/types'
import { addDays, atMinutes, daysBetween, HOUR, MIN } from './dates'

/*
 * When to remind of what. A reminder is a number of minutes before the start of an event.
 * For all-day events the start is midnight: 240 is 20:00 on the evening before, -540 is 9:00 on the day.
 */

const DAY = 1440

export type Group = Kind | 'allDay'
export type Defaults = Record<Group, number[]>

export const DEFAULTS: Defaults = {
  class: [15],
  exam: [DAY, 60],
  deadline: [DAY, 180],
  event: [15],
  allDay: [240],
}

const TIMED = new Map([
  [0, 'At the start'], [5, '5 min before'], [10, '10 min before'], [15, '15 min before'], [30, '30 min before'],
  [60, '1 hour before'], [120, '2 hours before'], [180, '3 hours before'], [DAY, '1 day before'], [2 * DAY, '2 days before'], [7 * DAY, '1 week before'],
])
const ALL_DAY = new Map([
  [-540, 'Same day, 9:00'], [240, 'Day before, 20:00'], [900, 'Day before, 9:00'], [DAY + 900, '2 days before, 9:00'], [6 * DAY + 900, 'Week before, 9:00'],
])
export const choices = (allDay: boolean) => (allDay ? ALL_DAY : TIMED)

export const groupOf = (e: Pick<CalEvent, 'allDay' | 'kind'>): Group => (e.allDay ? 'allDay' : e.kind)

export function describe(minutes: number[], allDay: boolean) {
  if (!minutes.length) return 'None'
  return minutes.map((m, i) => {
    const text = choices(allDay).get(m) ?? `${m} min before`
    return i ? text[0].toLowerCase() + text.slice(1) : text
  }).join(' and ')
}

/** Whole days are counted on the calendar, so the clock time survives daylight saving changes. */
export function remindAt(e: Pick<CalEvent, 'start' | 'allDay'>, minutes: number) {
  if (e.allDay) {
    const days = Math.ceil(minutes / DAY)
    return atMinutes(addDays(e.start, -days), days * DAY - minutes)
  }
  return addDays(e.start, -Math.floor(minutes / DAY)) - (minutes % DAY) * MIN
}

export interface Reminder {
  /** Event to open when it is pressed. */
  id: string
  at: number
  title: string
  start: number
  /** Pointless after this. */
  until: number
  place: string
  allDay?: true
  due?: true
}

const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const date = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

/** When it is, seen from the moment of the reminder. The service worker has its own copy in public/push.js. */
export function reminderText({ start, allDay, due }: Pick<Reminder, 'start' | 'allDay' | 'due'>, now: number) {
  const days = daysBetween(now, start)
  const name = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : date.format(start)
  const day = due && (days === 0 || days === 1) ? name.toLowerCase() : name
  if (allDay) return due ? `Due ${day}` : day
  const minutes = Math.round((start - now) / MIN)
  const time = days === 0 ? clock.format(start) : `${day}, ${clock.format(start)}`
  return `${due ? 'Due ' : ''}${time}${minutes > 0 && minutes <= 90 ? ` (in ${minutes} min)` : ''}`
}

/** Everything to be sent between two moments, in order. */
export function planReminders(events: CalEvent[], hiddenCalendars: Set<string>, defaults: Defaults, from: number, to: number): Reminder[] {
  // Clocks may change on the way, by an hour. Most events are far away, and this is cheaper than the exact moment.
  const near = (t: number) => t >= from - 2 * HOUR && t < to + 2 * HOUR
  return events
    .filter(e => !e.hidden && !e.cancelled && !e.done && !(e.calendarId && hiddenCalendars.has(e.calendarId)))
    .flatMap(e => [...new Set(e.remind ?? defaults[groupOf(e)])].filter(m => near(e.start - m * MIN)).map((m): Reminder => {
      const at = remindAt(e, m)
      return {
        id: e.id, at, title: e.title, start: e.start, place: e.location,
        until: Math.max(e.allDay ? addDays(e.start, 1) : e.start, at + 10 * MIN),
        ...(e.allDay && { allDay: true }),
        ...(e.kind === 'deadline' && { due: true }),
      }
    }))
    .filter(r => r.at >= from && r.at < to)
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1))
}
