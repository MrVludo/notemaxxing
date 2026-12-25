import { addDays, daysBetween } from './dates'

export type Repeat = 'day' | 'workday' | 'week' | '2weeks' | 'month' | 'year'

export const REPEATS: { id: Repeat; label: string }[] = [
  { id: 'day', label: 'Every day' },
  { id: 'workday', label: 'Monday to Friday' },
  { id: 'week', label: 'Every week' },
  { id: '2weeks', label: 'Every two weeks' },
  { id: 'month', label: 'Every month' },
  { id: 'year', label: 'Every year' },
]

export const MAX_REPEATS = 400

/** Start times from the first one to the last day (inclusive), at the same time of day all year round. */
export function occurrences(start: number, repeat: Repeat, lastDay: number): number[] {
  const out = [start]
  const end = addDays(lastDay, 1)
  for (let n = 1; out.length < MAX_REPEATS; n++) {
    const t = nth(start, repeat, n)
    if (t >= end) break
    const weekday = new Date(t).getDay()
    if (repeat === 'workday' && (weekday === 0 || weekday === 6)) continue
    // The 31st is skipped in shorter months.
    if ((repeat === 'month' || repeat === 'year') && new Date(t).getDate() !== new Date(start).getDate()) continue
    out.push(t)
  }
  return out
}

function nth(start: number, repeat: Repeat, n: number) {
  if (repeat === 'week') return addDays(start, 7 * n)
  if (repeat === '2weeks') return addDays(start, 14 * n)
  if (repeat === 'day' || repeat === 'workday') return addDays(start, n)
  const d = new Date(start)
  return repeat === 'month' ? d.setMonth(d.getMonth() + n) : d.setFullYear(d.getFullYear() + n)
}

/** The same span on another day. */
export const spanAt = (e: { start: number; end: number }, start: number) => ({ start, end: addDays(e.end, daysBetween(e.start, start)) })
