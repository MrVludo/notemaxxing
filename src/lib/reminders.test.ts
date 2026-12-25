import { expect, test } from 'vitest'
import type { CalEvent } from '../data/types'
import { DEFAULTS, describe as words, planReminders, remindAt } from './reminders'

const at = (text: string) => new Date(text).getTime()
const event = (id: string, start: string, more: Partial<CalEvent> = {}): CalEvent => ({
  id, title: id, start: at(start), end: at(start), allDay: false, kind: 'class', courseId: null,
  location: '', description: '', categories: '', calendarId: null, updatedAt: 0, ...more,
})
const plan = (...events: CalEvent[]) => planReminders(events, new Set(['off']), DEFAULTS, at('2027-01-01T00:00'), at('2027-12-01T00:00')).map(r => [r.id, r.at])

test('every kind of event has its usual times', () => {
  expect(plan(
    event('lecture', '2027-01-19T10:15'),
    event('exam', '2027-02-10T09:00', { kind: 'exam' }),
    event('trip', '2027-03-05T00:00', { kind: 'event', allDay: true }),
  )).toEqual([
    ['lecture', at('2027-01-19T10:00')],
    ['exam', at('2027-02-09T09:00')],
    ['exam', at('2027-02-10T08:00')],
    ['trip', at('2027-03-04T20:00')],
  ])
})

test('an event can have its own time or none, and what is hidden, done or cancelled is left out', () => {
  expect(plan(
    event('own', '2027-01-19T10:15', { remind: [60] }),
    event('none', '2027-01-19T10:15', { remind: [] }),
    event('hidden', '2027-01-19T10:15', { hidden: true }),
    event('done', '2027-01-19T10:15', { done: true }),
    event('cancelled', '2027-01-19T10:15', { cancelled: true }),
    event('calendar off', '2027-01-19T10:15', { calendarId: 'off' }),
    event('past', '2026-12-19T10:15'),
  )).toEqual([['own', at('2027-01-19T09:15')]])
})

test('a day before means the same time on the clock, also when the clocks change', () => {
  // In Finland the clocks go forward on 28 March 2027.
  expect(remindAt(event('e', '2027-03-28T12:00'), 1440)).toBe(at('2027-03-27T12:00'))
  expect(remindAt(event('e', '2027-03-28T00:00', { allDay: true }), -540)).toBe(at('2027-03-28T09:00'))
  expect(remindAt(event('e', '2027-04-03T00:00', { allDay: true }), 6 * 1440 + 900)).toBe(at('2027-03-27T09:00'))
})

test('describes the times', () => {
  expect(words([1440, 60], false)).toBe('1 day before and 1 hour before')
  expect(words([], false)).toBe('None')
})
