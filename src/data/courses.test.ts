import { expect, test } from 'vitest'
import { endedCourses } from './courses'
import type { CalEvent } from './types'

const at = (month: number, day: number) => new Date(2026, month - 1, day, 12).getTime()
const event = (courseId: string | null, end: number, more = {}) => ({ courseId, end, ...more }) as CalEvent

test('a course is over two weeks after its last event', () => {
  const events = [
    event('autumn', at(12, 1)), event('autumn', at(10, 1)),
    event('exam last week', at(9, 1)), event('exam last week', at(12, 18)),
    event('spring', at(9, 1)), event('spring', at(12, 28) + 3e9),
    event(null, at(1, 1)),
  ]
  expect([...endedCourses(events, at(12, 27))]).toEqual([['autumn', at(12, 1)]])
  expect([...endedCourses(events, at(12, 15)).keys()]).toEqual([]) // the 14th day still counts
})

test('hidden and cancelled events do not keep a course going', () => {
  const events = [event('dropped', at(12, 1)), event('dropped', at(12, 30), { cancelled: true }), event('hidden', at(12, 30), { hidden: true })]
  expect([...endedCourses(events, at(12, 27))]).toEqual([['dropped', at(12, 1)], ['hidden', 0]])
})
