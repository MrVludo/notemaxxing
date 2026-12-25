import type { CSSProperties, MouseEvent } from 'react'
import { shortTitle } from '../data/actions'
import type { CalEvent, Course } from '../data/types'
import { colorStyle } from '../lib/color'
import { fmtTime } from '../lib/dates'
import { dialog } from '../ui/overlay'

export interface Lookup {
  courses: Map<string, Course>
  /** Events that have notes written. */
  noted: Set<string>
}

export const isTopRow = (e: CalEvent) => e.allDay || e.kind === 'deadline'

interface Props {
  event: CalEvent
  lookup: Lookup
  /** Block in the time grid; without it, a one-line chip. */
  block?: CSSProperties
  showTime?: boolean
}

export function EventChip({ event: e, lookup, block, showTime }: Props) {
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
      style={{ ...colorStyle(e.hue ?? course?.hue), ...block }}
      aria-haspopup="dialog"
      onClick={openMenu}
      onContextMenu={openMenu}
      title={`${e.title}${time && `\n${time}`}${e.location && `\n${e.location}`}`}
    >
      {!block && showTime && time && <span className="ev-time">{time}</span>}
      <span className="ev-title">{shortTitle(e, course)}</span>
      {block && <span className="ev-meta">{e.location || `${time}–${fmtTime(e.end)}`}</span>}
      {block && !e.calendarId && <span className="ev-edge" data-edge="end" />}
    </button>
  )
}
