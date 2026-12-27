import { expect, test } from 'vitest'
import type { CalEvent } from '../data/types'
import { DEFAULTS, describe as words, planReminders, reminderText, remindAt } from './reminders'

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

test('a reminder says when it is, seen from the moment it comes', () => {
  const now = at('2027-01-19T10:00')
  expect(reminderText({ start: at('2027-01-19T10:15') }, now)).toBe('10:15 (in 15 min)')
  expect(reminderText({ start: at('2027-01-20T10:00'), due: true }, now)).toBe('Due tomorrow, 10:00')
  expect(reminderText({ start: at('2027-01-22T09:00') }, now)).toBe('Fri 22 Jan, 09:00')
  expect(reminderText({ start: at('2027-01-20T00:00'), allDay: true }, at('2027-01-19T20:00'))).toBe('Tomorrow')
  expect(reminderText({ start: at('2027-01-20T00:00'), allDay: true, due: true }, at('2027-01-19T20:00'))).toBe('Due tomorrow')
})

test('nothing at the edges of the period is lost, also when the clocks change in between', () => {
  // The clocks go forward on 28 March 2027; reminders come a day before, on the same day and in the evening before.
  const events = Array.from({ length: 24 * 8 }, (_, i) => {
    const start = at('2027-03-25T00:00') + i * 3_600_000
    return event(`e${i}`, new Date(start).toISOString(), { remind: [0, 1440, 2880] })
  })
  const days = Array.from({ length: 8 }, (_, i) => event(`d${i}`, `2027-03-${25 + i > 31 ? 31 : 25 + i}T00:00`, { allDay: true, remind: [-540, 240, 2340] }))
  const all = [...events, ...days]
  const wide = planReminders(all, new Set(), DEFAULTS, 0, Infinity)
  for (const from of [at('2027-03-27T00:00'), at('2027-03-28T00:00'), at('2027-03-29T00:00')]) {
    const to = from + 86_400_000
    expect(planReminders(all, new Set(), DEFAULTS, from, to)).toEqual(wide.filter(r => r.at >= from && r.at < to))
  }
})
