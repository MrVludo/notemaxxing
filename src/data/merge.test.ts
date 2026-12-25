import { expect, test } from 'vitest'
import { docText, findDuplicates, keepLocal, mergeBody, relink } from './merge'
import type { CalEvent, Calendar, Course } from './types'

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

test('text of a stored note', () => {
  const p = (...content: object[]) => ({ type: 'paragraph', content })
  expect(docText({ type: 'doc', content: [p({ type: 'text', text: 'Let ' }, { type: 'inlineMath', attrs: { latex: 'x^2' } }), p(), p({ type: 'text', text: 'b' })] })).toBe('Let x^2\nb')
})
