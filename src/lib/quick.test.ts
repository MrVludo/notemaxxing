import { describe, expect, test } from 'vitest'
import { toDateInput } from './dates'
import { guessCourse, readLine } from './quick'

/** Sunday, 27 December 2026, 15:00. */
const NOW = new Date(2026, 11, 27, 15).getTime()

/** What was understood, short: "Title | days | time | rest". */
function read(text: string, base = NOW) {
  const q = readLine(text, base, NOW)
  const time = (m?: number) => (m === undefined ? '' : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`)
  const clock = [q.start, q.end].filter(m => m !== undefined).map(time).join('-')
  const days = q.days.map(toDateInput).map(d => d.slice(2)).join(' ') + (q.lastDay ? `..${toDateInput(q.lastDay).slice(2)}` : '')
  const rest = [q.place && `@${q.place}`, q.kind, q.repeat, q.until && `until ${toDateInput(q.until).slice(2)}`, q.allDay && 'all day']
  return [q.title, days, clock, ...rest].filter(Boolean).join(' | ')
}

describe('an event in one line', () => {
  test.each([
    ['Physics lab fri 14-16 T1', 'Physics lab | 27-01-01 | 14:00-16:00 | @T1 | class'],
    ['Lunch tomorrow at 12:30', 'Lunch | 26-12-28 | 12:30'],
    ['Dinner sat 19', 'Dinner | 27-01-02 | 19:00'],
    ['tomorrow Physics lab', 'Physics lab | 26-12-28 | class'],
    ['Study group 14.15-16 U1', 'Study group | 14:15-16:00 | @U1'],
    ['Study group wed 14-16 with Anna', 'Study group with Anna | 26-12-30 | 14:00-16:00'],
    ['Meeting thu 10-11 at Väre Q101', 'Meeting | 26-12-31 | 10:00-11:00 | @Väre Q101'],
    ['Meeting @Dipoli thu 2pm', 'Meeting | 26-12-31 | 14:00 | @Dipoli'],
    ['Call 2-4pm', 'Call | 14:00-16:00'],
    ['Call 10-2pm', 'Call | 10:00-14:00'],
    ['Party sat 22:00-02:00', 'Party | 27-01-02 | 22:00-2:00'],
    ['Lunch', 'Lunch'],
    ['', ''],
  ])('%s', (text, result) => expect(read(text)).toBe(result))

  test.each([
    ['Birthday 12.3.', 'Birthday | 27-03-12'],
    ['Birthday 12.3.2028', 'Birthday | 28-03-12'],
    ['Dentist 5 Jan 9:15', 'Dentist | 27-01-05 | 9:15'],
    ['Dentist January 5th 9:15', 'Dentist | 27-01-05 | 9:15'],
    ['Concert 24.12', 'Concert | 27-12-24'],
    ['Concert 2027-02-03', 'Concert | 27-02-03'],
    ['Lapland 8.1.-12.1.', 'Lapland | 27-01-08..27-01-12 | all day'],
    ['Lapland 8.-12.1.', 'Lapland | 27-01-08..27-01-12 | all day'],
    ['Lapland 8-12 jan', 'Lapland | 27-01-08..27-01-12 | all day'],
    ['Wrong 31.2.', 'Wrong 31.2.'],
  ])('%s', (text, result) => expect(read(text)).toBe(result))

  test.each([
    ['Problem set due fri 23:59', 'Problem set | 27-01-01 | 23:59 | deadline'],
    ['Quiz due 8.1. 15.1. 22.1.', 'Quiz | 27-01-08 27-01-15 27-01-22 | deadline'],
    ['Deadline fri', 'Deadline | 27-01-01 | deadline'],
    ['Calculus exam 20.2. 9-13', 'Calculus exam | 27-02-20 | 9:00-13:00 | exam'],
    ['Gym every mon 18-19', 'Gym | 26-12-28 | 18:00-19:00 | week'],
    ['Gym every fri 18-19 until 30.4.', 'Gym | 27-01-01 | 18:00-19:00 | week | until 27-04-30'],
    ['Rehearsal every other week thu 17', 'Rehearsal | 26-12-31 | 17:00 | 2weeks'],
    ['Rehearsal every other thu 17', 'Rehearsal | 26-12-31 | 17:00 | 2weeks'],
    ['Gym every mon and wed 18-19', 'Gym | 26-12-28 26-12-30 | 18:00-19:00 | week'],
    ['Gym mon, wed, fri 18', 'Gym | 26-12-28 26-12-30 27-01-01 | 18:00'],
    ['Quiz due 8.1. and 15.1.', 'Quiz | 27-01-08 27-01-15 | deadline'],
    ['HW5 due monday 23.59', 'HW5 | 26-12-28 | 23:59 | deadline'],
    ['Hand in A3 by thursday', 'Hand in A3 | 26-12-31 | deadline'],
    ['Party 31.12. 20-02', 'Party | 26-12-31 | 20:00-2:00'],
    ['Night shift fri 22-6', 'Night shift | 27-01-01 | 22:00-6:00'],
    ['Monday.com demo tue 10', 'Monday.com demo | 26-12-29 | 10:00'],
    ['Black Friday sale', 'Black Friday sale'],
    ['Lunch with Ann and Bob, fri 12', 'Lunch with Ann and Bob | 27-01-01 | 12:00'],
  ])('%s', (text, result) => expect(read(text)).toBe(result))

  test.each([
    ['Fysiikka pe 14-16 U1', 'Fysiikka | 27-01-01 | 14:00-16:00 | @U1'],
    ['Palaveri huomenna klo 14', 'Palaveri | 26-12-28 | 14:00'],
    ['Sauna joka to klo 18', 'Sauna | 26-12-31 | 18:00 | week'],
    ['Tentti 8. tammikuuta 9-12', 'Tentti | 27-01-08 | 9:00-12:00 | exam'],
    ['Физика пт 14-16 T1', 'Физика | 27-01-01 | 14:00-16:00 | @T1'],
    ['Созвон завтра в 14', 'Созвон | 26-12-28 | 14:00'],
    ['Врач во вторник в 9:30', 'Врач | 26-12-29 | 9:30'],
    ['Сдать эссе до 15.1.', 'Сдать эссе | 27-01-15 | deadline'],
    ['Зал каждый понедельник 18-19 до 30.4.', 'Зал | 26-12-28 | 18:00-19:00 | week | until 27-04-30'],
    ['Зал каждый понедельник и среду 18-19', 'Зал | 26-12-28 26-12-30 | 18:00-19:00 | week'],
    ['Harjoitus joka ma ja ke 10-12', 'Harjoitus | 26-12-28 26-12-30 | 10:00-12:00 | week'],
    ['Treenit 10-12 ma, ke, pe', 'Treenit | 26-12-28 26-12-30 27-01-01 | 10:00-12:00'],
    ['Экзамен 8 января 9-12', 'Экзамен | 27-01-08 | 9:00-12:00 | exam'],
  ])('%s', (text, result) => expect(read(text)).toBe(result))

  test.each([
    'Read chapters 8-10', 'Exercises 7-12', 'Room 14', 'Version 2.0', 'Matrices 2-4', 'Plan for 2026-2027', 'Sun and planets',
    'Ask Anna to call', 'Go to la Scala', 'May the fourth', 'Meet Sat Nav team', 'CS-A1110 Programming 1', 'Mon ami', 'Weekly review', 'Problems 1.2', 'Finland 21-7', 'Salt and pepper', 'Meet Ann, Bob and Carl',
  ])('nothing to understand: %s', text => expect(read(text)).toBe(text))
})

test('a weekday is the next one, counted from the day that was chosen', () => {
  const march = new Date(2027, 2, 10).getTime() // a Wednesday
  expect(read('Lab fri', march)).toBe('Lab | 27-03-12 | class')
  expect(read('Lab mon', march)).toBe('Lab | 27-03-15 | class')
  expect(read('Lab tomorrow', march)).toBe('Lab | 26-12-28 | class')
  // Today is a Sunday, 15:00.
  expect(read('Run sun 18')).toBe('Run | 26-12-27 | 18:00')
  expect(read('Run sun 9')).toBe('Run | 27-01-03 | 9:00')
  expect(read('Run next fri 9')).toBe('Run | 27-01-01 | 9:00')
  expect(read('Run next fri 9', march)).toBe('Run | 27-03-19 | 9:00')
})

test('marks show what was understood', () => {
  const text = 'Physics lab fri 14-16 T1'
  expect(readLine(text, NOW, NOW).marks.map(m => text.slice(m.from, m.to))).toEqual(['fri', '14-16', 'T1'])
})

test('the course is found by code, name or the first word, if only one fits', () => {
  const courses = [
    { id: 'p1', name: 'Programming 1', code: 'CS-A1110' }, { id: 'p2', name: 'Programming 2', code: 'CS-A1120' },
    { id: 'c', name: 'Calculus 1 (SCI)', code: 'MS-A0111' }, { id: 'x', name: 'C', code: '' },
  ]
  expect(guessCourse('Calculus exam', courses)).toBe('c')
  expect(guessCourse('CS-A1120 round 3', courses)).toBe('p2')
  expect(guessCourse('programming 1 homework', courses)).toBe('p1')
  expect(guessCourse('Programming homework', courses)).toBeUndefined()
  expect(guessCourse('Lunch', courses)).toBeUndefined()
})
