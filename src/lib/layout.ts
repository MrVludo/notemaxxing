import { addDays, daysBetween, minutesOf, startOfDay } from './dates'

export interface Placed<T> {
  item: T
  /** Hours from midnight. */
  top: number
  height: number
  col: number
  cols: number
}

interface Span {
  start: number
  end: number
}

const MIN_MINUTES = 20

/** Those that start between two moments, out of a list sorted by start: a day does not go through years of events. */
export function startingIn<T extends Span>(sorted: T[], from: number, to: number): T[] {
  const first = (t: number) => {
    let lo = 0
    let hi = sorted.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (sorted[mid].start < t) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  return sorted.slice(first(from), first(to))
}

/**
 * Side-by-side layout of one day's events. Events that overlap, directly or
 * through a chain, form a cluster; inside it each takes the first free column.
 */
export function layoutDay<T extends Span>(items: T[], day: number): Placed<T>[] {
  const dayStart = startOfDay(day)
  const dayEnd = addDays(dayStart, 1)
  const spans = items
    .filter(e => e.start < dayEnd && e.end > dayStart)
    .map(item => {
      const from = item.start <= dayStart ? 0 : minutesOf(item.start)
      const to = item.end >= dayEnd ? 1440 : minutesOf(item.end)
      return { item, from, to: Math.max(to, from + MIN_MINUTES) }
    })
    .sort((a, b) => a.from - b.from || b.to - a.to)

  const out: Placed<T>[] = []
  let cluster: Placed<T>[] = []
  let ends: number[] = [] // where each column of the cluster is occupied until
  const flush = () => {
    for (const p of cluster) p.cols = ends.length
    out.push(...cluster)
    cluster = []
    ends = []
  }
  for (const { item, from, to } of spans) {
    if (ends.length && from >= Math.max(...ends)) flush()
    const free = ends.findIndex(end => end <= from)
    const col = free < 0 ? ends.length : free
    ends[col] = to
    cluster.push({ item, top: from / 60, height: (to - from) / 60, col, cols: 1 })
  }
  flush()
  return out
}

export interface Bar<T> {
  item: T
  /** Line from the top. */
  lane: number
  /** First day and number of days, within the row. */
  col: number
  span: number
  /** It goes on outside the row. */
  before: boolean
  after: boolean
}

export const covers = (b: { col: number; span: number }, from: number, to = from + 1) => b.col < to && b.col + b.span > from

/**
 * A row of days with events lying across them: each takes the first line that is free on all of its days.
 * If only `count` days from `first` are on the screen, their events are placed before the others,
 * so that what waits at the sides leaves no empty lines.
 */
export function layoutBars<T extends Span>(items: T[], start: number, days: number, first = 0, count = days): Bar<T>[] {
  const end = addDays(start, days)
  const bars = items
    .filter(e => e.start < end && Math.max(e.end, e.start + 1) > start)
    .map(item => {
      const from = daysBetween(start, item.start)
      const to = daysBetween(start, Math.max(item.start, item.end - 1)) + 1
      const col = Math.max(from, 0)
      const bar = { item, lane: 0, col, span: Math.min(to, days) - col, before: from < 0, after: to > days }
      const seen = Math.max(col, first)
      return { bar, away: !covers(bar, first, first + count), seen, length: Math.min(col + bar.span, first + count) - seen }
    })
    .sort((a, b) => Number(a.away) - Number(b.away) || a.seen - b.seen || b.length - a.length)
    .map(x => x.bar)

  const taken: boolean[][] = [] // by line and day
  for (const bar of bars) {
    const all = Array.from({ length: bar.span }, (_, i) => bar.col + i)
    while (all.some(d => taken[bar.lane]?.[d])) bar.lane++
    taken[bar.lane] ??= []
    for (const d of all) taken[bar.lane][d] = true
  }
  return bars
}

/** What fits into a number of lines. A day with more than that gives its last line to "N more". */
export function fitBars<T>(bars: Bar<T>[], days: number, lines: number): { shown: Bar<T>[]; more: number[] } {
  const more = Array<number>(days).fill(0)
  let shown = bars
  let out = bars.filter(b => b.lane >= lines)
  while (out.length) {
    for (const b of out) for (let d = b.col; d < b.col + b.span; d++) more[d]++
    shown = shown.filter(b => !out.includes(b))
    out = shown.filter(b => b.lane === lines - 1 && more.some((n, d) => n > 0 && covers(b, d)))
  }
  return { shown, more }
}
