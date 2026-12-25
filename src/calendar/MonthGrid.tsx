import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CalEvent } from '../data/types'
import { addDays, addMonths, fmtWeekday, isoWeek, startOfDay, startOfMonth, startOfWeek } from '../lib/dates'
import { fitBars, layoutBars } from '../lib/layout'
import { EventChip, isTopRow, type Lookup } from './EventChip'
import { openDay } from './state'
import { DaysGhost } from './TimeGrid'
import type { Drag } from './useGestures'

const ROWS = 6
const CHIP = 21

interface Props {
  anchor: number
  events: CalEvent[]
  lookup: Lookup
  ghost: Drag | null
}

export function MonthGrid({ anchor, events, lookup, ghost }: Props) {
  const month = startOfMonth(anchor)
  const box = useRef<HTMLDivElement>(null)
  const [fits, setFits] = useState(3)

  useLayoutEffect(() => {
    const measure = () => setFits(Math.max(1, Math.floor((box.current!.clientHeight / ROWS - 28) / CHIP)))
    measure()
    const o = new ResizeObserver(measure)
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])

  const week = startOfWeek(month)
  return (
    <div className="grid month">
      <div className="grid-head">
        <div className="gutter" />
        <div className="month-names">
          {Array.from({ length: 7 }, (_, i) => <span key={i}>{fmtWeekday(addDays(week, i))}</span>)}
        </div>
      </div>
      <div className="month-body" ref={box}>
        <div className="viewport">
          <div className="track">
            {[-1, 0, 1].map(i => (
              <MonthPage key={addMonths(month, i)} i={i} month={addMonths(month, i)} events={events} lookup={lookup} fits={fits} />
            ))}
          </div>
          {ghost && <DaysGhost ghost={ghost} start={week} cols={7} rows={ROWS} />}
        </div>
      </div>
    </div>
  )
}

interface PageProps {
  i: number
  month: number
  events: CalEvent[]
  lookup: Lookup
  fits: number
}

const MonthPage = memo(function MonthPage({ i, month, events, lookup, fits }: PageProps) {
  const start = startOfWeek(month)
  const today = startOfDay(Date.now())
  const weeks = useMemo(() => {
    const end = addDays(start, 7 * ROWS)
    const here = events
      .filter(e => e.start < end && Math.max(e.end, e.start + 1) > start)
      .sort((a, b) => Number(isTopRow(b)) - Number(isTopRow(a)) || a.start - b.start)
    return Array.from({ length: ROWS }, (_, w) => {
      const first = addDays(start, 7 * w)
      return { first, ...fitBars(layoutBars(here, first, 7), 7, fits) }
    })
  }, [events, start, fits])

  return (
    <div
      className="page month-page"
      style={{ '--i': i } as React.CSSProperties}
      inert={i !== 0}
      data-zone="days"
      data-current={i === 0 ? 'days' : undefined}
      data-start={start}
      data-cols={7}
      data-rows={ROWS}
    >
      {weeks.map(({ first, shown, more }) => {
        const dates = Array.from({ length: 7 }, (_, n) => addDays(first, n))
        const outside = dates.map(d => startOfMonth(d) !== month)
        return (
          <div key={first} className="month-week">
            {dates.map((d, n) => (
              <div key={d} className={`month-cell${outside[n] ? ' outside' : ''}${d === today ? ' today' : ''}`}>
                <div className="month-date">
                  {n === 0 && <span className="week-no" title="Week number">{isoWeek(d)}</span>}
                  <b>{new Date(d).getDate()}</b>
                </div>
                {more[n] > 0 && (
                  <button className="more" style={{ '--lane': fits - 1 } as React.CSSProperties} onClick={() => openDay(d)}>{more[n]} more</button>
                )}
              </div>
            ))}
            {shown.map(({ item, ...b }) => (
              <EventChip key={item.id} event={item} lookup={lookup} bar={{ ...b, dim: outside.slice(b.col, b.col + b.span).every(Boolean) }} showTime />
            ))}
          </div>
        )
      })}
    </div>
  )
})
