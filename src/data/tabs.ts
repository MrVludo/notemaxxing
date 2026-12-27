import { fmtDay } from '../lib/dates'
import { navigate, onVisit, returnTo, segments } from '../lib/router'
import { createValue } from '../lib/value'
import { eventColor, noteColor, noteTitle, sessionTitle, shortTitle } from './actions'
import { get } from './store'
import type { Color } from './types'

/*
 * Notes and lectures that are open, like tabs in a browser. A tab is only an address:
 * just the visible one is on the page, so any number of them costs nothing.
 */

const load = <T>(store: Storage, key: string, empty: T): T => {
  try {
    return JSON.parse(store.getItem(key)!) ?? empty
  } catch {
    return empty
  }
}

export const tabs = createValue<string[]>(load(localStorage, 'tabs', []))
/** Where the back arrow leads: from a note to a calendar or a course, from a course to the page it was opened on. */
const places = load(sessionStorage, 'places', { note: '/', course: '/courses' })

function save(next: string[]) {
  localStorage.setItem('tabs', JSON.stringify(next))
  tabs.set(next)
}

const isTab = (path: string) => /^\/(note|event)\/./.test(path)

function visit(to: string, from?: string, sameTab?: boolean) {
  if (to === '/settings') return // a step aside: the arrows lead to where one was before
  if (!isTab(to)) {
    places.note = to
    if (!to.startsWith('/course/')) places.course = to
    sessionStorage.setItem('places', JSON.stringify(places))
  } else if (!tabs.get().includes(to)) {
    save(sameTab ? tabs.get().map(t => (t === from ? to : t)) : [...tabs.get(), to])
  }
}
visit(location.pathname)
onVisit(visit)

export interface TabInfo {
  path: string
  label: string
  /** Full name, for the tooltip. */
  title: string
  color?: Color
}

/** Undefined if what the tab shows has been deleted. */
function describe(path: string): TabInfo | undefined {
  const [kind, id] = segments(path)
  if (kind === 'note') {
    const note = get('notes', id)
    return note && { path, label: noteTitle(note), title: noteTitle(note), color: noteColor(note) }
  }
  const e = get('events', id)
  if (!e) return undefined
  const course = get('courses', e.courseId)
  // Lectures of a course share a title, so the date goes first.
  const label = course ? `${fmtDay(e.start)}, ${sessionTitle(e, course)}` : e.title
  return { path, label, title: `${shortTitle(e, course)}, ${fmtDay(e.start)}`, color: eventColor(e) }
}

export const openTabs = (paths: string[]) => paths.map(describe).filter(t => t !== undefined)

export function closeTab(path: string) {
  const open = openTabs(tabs.get()).map(t => t.path)
  const at = open.indexOf(path)
  const next = open.filter(t => t !== path)
  save(next)
  if (path !== location.pathname) return
  // The neighbour takes its place, like in a browser.
  navigate(next[Math.min(at, next.length - 1)] ?? places.note, { replace: true })
}

export function closeOthers(path: string) {
  save([path])
  if (location.pathname !== path && isTab(location.pathname)) navigate(path)
}

export function moveTab(path: string, before: string) {
  const list = tabs.get()
  const to = list.indexOf(before)
  if (path === before || to < 0) return
  const rest = list.filter(t => t !== path)
  save([...rest.slice(0, to), path, ...rest.slice(to)])
}

export function backTarget(from: 'note' | 'course') {
  const [kind, id] = segments(places[from])
  const course = kind === 'course' ? get('courses', id) : undefined
  if (course) return { to: places[from], label: course.name }
  return kind === 'courses' ? { to: '/courses', label: 'Courses' } : { to: '/', label: 'Calendar' }
}
export const goBack = (from: 'note' | 'course') => returnTo(backTarget(from).to)
