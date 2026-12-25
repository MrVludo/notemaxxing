import { addDays, minutesOf, startOfDay } from './dates'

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
