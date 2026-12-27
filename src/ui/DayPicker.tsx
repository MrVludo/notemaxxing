import { useState } from 'react'
import { addDays, addMonths, fmtDate, fmtMonth, startOfDay, startOfMonth, startOfWeek } from '../lib/dates'
import { Icon } from './Icon'

/** A month to press several days in. The day of the event itself is always chosen. */
export function DayPicker({ own, days, onChange }: { own: number; days: number[]; onChange(days: number[]): void }) {
  const [month, setMonth] = useState(() => startOfMonth(own))
  const first = startOfWeek(month)
  const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i)).filter((d, i) => i < 35 || d < addMonths(month, 1))
  const toggle = (d: number) => onChange(days.includes(d) ? days.filter(o => o !== d) : [...days, d].sort((a, b) => a - b))
  return (
    <div className="days" role="group" aria-label="Days">
      <header>
        <b>{fmtMonth(month)}</b>
        <button type="button" className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month"><Icon name="left" /></button>
        <button type="button" className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} aria-label="Next month"><Icon name="right" /></button>
      </header>
      {cells.map(d => (
        <button
          key={d}
          type="button"
          className={startOfMonth(d) === month ? undefined : 'outside'}
          aria-pressed={d === startOfDay(own) || days.includes(d)}
          aria-label={fmtDate(d)}
          disabled={d === startOfDay(own)}
          onClick={() => toggle(d)}
        >
          {new Date(d).getDate()}
        </button>
      ))}
    </div>
  )
}
