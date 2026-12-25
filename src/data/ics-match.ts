import type { CalEvent, Course } from './types'

// Kept apart from ics.ts so the main bundle does not pull in the iCal parser.

type Matchable = Pick<CalEvent, 'title' | 'categories'>

/** The most specific (longest) matching rule wins. */
export function matchCourse(e: Matchable, courses: Course[]): string | null {
  const text = `${e.title}\n${e.categories}`.toLowerCase()
  let best: { id: string; length: number } | null = null
  for (const c of courses)
    for (const r of c.rules)
      if (r && r.length > (best?.length ?? 0) && text.includes(r.toLowerCase())) best = { id: c.id, length: r.length }
  return best?.id ?? null
}
