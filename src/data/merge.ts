import type { Body } from './store'
import type { CalEvent, Course, Calendar, Note, Row } from './types'

/*
 * What happens when two devices changed the same thing without knowing of each other.
 */

/** Rows: the later edit wins, but an edit always beats a deletion. */
export function keepLocal(local: Row | undefined, remote: Row) {
  if (!local?.dirty) return false
  if (!local.deleted !== !remote.deleted) return !local.deleted
  return local.updatedAt > remote.updatedAt
}

/** Bodies: the later edit wins, and the other version is returned to be kept as a separate note. */
export function mergeBody(local: Body | undefined, remote: Body): { keep?: Body; spare?: Body } {
  if (!local?.dirty || JSON.stringify(local.doc) === JSON.stringify(remote.doc)) return { keep: remote }
  return local.updatedAt > remote.updatedAt ? { spare: remote } : { keep: remote, spare: local }
}

/**
 * Before the first sync the same timetable may have been added on both devices, which gives
 * every course and calendar twice. Every device picks the same one to keep.
 */
export function findDuplicates(courses: Course[], calendars: Calendar[]) {
  const into = new Map<string, string>()
  const seen = new Map<string, string>()
  const check = (id: string, key: string | undefined) => {
    if (!key) return
    if (seen.has(key)) into.set(id, seen.get(key)!)
    else seen.set(key, id)
  }
  const byId = (a: Row, b: Row) => (a.id < b.id ? -1 : 1)
  for (const c of [...courses].sort(byId)) check(c.id, c.code && `course ${c.code.toLowerCase()}`)
  for (const c of [...calendars].sort(byId)) check(c.id, c.url && `calendar ${c.url}`)
  return into
}

/** Points rows at the course or calendar that stays; returns only the changed ones. */
export function relink<T extends CalEvent | Note>(rows: T[], into: Map<string, string>): T[] {
  const swap = (id: string | null) => (id && into.get(id)) || id
  return rows
    .filter(r => (r.courseId && into.has(r.courseId)) || ('calendarId' in r && r.calendarId && into.has(r.calendarId)))
    .map(r => ({ ...r, courseId: swap(r.courseId), ...('calendarId' in r && { calendarId: swap(r.calendarId) }) }))
}

/** These make sense only together. */
const TIME = ['start', 'end', 'allDay']

/**
 * Undoing a change of a row: only the fields that were changed go back, and only those nobody
 * has changed since. What was added is deleted. Nothing is returned if nothing goes back.
 */
export function takeBack<T extends Row>(before: T | undefined, after: T, now: T): T | undefined {
  if (!before) return now.deleted ? undefined : { ...now, deleted: true }
  const field = (r: T, k: string) => JSON.stringify(r[k as keyof T])
  const touched = Object.keys({ ...before, ...after }).filter(k => k !== 'updatedAt' && k !== 'dirty' && field(before, k) !== field(after, k))
  const mine = (k: string) => field(now, k) === field(after, k)
  const back = touched.filter(k => (TIME.includes(k) ? TIME.every(mine) : mine(k)))
  return back.length ? { ...now, ...Object.fromEntries(back.map(k => [k, before[k as keyof T]])) } : undefined
}

/** Plain text of a stored document, one line per block. */
export function docText(doc: object): string {
  const node = doc as { type?: string; text?: string; attrs?: { latex?: string }; content?: object[] }
  if (node.text) return node.text
  if (node.type === 'hardBreak') return '\n'
  const parts = (node.content ?? []).map(docText)
  const inline = node.content?.some(c => ['text', 'inlineMath'].includes((c as { type: string }).type))
  return node.attrs?.latex ?? parts.filter(p => inline || p).join(inline ? '' : '\n')
}
