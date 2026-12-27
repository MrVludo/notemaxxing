import { useCourses } from '../data/courses'

/** What a select offers: the courses in use first. */
export function CourseOptions({ none }: { none: string }) {
  const { current, past } = useCourses()
  const option = (c: { id: string; name: string }) => <option key={c.id} value={c.id}>{c.name}</option>
  return (
    <>
      <option value="">{none}</option>
      {current.map(option)}
      {past.length > 0 && <optgroup label="Past courses">{past.map(option)}</optgroup>}
    </>
  )
}
