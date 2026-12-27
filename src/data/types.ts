/** Fields every synced row has. `dirty` marks rows the server has not seen yet. */
export interface Row {
  id: string
  updatedAt: number
  deleted?: boolean
  dirty?: 1
}

/** One of the ready hues (OKLCH degrees), or a colour of one's own as "#rrggbb". */
export type Color = number | string

export interface Course extends Row {
  name: string
  code: string
  hue: Color
  /** An imported event belongs to the course if its title or category contains any of these. */
  rules: string[]
}

export type Kind = 'class' | 'exam' | 'deadline' | 'event'

export interface CalEvent extends Row {
  title: string
  /**
   * Epoch ms. All-day events start at local midnight and end at the (exclusive) next midnight. What is stored
   * may be the midnight of another time zone: the store turns it into the one here.
   */
  start: number
  end: number
  allDay: boolean
  kind: Kind
  courseId: string | null
  /** Set when the event should differ from its course. */
  hue?: Color
  /** Course was picked by hand for this event, so rules must not change it. */
  pinned?: boolean
  location: string
  description: string
  categories: string
  /** Imported calendar this came from; null for events created here. */
  calendarId: string | null
  cancelled?: boolean
  /** Imported event the user does not want to see. */
  hidden?: boolean
  /** Shared by the events of one's own that were created together by repeating. */
  seriesId?: string
  done?: boolean
  /** Minutes before the start; none if empty. Not set: the usual ones for this kind of event. */
  remind?: number[]
}

export interface Note extends Row {
  title: string
  /** Ignored for event notes: those follow the course of their event. */
  courseId: string | null
  eventId: string | null
  /** Plain text of the body, for previews and search. */
  text: string
  createdAt: number
}

export interface Calendar extends Row {
  name: string
  importedAt: number
  /** Link it is updated from; calendars added as a file have none. */
  url?: string
  hidden?: boolean
}

export interface Tables {
  courses: Course
  events: CalEvent
  notes: Note
  calendars: Calendar
}
export type TableName = keyof Tables
