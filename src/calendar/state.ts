import { addDays, addMonths, startOfDay, startOfMonth, startOfWeek } from '../lib/dates'
import { createValue } from '../lib/value'

export type View = 'day' | '3days' | 'week' | 'month'
export const VIEWS: { id: View; label: string; key: string }[] = [
  { id: 'day', label: 'Day', key: 'd' },
  { id: '3days', label: '3 days', key: '3' },
  { id: 'week', label: 'Week', key: 'w' },
  { id: 'month', label: 'Month', key: 'm' },
]
export const COLUMNS = { day: 1, '3days': 3, week: 7, month: 7 }
/** How many days one swipe turns. Three days move one at a time, a week as a whole. */
export const STEP = { day: 1, '3days': 1, week: 7 }

const saved = localStorage.getItem('view') as View | null
const fallback: View = matchMedia('(max-width: 720px)').matches ? '3days' : 'week'

/** Lives outside the component, so coming back to the calendar lands on the same place. */
export const calendar = createValue<{ view: View; anchor: number; back?: { view: View; anchor: number } }>({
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
  const { view, anchor } = calendar.get()
  calendar.set({ view: 'day', anchor: day, back: { view, anchor } })
}

export function leaveDay() {
  const { back } = calendar.get()
  if (back) calendar.set(back)
}

/** First day on the screen. Of three days, the anchor is the middle one. */
export const pageStart = (view: View, anchor: number) =>
  view === 'month' ? startOfMonth(anchor) : view === 'week' ? startOfWeek(anchor) : view === '3days' ? addDays(startOfDay(anchor), -1) : startOfDay(anchor)

export const shiftPage = (view: View, start: number, n: number) =>
  view === 'month' ? addMonths(start, n) : addDays(start, n * STEP[view])

export function flip(n: number) {
  const { view, anchor } = calendar.get()
  calendar.set({ ...calendar.get(), anchor: shiftPage(view, view === 'month' ? pageStart(view, anchor) : anchor, n) })
}

export const goToday = () => calendar.set({ ...calendar.get(), anchor: startOfDay(Date.now()) })

/** The app may stay open overnight: a calendar left on today moves on to the new day. */
let lastToday = calendar.get().anchor
export function followToday(today: number) {
  if (today !== lastToday && calendar.get().anchor === lastToday) goToday()
  lastToday = today
}
