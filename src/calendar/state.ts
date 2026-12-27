import { addDays, addMonths, daysBetween, startOfDay, startOfMonth, startOfWeek } from '../lib/dates'
import { createValue } from '../lib/value'

export type View = 'day' | '3days' | 'week' | 'month'
export const VIEWS: { id: View; label: string; key: string }[] = [
  { id: 'day', label: 'Day', key: 'd' },
  { id: '3days', label: '3 days', key: '3' },
  { id: 'week', label: 'Week', key: 'w' },
  { id: 'month', label: 'Month', key: 'm' },
]
export const COLUMNS = { day: 1, '3days': 3, week: 7, month: 7 }

interface Place {
  view: View
  /** A day on the screen. */
  anchor: number
  /** Its column, once a week has been moved off its Monday. */
  col?: number
}

const saved = localStorage.getItem('view') as View | null
const fallback: View = matchMedia('(max-width: 720px)').matches ? '3days' : 'week'

/** Lives outside the component, so coming back to the calendar lands on the same place. */
export const calendar = createValue<Place & { back?: Place }>({
  view: VIEWS.some(v => v.id === saved) ? saved! : fallback,
  anchor: startOfDay(Date.now()),
})
export const scroll = { top: null as number | null, hour: Number(localStorage.getItem('hour')) || 52 }

/** Zooming only touches the element, so nothing is rendered again. Close up, half hours get a line too. */
export function showHour(el: HTMLElement, hour: number) {
  scroll.hour = hour
  el.style.setProperty('--hour', `${hour}px`)
  el.toggleAttribute('data-halves', hour >= 60)
}

export function setView(view: View, anchor = calendar.get().anchor) {
  localStorage.setItem('view', view)
  calendar.set({ view, anchor })
}

/** A look at one day, with a way back. It does not become the usual view. */
export function openDay(day: number) {
  const { view, anchor, col } = calendar.get()
  calendar.set({ view: 'day', anchor: day, back: { view, anchor, col } })
}

export function leaveDay() {
  const { back } = calendar.get()
  if (back) calendar.set(back)
}

/** First day on the screen. A week starts on Monday until it is moved; of three days, the anchor is the middle one. */
export function pageStart({ view, anchor, col }: Place) {
  if (view === 'month') return startOfMonth(anchor)
  if (view === 'week' && col === undefined) return startOfWeek(anchor)
  return addDays(startOfDay(anchor), view === 'week' ? -col! : view === '3days' ? -1 : 0)
}

/** Moves on by days, so a week can start on any of them. A month turns as a whole. */
export function slide(n: number) {
  const c = calendar.get()
  if (c.view === 'month') return calendar.set({ ...c, anchor: addMonths(c.anchor, n) })
  const col = c.view === 'week' ? daysBetween(pageStart(c), c.anchor) : undefined
  calendar.set({ ...c, anchor: addDays(c.anchor, n), col })
}

/** One page on (1) or back (-1). A moved week goes to the nearest Monday in that direction. */
export function turn(dir: number) {
  const c = calendar.get()
  if (c.view !== 'week') return slide(dir)
  const start = pageStart(c)
  const monday = startOfWeek(start)
  const to = addDays(monday, dir > 0 || start === monday ? 7 * dir : 0)
  calendar.set({ ...c, anchor: addDays(to, daysBetween(startOfWeek(c.anchor), c.anchor)), col: undefined })
}

export const goToday = () => calendar.set({ ...calendar.get(), anchor: startOfDay(Date.now()), col: undefined })

/** The app may stay open overnight: a calendar left on today moves on to the new day. */
let lastToday = calendar.get().anchor
export function followToday(today: number) {
  if (today !== lastToday && calendar.get().anchor === lastToday) goToday()
  lastToday = today
}
