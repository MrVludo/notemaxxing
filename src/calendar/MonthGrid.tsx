import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CalEvent } from '../data/types'
import { addDays, addMonths, fmtWeekday, isoWeek, startOfDay, startOfMonth, startOfWeek } from '../lib/dates'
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
  const byDay = useMemo(() => {
    const end = addDays(start, 7 * ROWS)
    const map = new Map<number, CalEvent[]>()
    for (const e of events) {
      if (e.start >= end || Math.max(e.end, e.start + 1) <= start) continue
      let d = Math.max(startOfDay(e.start), start)
      do {
        map.set(d, [...(map.get(d) ?? []), e])
        d = addDays(d, 1)
      } while (d < e.end && d < end)
    }
    for (const list of map.values()) list.sort((a, b) => Number(isTopRow(b)) - Number(isTopRow(a)) || a.start - b.start)
    return map
  }, [events, start])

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
      {Array.from({ length: 7 * ROWS }, (_, n) => {
        const d = addDays(start, n)
        const list = byDay.get(d) ?? []
        const shown = list.length > fits ? list.slice(0, Math.max(0, fits - 1)) : list
        const cls = ['month-cell']
        if (startOfMonth(d) !== month) cls.push('outside')
        if (d === today) cls.push('today')
        return (
          <div key={d} className={cls.join(' ')}>
            <div className="month-date">
              {n % 7 === 0 && <span className="week-no" title="Week number">{isoWeek(d)}</span>}
              <b>{new Date(d).getDate()}</b>
            </div>
            {shown.map(e => <EventChip key={e.id} event={e} lookup={lookup} showTime />)}
            {list.length > shown.length && (
              <button className="more" onClick={() => openDay(d)}>{list.length - shown.length} more</button>
            )}
          </div>
        )
      })}
    </div>
  )
})
