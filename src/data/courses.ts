import { useMemo } from 'react'
import { addDays, startOfDay } from '../lib/dates'
import { useTable } from './store'
import type { CalEvent, Course } from './types'

/** Time to finish the notes and wait for the results. */
const GRACE = 14

/**
 * Courses that are over, with the time their last event ended. A course without any events is
 * not over, it may be just made. Hidden and cancelled events don't keep a course going.
 */
export function endedCourses(events: CalEvent[], now: number) {
  const last = new Map<string, number>()
  for (const e of events) {
    if (e.courseId) last.set(e.courseId, Math.max(last.get(e.courseId) ?? 0, e.hidden || e.cancelled ? 0 : e.end))
  }
  const limit = addDays(startOfDay(now), -GRACE)
  for (const [id, end] of last) if (end >= limit) last.delete(id)
  return last
}

/** Courses in use by name, and the ones that are over, the latest first. */
export function useCourses() {
  const courses = useTable('courses')
  const events = useTable('events')
  return useMemo(() => {
    const ended = endedCourses(events, Date.now())
    const past: Course[] = courses.filter(c => ended.has(c.id)).sort((a, b) => ended.get(b.id)! - ended.get(a.id)!)
    return { current: courses.filter(c => !ended.has(c.id)), past, ended }
  }, [courses, events])
}
