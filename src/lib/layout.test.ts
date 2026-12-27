import { expect, test } from 'vitest'
import { addDays, HOUR, isoWeek } from './dates'
import { fitBars, layoutBars, layoutDay, startingIn } from './layout'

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

const days = (from: number, to = from) => ({ start: at(0, 0, from), end: at(0, 0, to + 1) })
/** Line, first day and number of days of each, in the order given. */
const bars = (items: { start: number; end: number }[], ...rest: [number, number?, number?]) => {
  const out = layoutBars(items, day, ...rest)
  return items.map(e => out.find(b => b.item === e)).map(b => b && [b.lane, b.col, b.span])
}

test('an event of several days is one bar, and short ones fill the lines around it', () => {
  expect(bars([days(14), days(14, 16), days(15), days(17)], 7)).toEqual([[1, 0, 1], [0, 0, 3], [1, 1, 1], [0, 3, 1]])
})

test('a bar is cut at the ends of the row', () => {
  expect(layoutBars([days(12, 25)], day, 7)).toMatchObject([{ col: 0, span: 7, before: true, after: true }])
  expect(layoutBars([days(12, 13), days(21)], day, 7)).toEqual([])
})

test('an event with times covers the days it touches, not the one it ends at midnight before', () => {
  expect(bars([{ start: at(18), end: at(9, 0, 16) }, { start: at(18), end: at(0, 0, 16) }, { start: at(12), end: at(12) }], 7))
    .toEqual([[0, 0, 3], [1, 0, 2], [2, 0, 1]])
})

test('bars keep their days when the clocks change', () => {
  const start = new Date(2026, 9, 24).getTime()
  const item = { start: new Date(2026, 9, 25).getTime(), end: new Date(2026, 9, 27).getTime() }
  expect(layoutBars([item], start, 7)).toMatchObject([{ col: 1, span: 2 }])
})

test('days on the screen do not get empty lines from events at the sides', () => {
  const items = [days(14, 15), days(15, 16), days(16, 17)]
  expect(bars(items, 6)).toEqual([[0, 0, 2], [1, 1, 2], [0, 2, 2]])
  expect(bars(items, 6, 2, 1)).toEqual([[1, 0, 2], [0, 1, 2], [1, 2, 2]])
})

test('a day with too many events counts the rest, also a long one that loses its line', () => {
  const [long, a, b, c] = [days(15, 16), days(14, 15), days(15), days(16)]
  const all = layoutBars([a, long, b, c], day, 7)
  expect(fitBars(all, 7, 3).more).toEqual([0, 0, 0, 0, 0, 0, 0])
  const { shown, more } = fitBars(all, 7, 2)
  expect(more).toEqual([0, 2, 1, 0, 0, 0, 0])
  expect(shown.map(x => x.item)).toEqual([a, c])
})

test('week numbers follow ISO 8601', () => {
  expect(isoWeek(new Date(2026, 11, 25).getTime())).toBe(52)
  expect(isoWeek(new Date(2027, 0, 3).getTime())).toBe(53)
  expect(isoWeek(new Date(2027, 0, 4).getTime())).toBe(1)
})

test('a day needs only what began since the day before, also when the clocks change', () => {
  // October 2026: the 25th has 25 hours in Finland. Events every 100 minutes, up to 23 hours long.
  const events = Array.from({ length: 400 }, (_, i) => {
    const start = at(0, 100 * i, 10) + 30 * 24 * HOUR
    return { start, end: start + ((i * 7) % 24) * HOUR }
  })
  for (let n = 0; n < 30; n++) {
    const d = addDays(at(0, 0, 40), n)
    expect(layoutDay(startingIn(events, addDays(d, -1), addDays(d, 1)), d)).toEqual(layoutDay(events, d))
  }
  expect(startingIn(events, events[3].start, events[5].start)).toEqual(events.slice(3, 5))
  expect(startingIn([], 0, 1)).toEqual([])
})
