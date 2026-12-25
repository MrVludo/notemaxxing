import { describe, expect, test } from 'vitest'
import { findCourses, guessKind, parseIcs, planImport, type ParsedCalendar } from './ics'
import { matchCourse } from './ics-match'
import type { CalEvent, Calendar, Course } from './types'

const vevent = (lines: string[]) => ['BEGIN:VEVENT', 'DTSTAMP:20260101T000000Z', ...lines, 'END:VEVENT']
const HELSINKI = [
  'BEGIN:VTIMEZONE', 'TZID:Europe/Helsinki',
  'BEGIN:STANDARD', 'DTSTART:19701025T040000', 'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0200', 'END:STANDARD',
  'BEGIN:DAYLIGHT', 'DTSTART:19700329T030000', 'RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0300', 'END:DAYLIGHT',
  'END:VTIMEZONE',
]
const ics = (...events: string[][]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//test//', 'X-WR-CALNAME:Aalto', ...HELSINKI, ...events.flat(), 'END:VCALENDAR'].join('\r\n')

const lecture = (uid: string, start: string, end: string, title = 'CS-A1110 - Programming 1, Lecture') =>
  vevent([`UID:${uid}`, `DTSTART:${start}`, `DTEND:${end}`, `SUMMARY:${title.replace(/,/g, '\\,')}`])

const course = (id: string, ...rules: string[]): Course => ({ id, name: id, code: '', hue: 0, rules, updatedAt: 0 })

function run(parsed: ParsedCalendar, before: { events: CalEvent[]; calendars: Calendar[] }, courses: Course[] = [], notes: string[] = []) {
  const plan = planImport(parsed, { ...before, courses, hasNote: id => notes.includes(id) })
  const events = new Map(before.events.map(e => [e.id, e]))
  plan.upserts.forEach(e => events.set(e.id, e))
  plan.removed.forEach(id => events.delete(id))
  return { plan, events: [...events.values()], calendars: [plan.calendar] }
}
const empty = { events: [], calendars: [] }

describe('parseIcs', () => {
  test('converts UTC and zoned times to the same instant', () => {
    const { name, events } = parseIcs(ics(
      lecture('a', '20260914T071500Z', '20260914T090000Z'),
      vevent(['UID:b', 'DTSTART;TZID=Europe/Helsinki:20260914T101500', 'DTEND;TZID=Europe/Helsinki:20260914T120000', 'SUMMARY:x']),
    ))
    expect(name).toBe('Aalto')
    expect(events[0].start).toBe(Date.UTC(2026, 8, 14, 7, 15))
    expect(events[1].start).toBe(events[0].start)
    expect(events[0].title).toBe('CS-A1110 - Programming 1, Lecture')
  })

  test('expands weekly lectures, with a skipped week and a moved one', () => {
    const { events } = parseIcs(ics(
      vevent(['UID:w', 'DTSTART;TZID=Europe/Helsinki:20261012T101500', 'DTEND;TZID=Europe/Helsinki:20261012T120000',
        'RRULE:FREQ=WEEKLY;COUNT=4', 'EXDATE;TZID=Europe/Helsinki:20261019T101500', 'SUMMARY:Weekly']),
      vevent(['UID:w', 'RECURRENCE-ID;TZID=Europe/Helsinki:20261026T101500', 'DTSTART;TZID=Europe/Helsinki:20261027T141500',
        'DTEND;TZID=Europe/Helsinki:20261027T160000', 'SUMMARY:Weekly (moved)']),
    ))
    expect(events.map(e => e.start)).toEqual([
      Date.UTC(2026, 9, 12, 7, 15), // summer time
      Date.UTC(2026, 9, 27, 12, 15),
      Date.UTC(2026, 10, 2, 8, 15), // same wall clock after the change to winter time
    ])
    expect(new Set(events.map(e => e.key)).size).toBe(3)
  })

  test('all-day events end on the next midnight', () => {
    const { events } = parseIcs(ics(vevent(['UID:d', 'DTSTART;VALUE=DATE:20261206', 'SUMMARY:Independence Day'])))
    expect(events[0].allDay).toBe(true)
    expect(events[0].start).toBe(new Date(2026, 11, 6).getTime())
    expect(events[0].end).toBe(new Date(2026, 11, 7).getTime())
  })

  test('zero-length events and due dates are deadlines', () => {
    const { events } = parseIcs(ics(
      lecture('a', '20260914T205900Z', '20260914T205900Z', 'Assignment 1'),
      lecture('b', '20260914T071500Z', '20260914T090000Z'),
    ))
    expect(events.map(guessKind)).toEqual(['deadline', 'class'])
  })
})

describe('courses', () => {
  test('finds codes in titles and categories', () => {
    const { events } = parseIcs(ics(
      lecture('a', '20260914T071500Z', '20260914T090000Z'),
      lecture('b', '20260915T071500Z', '20260915T090000Z', 'CS-A1110 - Programming 1, Exercise'),
      vevent(['UID:c', 'DTSTART:20260920T205900Z', 'SUMMARY:Quiz 1 closes', 'CATEGORIES:MS-A0111 - Calculus 1']),
    ))
    expect(findCourses(events, [])).toEqual([
      { code: 'CS-A1110', name: 'Programming 1', count: 2 },
      { code: 'MS-A0111', name: 'Calculus 1', count: 1 },
    ])
    expect(findCourses(events, [course('p', 'cs-a1110')]).map(c => c.code)).toEqual(['MS-A0111'])
  })

  test('the most specific rule wins', () => {
    const e = { title: 'CS-A1110 Guest talk', categories: '' }
    expect(matchCourse(e, [course('code', 'CS-A1110'), course('talks', 'CS-A1110 Guest')])).toBe('talks')
    expect(matchCourse(e, [course('other', 'MS-A')])).toBe(null)
  })
})

describe('importing again', () => {
  const v1 = parseIcs(ics(lecture('a', '20260914T071500Z', '20260914T090000Z'), lecture('b', '20260916T071500Z', '20260916T090000Z')))

  test('same file changes nothing', () => {
    const first = run(v1, empty)
    expect(first.plan.added).toBe(2)
    const again = run(v1, first).plan
    expect([again.added, again.updated, again.upserts.length, again.removed.length]).toEqual([0, 0, 0, 0])
  })

  test('a moved lecture keeps its ID, so its note stays with it', () => {
    const first = run(v1, empty)
    const moved = parseIcs(ics(lecture('a', '20260915T110000Z', '20260915T130000Z'), lecture('b', '20260916T071500Z', '20260916T090000Z')))
    const { plan, events } = run(moved, first)
    expect([plan.added, plan.updated]).toEqual([0, 1])
    expect(events.find(e => e.id === 'ics:a')!.start).toBe(Date.UTC(2026, 8, 15, 11))
  })

  test('unstable IDs fall back to title and time', () => {
    const first = run(v1, empty)
    const renamed = parseIcs(ics(lecture('x1', '20260914T071500Z', '20260914T090000Z'), lecture('x2', '20260916T071500Z', '20260916T090000Z')))
    const { plan, events } = run(renamed, first)
    expect([plan.added, plan.removed.length]).toEqual([0, 0])
    expect(events.map(e => e.id)).toEqual(['ics:a', 'ics:b'])
  })

  test('a dropped lecture disappears, unless it has notes', () => {
    const first = run(v1, empty)
    const onlyA = parseIcs(ics(lecture('a', '20260914T071500Z', '20260914T090000Z')))
    expect(run(onlyA, first).plan.removed).toEqual(['ics:b'])
    const kept = run(onlyA, first, [], ['ics:b'])
    expect(kept.plan.removed).toEqual([])
    expect(kept.events.find(e => e.id === 'ics:b')!.cancelled).toBe(true)
  })

  test('past lectures missing from a newer export stay', () => {
    const first = run(v1, empty)
    const onlyB = parseIcs(ics(lecture('b', '20260916T071500Z', '20260916T090000Z')))
    expect(run(onlyB, first).plan.removed).toEqual([])
  })

  test('choices made by hand survive', () => {
    const first = run(v1, empty)
    first.events[0] = { ...first.events[0], courseId: 'mine', pinned: true, done: true, kind: 'event' }
    const { events } = run(v1, first, [course('auto', 'CS-A1110')])
    expect(events[0]).toMatchObject({ courseId: 'mine', done: true, kind: 'event' })
    expect(events[1].courseId).toBe('auto')
  })
})

test('numbering that shifts after a cancellation does not move notes to another lecture', () => {
  const week = (uid: string, day: string) => lecture(uid, `202609${day}T071500Z`, `202609${day}T090000Z`)
  const first = run(parseIcs(ics(week('s.0', '07'), week('s.1', '14'), week('s.2', '21'))), empty)
  const next = parseIcs(ics(week('s.0', '07'), week('s.1', '21')))
  const { plan, events } = run(next, first, [], ['ics:s.1'])
  expect([plan.added, plan.removed.length]).toEqual([0, 0])
  expect(events.map(e => [e.id, new Date(e.start).getUTCDate(), !!e.cancelled])).toEqual([
    ['ics:s.0', 7, false], ['ics:s.1', 14, true], ['ics:s.2', 21, false],
  ])
})

describe('Sisu', () => {
  const sisu = (...rows: [uid: string, title: string, place: string, start?: string][]) =>
    parseIcs(ics(...rows.map(([uid, title, place, start = '20261207T110000Z']) =>
      vevent([`UID:${uid}`, `DTSTART:${start}`, 'DURATION:PT1H45M', `SUMMARY:${`${title} - ${place}`.replace(/,/g, '\\,')}`, `LOCATION:${place}`]),
    )).replace('PRODID:-//test//', 'PRODID:-//Funidata//SISU//FI')).events

  test('titles keep what matters', () => {
    const events = sisu(
      ['1', 'TU-A1100, Tuotantotalous 1, Lähiopetus 2.9.–2.12.2026 - Luento - L01', 'A-sali (Aalto-sali) - Y202a'],
      ['2', 'MS-A0002, Matriisilaskenta (SCI, CHEM), Lähiopetus 11.1.–22.2.2027 - Harjoitus - H07', 'Y228b - Y228b'],
      ['3', 'CS-A1110, Ohjelmointi 1, Monimuoto-opetus 31.8.–7.12.2026 - Luento - Avausluento_suomeksi', 'C-sali - Y205'],
      ['4', 'LC-5004, Ruotsia, Lähiopetus, H11 SCI (tfm) Lähi 2.9.–25.11.2026 - Harjoitus - H11 SCI (tfm) Lähi', 'KPMG - U262'],
      ['5', 'MS-A0102, Laskenta 1 (SCI), Tentti, Uusinta 22.2.2027 - Tentti - T01', 'B-sali - Y203a'],
      ['6', 'SCI-A0001, Johdatus opiskeluun, Lähiopetus 3.9.–30.11.2026 - Luento - KAIKILLE YHTEISET LUENNOT', 'TU2 - 2005'],
    )
    expect(events.map(e => e.title)).toEqual([
      'TU-A1100 Tuotantotalous 1, Luento',
      'MS-A0002 Matriisilaskenta (SCI, CHEM), Harjoitus',
      'CS-A1110 Ohjelmointi 1, Luento (Avausluento suomeksi)',
      'LC-5004 Ruotsia, Harjoitus',
      'MS-A0102 Laskenta 1 (SCI), Tentti (uusinta)',
      'SCI-A0001 Johdatus opiskeluun, Luento (Kaikille yhteiset luennot)',
    ])
    expect(events[0].end - events[0].start).toBe(105 * 60_000)
    expect(findCourses(events, []).map(c => c.name)).toContain('Matriisilaskenta')
  })

  test('an exam in many rooms is one event', () => {
    const exam = 'MS-A0002, Matriisilaskenta (SCI, CHEM), Lähiopetus 11.1.–22.2.2027 - Tentti - KT'
    const events = sisu(['b', exam, 'B-sali - Y203a'], ['a', exam, 'A-sali - Y202a'], ['c', exam, 'B-sali - Y203a', '20261208T110000Z'])
    expect(events.map(e => [e.key, e.location, guessKind(e)])).toEqual([
      ['a', 'B-sali - Y203a, A-sali - Y202a', 'exam'],
      ['c', 'B-sali - Y203a', 'exam'],
    ])
  })
})

test('an event keeps its own colour and reminder when the calendar is updated', () => {
  const first = run(parseIcs(ics(lecture('a', '20260914T071500Z', '20260914T090000Z'))), empty)
  const coloured = { events: first.events.map(e => ({ ...e, hue: '#7a4a1e', remind: [60] })), calendars: first.calendars }
  const second = run(parseIcs(ics(lecture('a', '20260914T081500Z', '20260914T100000Z'))), coloured)
  expect(second.plan.updated).toBe(1)
  expect(second.events[0]).toMatchObject({ hue: '#7a4a1e', remind: [60] })
})
