import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CalEvent } from '../data/types'
import { addDays, atMinutes, fmtTime, fmtWeekday, isoWeek, minutesOf, startOfDay } from '../lib/dates'
import { covers, layoutBars, layoutDay } from '../lib/layout'
import { EventChip, isTopRow, type Lookup } from './EventChip'
import { COLUMNS, pageStart, scroll, shiftPage, showHour, STEP, type View } from './state'
import type { Drag } from './useGestures'

const HOURS = Array.from({ length: 23 }, (_, i) => i + 1)
const daysFrom = (start: number, n: number) => Array.from({ length: n }, (_, i) => addDays(start, i))

interface Props {
  view: Exclude<View, 'month'>
  anchor: number
  events: CalEvent[]
  lookup: Lookup
  ghost: Drag | null
}

export function TimeGrid({ view, anchor, events, lookup, ghost }: Props) {
  const cols = COLUMNS[view]
  const start = pageStart(view, anchor)
  // A page is as wide as one step. There is a screenful of them on each side, for a long swipe.
  const step = STEP[view]
  const steps = cols / step
  const pages = Array.from({ length: steps * 3 }, (_, n) => ({ i: n - steps, start: shiftPage(view, start, n - steps) }))
  // An event across days is one bar, so the header of three days is a single page with all of them.
  const heads = steps === 1
    ? pages.map(p => ({ ...p, key: p.start, days: step, wide: 1, first: 0 }))
    : [{ ...pages[0], key: 0, days: step * pages.length, wide: pages.length, first: cols }]
  const zone = { 'data-start': start, 'data-cols': cols, 'data-rows': 1 }
  const today = useToday()
  const scroller = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = scroller.current!
    showHour(el, scroll.hour)
    el.scrollTop = scroll.top ?? (Math.min(Math.max(new Date().getHours() - 2, 0), 8) - 0.15) * scroll.hour
  }, [])

  // The top row is as tall as the fullest of the days on the screen.
  const top = useMemo(() => events.filter(isTopRow).sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start), [events])
  const lanes = useMemo(() => Math.max(0, ...layoutBars(top, start, cols).map(b => b.lane + 1)), [top, start, cols])

  return (
    <div className="grid" data-view={view} style={{ '--steps': steps, '--lanes': lanes } as React.CSSProperties}>
      <div className="grid-head">
        <div className="gutter">
          <div className="week-no" title="Week number">{isoWeek(view === '3days' ? anchor : start)}</div>
          <div className="all-day">all day</div>
        </div>
        <div className="viewport" data-current="days" {...zone}>
          <div className="track" data-steps={steps}>
            {heads.map(({ key, ...p }) => (
              <HeadPage key={key} {...p} count={cols} hidden={steps === 1 && p.i !== 0} showTime={cols < 7} events={top} lookup={lookup} today={today} />
            ))}
          </div>
          {ghost?.zone === 'days' && <DaysGhost ghost={ghost} start={start} cols={cols} rows={1} />}
        </div>
      </div>
      <div className="grid-scroll" ref={scroller} data-scroller onScroll={e => (scroll.top = e.currentTarget.scrollTop)}>
        <div className="grid-body">
          <div className="gutter" aria-hidden="true">
            {HOURS.map(h => (
              <span key={h} style={{ top: `calc(var(--hour) * ${h})` }}>{h}</span>
            ))}
          </div>
          <div className="viewport" data-current="time" {...zone}>
            <div className="track" data-steps={steps}>
              {pages.map(p => (
                <BodyPage key={p.start} {...p} hidden={p.i < 0 || p.i >= steps} days={step} events={events} lookup={lookup} today={today} />
              ))}
            </div>
            {ghost?.zone === 'time' && <TimeGhost ghost={ghost} start={start} cols={cols} />}
          </div>
        </div>
      </div>
    </div>
  )
}

interface PageProps {
  i: number
  start: number
  days: number
  hidden: boolean
  events: CalEvent[]
  lookup: Lookup
  today: number
}

interface HeadProps extends PageProps {
  /** Which of its days are on the screen, when it is the current page. */
  first: number
  count: number
  /** Its width in steps. */
  wide: number
  showTime: boolean
}

const HeadPage = memo(function HeadPage({ i, start, days, wide, first, count, hidden, showTime, events, lookup, today }: HeadProps) {
  const dates = daysFrom(start, days)
  const bars = useMemo(() => layoutBars(events, start, days, first, count), [events, start, days, first, count])
  const last = first + count
  const lines = Math.max(0, ...bars.filter(b => covers(b, first, last)).map(b => b.lane + 1))
  /** The first line without an event. */
  const freeLine = (day: number) => {
    const taken = new Set(bars.filter(b => covers(b, day)).map(b => b.lane))
    let n = 0
    while (taken.has(n)) n++
    return n
  }
  return (
    <div className="page" style={{ '--i': i, '--wide': wide, '--cols': days } as React.CSSProperties} inert={hidden}>
      <div className="day-names">
        {dates.map(d => (
          <div key={d} className={d === today ? 'day-name today' : 'day-name'}>
            <span>{fmtWeekday(d)}</span> <b>{new Date(d).getDate()}</b>
          </div>
        ))}
      </div>
      <div className="top-row" data-zone="days">
        <div className="top-days" style={{ '--lines': lines + 1 } as React.CSSProperties}>
          {dates.map((d, n) => <div key={d} className="top-cell" style={{ '--lane': freeLine(n) } as React.CSSProperties} />)}
          {bars.map(({ item, ...b }) => {
            const away = !covers(b, first, last)
            const skip = away ? 0 : Math.max(0, first - b.col)
            const tail = away ? 0 : Math.max(0, b.col + b.span - last)
            return <EventChip key={item.id} event={item} lookup={lookup} bar={{ ...b, skip, tail }} inert={away} showTime={showTime} />
          })}
        </div>
      </div>
    </div>
  )
})

const BodyPage = memo(function BodyPage({ i, start, days, hidden, events, lookup, today }: PageProps) {
  const timed = useMemo(() => {
    const end = addDays(start, days)
    return events.filter(e => !isTopRow(e) && e.start < end && e.end > start)
  }, [events, start, days])
  return (
    <div className="page body-page" style={{ '--i': i, '--cols': days } as React.CSSProperties} inert={hidden} data-zone="time">
      {daysFrom(start, days).map(d => (
        <div key={d} className={d === today ? 'day-col today' : 'day-col'}>
          {layoutDay(timed, d).map(p => (
            <EventChip
              key={p.item.id}
              event={p.item}
              lookup={lookup}
              block={{
                top: `calc(var(--hour) * ${p.top} + 1px)`,
                height: `calc(var(--hour) * ${p.height} - 2px)`,
                left: `${(p.col / p.cols) * 100}%`,
                width: `calc(${100 / p.cols}% - 3px)`,
              }}
            />
          ))}
          {d === today && <NowLine />}
        </div>
      ))}
    </div>
  )
})

function useMinute() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])
  return now
}

export function useToday() {
  const [today, setToday] = useState(() => startOfDay(Date.now()))
  useEffect(() => {
    const id = setInterval(() => setToday(startOfDay(Date.now())), 30_000)
    return () => clearInterval(id)
  }, [])
  return today
}

function NowLine() {
  return <div className="now" style={{ top: `calc(var(--hour) * ${minutesOf(useMinute()) / 60})` }} />
}

/* ---------- what is being dragged ---------- */

function TimeGhost({ ghost, start, cols }: { ghost: Drag; start: number; cols: number }) {
  return daysFrom(start, cols).map((d, i) => {
    const from = Math.max(ghost.start, d)
    const to = Math.min(ghost.end, atMinutes(d, 1440))
    if (from >= to) return null
    const top = minutesOf(from) / 60
    const height = (to === addDays(d, 1) ? 24 : minutesOf(to) / 60) - top
    return (
      <div
        key={d}
        className="ghost"
        style={{
          left: `${(i / cols) * 100}%`,
          width: `${100 / cols}%`,
          top: `calc(var(--hour) * ${top})`,
          height: `calc(var(--hour) * ${height})`,
        }}
      >
        {from === ghost.start && <b>{ghost.event?.title ?? 'New event'}</b>}
        {from === ghost.start && <span>{fmtTime(ghost.start)}–{fmtTime(ghost.end)}</span>}
      </div>
    )
  })
}

export function DaysGhost({ ghost, start, cols, rows }: { ghost: Drag; start: number; cols: number; rows: number }) {
  return daysFrom(start, cols * rows).map((d, i) => {
    if (ghost.start >= addDays(d, 1) || (ghost.end <= d && ghost.start < d)) return null
    return (
      <div
        key={d}
        className="ghost ghost-day"
        style={{
          left: `${((i % cols) / cols) * 100}%`,
          width: `${100 / cols}%`,
          top: rows > 1 ? `${(Math.floor(i / cols) / rows) * 100}%` : undefined,
          height: rows > 1 ? `${100 / rows}%` : undefined,
        }}
      />
    )
  })
}
