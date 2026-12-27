import { expect, test } from 'vitest'
import { docText, findDuplicates, keepLocal, mergeBody, relink, takeBack } from './merge'
import type { CalEvent, Calendar, Course, Row } from './types'

const row = (updatedAt: number, more = {}) => ({ id: 'x', updatedAt, ...more })

test('rows: the later edit wins, an edit beats a deletion', () => {
  expect(keepLocal(undefined, row(1))).toBe(false)
  expect(keepLocal(row(9), row(1))).toBe(false) // not edited here: the server is right
  expect(keepLocal(row(9, { dirty: 1 }), row(1))).toBe(true)
  expect(keepLocal(row(1, { dirty: 1 }), row(9))).toBe(false)
  expect(keepLocal(row(1, { dirty: 1 }), row(9, { deleted: true }))).toBe(true)
  expect(keepLocal(row(9, { dirty: 1, deleted: true }), row(1))).toBe(false)
})

test('bodies: neither version is ever lost', () => {
  const body = (text: string, updatedAt: number, dirty?: 1) => ({ id: 'n', doc: { text }, updatedAt, dirty })
  const remote = body('phone', 5)
  expect(mergeBody(body('old', 9), remote)).toEqual({ keep: remote })
  expect(mergeBody(body('phone', 9, 1), remote)).toEqual({ keep: remote })
  const newer = body('laptop', 9, 1)
  expect(mergeBody(newer, remote)).toEqual({ spare: remote })
  const older = body('laptop', 1, 1)
  expect(mergeBody(older, remote)).toEqual({ keep: remote, spare: older })
})

test('the same timetable added on two devices becomes one', () => {
  const courses = [{ id: 'b', code: 'CS-1' }, { id: 'a', code: 'cs-1' }, { id: 'c', code: '' }, { id: 'd', code: '' }] as Course[]
  const calendars = [{ id: 'k2', url: 'u' }, { id: 'k1', url: 'u' }, { id: 'k3' }, { id: 'k4' }] as Calendar[]
  const into = findDuplicates(courses, calendars)
  expect([...into]).toEqual([['b', 'a'], ['k2', 'k1']])
  const events = [{ id: '1', courseId: 'b', calendarId: 'k1' }, { id: '2', courseId: null, calendarId: 'k2' }, { id: '3', courseId: 'a', calendarId: 'k1' }] as CalEvent[]
  expect(relink(events, into)).toEqual([{ id: '1', courseId: 'a', calendarId: 'k1' }, { id: '2', courseId: null, calendarId: 'k1' }])
})

test('undo puts back only what was changed and has not been changed since', () => {
  const old: Partial<CalEvent> & Row = { ...row(1), title: 'Lab', start: 10, end: 12, allDay: false, remind: [15] }
  const moved = { ...old, updatedAt: 2, start: 20, end: 22 }
  expect(takeBack(old, moved, moved)).toMatchObject({ start: 10, end: 12, title: 'Lab' })
  // Renamed meanwhile: the new name stays. Made longer meanwhile: the time stays as a whole.
  expect(takeBack(old, moved, { ...moved, title: 'Physics lab' })).toMatchObject({ start: 10, end: 12, title: 'Physics lab' })
  expect(takeBack(old, moved, { ...moved, end: 30 })).toBeUndefined()
  // A field that was not there before goes away again; lists are compared by what is in them.
  expect(takeBack(old, { ...old, hidden: true }, { ...old, hidden: true })).toHaveProperty('hidden', undefined)
  expect(takeBack(old, { ...old, remind: [60] }, { ...old, remind: [60] })).toHaveProperty('remind', [15])
  // Added, then deleted elsewhere: there is nothing left to take back.
  expect(takeBack(undefined, old, old)).toHaveProperty('deleted', true)
  expect(takeBack(undefined, old, { ...old, deleted: true })).toBeUndefined()
})

test('undoing a deletion keeps what was written in the note since', () => {
  const note = { ...row(1), eventId: 'e' as string | null, title: '', text: 'Let x' }
  const loose = { ...note, eventId: null, title: 'Lecture' }
  expect(takeBack(note, loose, { ...loose, text: 'Let x be real' })).toMatchObject({ eventId: 'e', title: '', text: 'Let x be real' })
})

test('text of a stored note', () => {
  const p = (...content: object[]) => ({ type: 'paragraph', content })
  expect(docText({ type: 'doc', content: [p({ type: 'text', text: 'Let ' }, { type: 'inlineMath', attrs: { latex: 'x^2' } }), p(), p({ type: 'text', text: 'b' })] })).toBe('Let x^2\nb')
})
