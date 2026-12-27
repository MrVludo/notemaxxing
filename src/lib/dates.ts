export const MIN = 60_000
export const HOUR = 60 * MIN

export const startOfDay = (t: number | Date) => new Date(t).setHours(0, 0, 0, 0)

/** Calendar-day arithmetic, safe across daylight saving changes. */
export function addDays(t: number, n: number) {
  const d = new Date(t)
  return d.setDate(d.getDate() + n)
}

/**
 * Midnight here of the date whose midnight was `t` in the time zone where it was written down.
 * Midnights of one date lie from 13 hours before the one in UTC (New Zealand) to 10 hours after it (Hawaii).
 */
export function midnightHere(t: number) {
  if (startOfDay(t) === t) return t
  const d = new Date(t + 13 * HOUR)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime()
}

export const startOfWeek = (t: number) => addDays(startOfDay(t), -((new Date(t).getDay() + 6) % 7))

export function startOfMonth(t: number) {
  const d = new Date(startOfDay(t))
  return d.setDate(1)
}

export function addMonths(t: number, n: number) {
  const d = new Date(startOfMonth(t))
  return d.setMonth(d.getMonth() + n)
}

export const daysBetween = (a: number, b: number) => Math.round((startOfDay(b) - startOfDay(a)) / (24 * HOUR))

/** Wall-clock minutes since midnight. */
export const minutesOf = (t: number) => {
  const d = new Date(t)
  return d.getHours() * 60 + d.getMinutes()
}

export const atMinutes = (day: number, minutes: number) => new Date(day).setHours(0, minutes, 0, 0)

export function isoWeek(t: number) {
  const thursday = addDays(startOfWeek(t), 3)
  const jan1 = new Date(new Date(thursday).getFullYear(), 0, 1).getTime()
  return Math.floor(daysBetween(jan1, thursday) / 7) + 1
}

const format = (o: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-GB', o)
  return (t: number) => f.format(t)
}
export const fmtTime = format({ hour: '2-digit', minute: '2-digit' })
export const fmtWeekday = format({ weekday: 'short' })
export const fmtDay = format({ weekday: 'short', day: 'numeric', month: 'short' })
export const fmtDate = format({ day: 'numeric', month: 'short', year: 'numeric' })
export const fmtMonth = format({ month: 'long', year: 'numeric' })
export const fmtMonthShort = format({ month: 'short', year: 'numeric' })

export function fmtRelativeDay(t: number) {
  const n = daysBetween(Date.now(), t)
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : fmtDay(t)
}

/** The same inside a sentence: "today", but "Fri 8 Jan". */
export const inText = (day: string) => (/^(Today|Tomorrow|Yesterday)/.test(day) ? day[0].toLowerCase() + day.slice(1) : day)

export function fmtWhen(e: { start: number; end: number; allDay: boolean }) {
  const day = fmtRelativeDay(e.start)
  if (e.allDay) {
    const last = addDays(e.end, -1)
    return last > e.start ? `${day} – ${fmtDay(last)}` : day
  }
  return e.end > e.start ? `${day}, ${fmtTime(e.start)}–${fmtTime(e.end)}` : `${day}, ${fmtTime(e.start)}`
}

// Values for <input type="date"> and <input type="time">
const pad = (n: number) => String(n).padStart(2, '0')
export const toDateInput = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export const fromInputs = (date: string, time = '00:00') => new Date(`${date}T${time}`).getTime()
