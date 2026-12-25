import { expect, test } from 'vitest'
import { isoWeek } from './dates'
import { layoutDay } from './layout'

const at = (h: number, m = 0, day = 14) => new Date(2026, 8, day, h, m).getTime()
const day = at(0)
const place = (...spans: [number, number][]) =>
  layoutDay(spans.map(([start, end]) => ({ start, end })), day).map(p => [p.top, p.height, p.col, p.cols])

test('events that only touch keep full width', () => {
  expect(place([at(8), at(10)], [at(10), at(12)])).toEqual([[8, 2, 0, 1], [10, 2, 0, 1]])
})

test('a chain of overlaps shares columns and reuses free ones', () => {
  expect(place([at(8), at(10)], [at(9), at(11)], [at(10), at(12)])).toEqual([[8, 2, 0, 2], [9, 2, 1, 2], [10, 2, 0, 2]])
})

test('events crossing midnight are cut to the day', () => {
  expect(place([at(22, 0, 13), at(2)], [at(23), at(1, 0, 15)])).toEqual([[0, 2, 0, 1], [23, 1, 0, 1]])
})

test('week numbers follow ISO 8601', () => {
  expect(isoWeek(new Date(2026, 11, 25).getTime())).toBe(52)
  expect(isoWeek(new Date(2027, 0, 3).getTime())).toBe(53)
  expect(isoWeek(new Date(2027, 0, 4).getTime())).toBe(1)
})
