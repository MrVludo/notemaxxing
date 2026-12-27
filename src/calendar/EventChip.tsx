import type { CSSProperties, MouseEvent } from 'react'
import { shortTitle } from '../data/actions'
import type { CalEvent, Course } from '../data/types'
import { colorStyle } from '../lib/color'
import { addDays, fmtTime, HOUR } from '../lib/dates'
import type { Bar } from '../lib/layout'
import { dialog } from '../ui/overlay'

export interface Lookup {
  courses: Map<string, Course>
  /** Events that have notes written. */
  noted: Set<string>
}

/** Not among the hours: for whole days, deadlines, and what lasts a day or longer. A day has at least 23 hours. */
export const isTopRow = (e: CalEvent) =>
  e.allDay || e.kind === 'deadline' || (e.end - e.start >= 23 * HOUR && e.end >= addDays(e.start, 1))

export type Place = Omit<Bar<unknown>, 'item'> & {
  /** Days of the bar that are off the screen at its start and end, where the title must not be. */
  skip?: number
  tail?: number
  dim?: boolean
}

const barStyle = ({ lane, col, span, skip = 0, tail = 0 }: Place) =>
  ({ '--lane': lane, '--col': col, '--span': span, '--skip': skip, '--tail': tail }) as CSSProperties

interface Props {
  event: CalEvent
  lookup: Lookup
  /** Block in the time grid; without it, a line across one or more days. */
  block?: CSSProperties
  bar?: Place
  inert?: boolean
  showTime?: boolean
}

export function EventChip({ event: e, lookup, block, bar, inert, showTime }: Props) {
  const course = e.courseId ? lookup.courses.get(e.courseId) : undefined
  const cls = ['ev', block ? 'ev-block' : 'ev-line', `ev-${e.kind}`]
  if (e.done || e.cancelled) cls.push('ev-off')
  if (lookup.noted.has(e.id)) cls.push('ev-noted')
  const time = e.allDay ? '' : fmtTime(e.start)
  const openMenu = (ev: MouseEvent<HTMLElement>) => {
    ev.preventDefault()
    const { left, right, top, bottom } = ev.currentTarget.getBoundingClientRect()
    dialog.set({ type: 'menu', id: e.id, anchor: { left, right, top, bottom } })
  }
  return (
    <button
      className={cls.join(' ')}
      data-ev={e.id}
      style={{ ...colorStyle(e.hue ?? course?.hue), ...block, ...(bar && barStyle(bar)) }}
      data-before={bar?.before || undefined}
      data-after={bar?.after || undefined}
      data-dim={bar?.dim || undefined}
      inert={inert}
      aria-haspopup="dialog"
      onClick={openMenu}
      onContextMenu={openMenu}
      title={`${e.title}${time && `\n${time}`}${e.location && `\n${e.location}`}`}
    >
      {!block && showTime && time && !bar?.before && !bar?.skip && <span className="ev-time">{time}</span>}
      <span className="ev-title">{shortTitle(e, course)}</span>
      {block && <span className="ev-meta">{e.location || `${time}–${fmtTime(e.end)}`}</span>}
      {block && !e.calendarId && <span className="ev-edge" data-edge="end" />}
    </button>
  )
}
