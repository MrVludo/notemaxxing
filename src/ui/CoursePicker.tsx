import { get, useTable } from '../data/store'
import { Link } from '../lib/router'
import { CourseOptions } from './CourseOptions'
import { Icon } from './Icon'

/** Link to the course of a note or event, with a way to change it. */
export function CoursePicker({ courseId, onChange }: { courseId: string | null; onChange(id: string | null): void }) {
  useTable('courses')
  const course = get('courses', courseId)
  const select = (
    <select className="quiet" aria-label="Course" value={course?.id ?? ''} onChange={e => onChange(e.target.value || null)}>
      <CourseOptions none={course ? 'No course' : 'Link to a course'} />
    </select>
  )
  if (!course) return select
  return (
    <>
      <Link className="course-link" to={`/course/${course.id}`}>{course.name}</Link>
      <span className="icon-btn over-select" title="Change course"><Icon name="edit" />{select}</span>
    </>
  )
}
