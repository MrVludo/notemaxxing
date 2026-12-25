import { expect, test } from 'vitest'
import { occurrences } from './repeat'

const at = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h).getTime()

test('keeps the time of day when the clocks change, and includes the last day', () => {
  expect(occurrences(at(2026, 10, 19, 10), 'week', at(2026, 11, 2))).toEqual([at(2026, 10, 19, 10), at(2026, 10, 26, 10), at(2026, 11, 2, 10)])
})

test('Monday to Friday leaves out the weekend', () => {
  expect(occurrences(at(2026, 12, 24, 8), 'workday', at(2026, 12, 29)).map(t => new Date(t).getDate())).toEqual([24, 25, 28, 29])
})

test('the 31st is skipped in shorter months, not moved', () => {
  expect(occurrences(at(2027, 1, 31), 'month', at(2027, 5, 31)).map(t => new Date(t).getMonth() + 1)).toEqual([1, 3, 5])
})

test('a forgotten end date does not create endless events', () => {
  expect(occurrences(at(2026, 1, 1), 'day', at(2099, 1, 1))).toHaveLength(400)
})
