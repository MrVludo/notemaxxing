import type { Course, Kind } from '../data/types'
import { addDays, daysBetween, startOfDay, startOfWeek } from './dates'
import type { Repeat } from './repeat'

/*
 * An event in one line: "Physics lab fri 14-16 T1". Days, times and a few words are understood
 * in English, Finnish and Russian; whatever is left is the title. Rather too little than too
 * much: "Read chapters 8-10" is not a time.
 */

export interface Quick {
  title: string
  /** Where in the text the understood parts are. */
  marks: { from: number; to: number }[]
  /** Midnights. Several, if several were named. */
  days: number[]
  /** Of a span of whole days. */
  lastDay?: number
  /** Minutes since midnight. An end before the start is on the next day. */
  start?: number
  end?: number
  allDay?: true
  kind?: Kind
  repeat?: Repeat
  until?: number
  place?: string
}

/** The parts of a pattern are whole words; \b knows only Latin letters. */
const words = (pattern: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${pattern})(?![\\p{L}\\p{N}])`, 'giu')

const WEEKDAYS = [
  'monday|maanantai(?:na)?|понедельник|пн',
  'tuesday|tues?|tiistai(?:na)?|вторник|вт',
  'wednesday|wed|keskiviikko(?:na)?|сред[ауы]|ср',
  'thursday|thu(?:rs?)?|torstai(?:na)?|четверг|чт',
  'friday|fri|perjantai(?:na)?|пятниц[ауы]|пт',
  'saturday|lauantai(?:na)?|суббот[ауы]|сб',
  'sunday|sunnuntai(?:na)?|воскресенье|вс',
]
/** These are words of their own too, so they count only next to a time or at the end. */
const SHORT = ['mon', '', '', '', '', 'sat', 'sun']
/** And these only next to a time. */
const FINNISH = ['ma', 'ti', 'ke', 'to', 'pe', 'la', 'su']

const MONTHS = [
  'jan(?:uary)?|tammikuu(?:ta|n)?|янв(?:аря)?', 'feb(?:ruary)?|helmikuu(?:ta|n)?|фев(?:раля)?', 'mar(?:ch)?|maaliskuu(?:ta|n)?|мар(?:та)?',
  'apr(?:il)?|huhtikuu(?:ta|n)?|апр(?:еля)?', 'may|toukokuu(?:ta|n)?|мая', 'june?|kesäkuu(?:ta|n)?|июн(?:я)?',
  'july?|heinäkuu(?:ta|n)?|июл(?:я)?', 'aug(?:ust)?|elokuu(?:ta|n)?|авг(?:уста)?', 'sep(?:t(?:ember)?)?|syyskuu(?:ta|n)?|сен(?:тября)?',
  'oct(?:ober)?|lokakuu(?:ta|n)?|окт(?:ября)?', 'nov(?:ember)?|marraskuu(?:ta|n)?|ноя(?:бря)?', 'dec(?:ember)?|joulukuu(?:ta|n)?|дек(?:абря)?',
]
const MONTH = MONTHS.join('|')
const which = (list: string[], word: string) => list.findIndex(p => p && new RegExp(`^(?:${p})$`, 'iu').test(word))

const REPEATS: [Repeat, string][] = [
  ['2weeks', 'every (?:other|second|two|2) weeks?|joka toinen viikko|каждые (?:две|2) недели'],
  ['workday', 'every (?:workday|weekday)|arkisin|по будням'],
  ['week', 'every week|joka viikko|каждую неделю'],
  ['day', 'every ?day|joka päivä|каждый день'],
  ['month', 'every month|joka kuukausi|каждый месяц'],
  ['year', 'every year|joka vuosi|каждый год'],
]
const EVERY = 'every|joka|кажд(?:ый|ую|ое)'
const EVERY_OTHER = 'every (?:other|second|2nd)|joka toinen|кажд(?:ый|ую|ое) втор(?:ой|ую|ое)'
const ON = 'on|this|в|во|ensi|next|к|by|до'
const AND = 'and|ja|и|&'

const KINDS: [Kind, string][] = [
  ['deadline', 'due|deadline|dl|palautus|дедлайн'],
  ['exam', 'exam|midterm|tentti|välikoe|экзамен|зач[её]т'],
  ['class', 'lecture|seminar|lab|luento|labra|laskarit|harjoitukset|лекция|семинар|лаба'],
]

/** "Chapters 8-10": what follows is a number of something. */
const COUNTED = /(?<!\p{L})(?:chapters?|ch|exercises?|ex|pages?|pp?|problems?|tasks?|questions?|weeks?|lectures?|parts?|units?|rounds?|sivut|luvut|tehtävät|viikot|viikko|глав[аы]|стр|страницы|задач[иа]|задания|недели|room|huone|no|nr)\.?\s*$/iu

const T = '(\\d{1,2})(?:[:.](\\d{2}))?\\s?(am|pm)?'

/** @param base The first day that a weekday may mean. */
export function readLine(text: string, base: number, now = Date.now()): Quick {
  const out: Quick = { title: '', marks: [], days: [] }
  const today = startOfDay(now)
  /** What is understood is blanked out, so that nothing is read twice. */
  let left = text
  const take = (m: { index: number; 0: string }, length = m[0].length) => {
    out.marks.push({ from: m.index, to: m.index + length })
    left = left.slice(0, m.index) + '\0'.repeat(length) + left.slice(m.index + length)
  }
  /** Calls `read` for every match; it says whether the match makes sense. */
  const each = (pattern: string, read: (m: RegExpExecArray) => unknown, back = false) => {
    const all = [...left.matchAll(words(pattern))]
    for (const m of back ? all.reverse() : all) {
      if (read(m) === false) continue
      take(m)
    }
  }
  const before = (m: RegExpExecArray) => left.slice(0, m.index).trimEnd()
  const after = (m: RegExpExecArray) => left.slice(m.index + m[0].length).trimStart()

  function date(d: number, month: number, year?: number) {
    const y = year ?? new Date(today).getFullYear()
    const t = new Date(y < 100 ? 2000 + y : y, month, d)
    if (t.getMonth() !== month || t.getDate() !== d) return
    return year === undefined && t.getTime() < today ? new Date(y + 1, month, d).getTime() : t.getTime()
  }
  function add(day: number | undefined, m: RegExpExecArray) {
    if (day === undefined) return false
    if (out.repeat && (/(?:until|till|до|asti)$/iu.test(before(m)) || /^до\s/iu.test(m[0]))) out.until = day
    else out.days.push(day)
  }
  const num = (s?: string) => (s ? Number(s) : undefined)

  /* ---------- repeating ---------- */

  for (const [repeat, pattern] of REPEATS) each(pattern, () => (out.repeat ? false : void (out.repeat = repeat)))
  const DAYS = [...WEEKDAYS, 'mon|sat|sun', ...FINNISH].join('|')
  each(`(?:${EVERY_OTHER})(?= (?:${DAYS}))`, () => void (out.repeat ??= '2weeks'))
  if (words(`(?:${EVERY}) (?:${DAYS})`).test(left)) out.repeat ??= 'week'

  /* ---------- dates in numbers ---------- */

  const span = (a: number | undefined, b: number | undefined) => {
    if (a === undefined || b === undefined || b < a) return false
    out.days.push(a)
    out.lastDay = b
    out.allDay = true
  }
  const DASH = '\\s?[-–—]\\s?'
  each(`(\\d{1,2})\\.(?:(\\d{1,2})\\.)?${DASH}(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})?`, m => {
    const to = date(+m[3], +m[4] - 1, num(m[5]))
    return span(date(+m[1], +(m[2] ?? m[4]) - 1, num(m[5])), to)
  })
  each(`(\\d{1,2})\\.?${DASH}(\\d{1,2})\\.? (${MONTH})`, m => span(date(+m[1], which(MONTHS, m[3])), date(+m[2], which(MONTHS, m[3]))))
  each(`(${MONTH}) (\\d{1,2})${DASH}(\\d{1,2})`, m => !/\d\.?$/.test(before(m)) && span(date(+m[2], which(MONTHS, m[1])), date(+m[3], which(MONTHS, m[1]))))
  each('(\\d{4})-(\\d{2})-(\\d{2})', m => add(date(+m[3], +m[2] - 1, +m[1]), m))
  each('(?:(?:on|by|до) )?(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2})?', m => add(date(+m[1], +m[2] - 1, num(m[3])), m))
  each(`(?:(?:on|by|до) )?(\\d{1,2})(?:st|nd|rd|th|\\.)? (?:of )?(${MONTH})(?: (\\d{4}))?`, m => add(date(+m[1], which(MONTHS, m[2]), num(m[3])), m))
  each(`(?:(?:on|by) )?(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?`, m => add(date(+m[2], which(MONTHS, m[1]), num(m[3])), m))

  /* ---------- times ---------- */

  const clock = (h: string, min?: string, half?: string) => {
    const hour = half ? (+h % 12) + (/pm/i.test(half) ? 12 : 0) : +h
    return hour > 24 || +(min ?? 0) > 59 || (half && +h > 12) ? NaN : hour * 60 + +(min ?? 0)
  }
  each(`(?:(?:at|from|klo|в|с) )?${T}(?:${DASH}| (?:to|until|до) )${T}`, m => {
    if (out.start !== undefined || COUNTED.test(before(m))) return false
    const [, h1, m1, half1, h2, m2, half2] = m
    const end = clock(h2, m2, half2)
    let start = clock(h1, m1, half1 ?? half2)
    if (!half1 && half2 && start >= end) start = clock(h1, m1, 'am') // 10-2pm
    if (Number.isNaN(start) || Number.isNaN(end)) return false
    // Two bare numbers are a time only if they look like a part of the day, or of a night after a day: "fri 22-6".
    const night = start >= 17 * 60 && end <= 8 * 60 && new RegExp(`(?:\\0|(?<!\\p{L})(?:${DAYS}))\\.?$`, 'iu').test(before(m))
    if (!m1 && !m2 && !half1 && !half2 && (start < 6 * 60 || end <= start) && !night) return false
    out.start = start % 1440
    out.end = end % 1440
  })
  const single = (h: string, min?: string, half?: string) => {
    const t = clock(h, min, half)
    if (out.start !== undefined || Number.isNaN(t) || t >= 1440) return false
    out.start = t
  }
  each('(?:(?:at|from|klo|в|с) )?(\\d{1,2}):(\\d{2})\\s?(am|pm)?', m => single(m[1], m[2], m[3]))
  each('(?:(?:at|from) )?(\\d{1,2})\\s?(am|pm)', m => single(m[1], undefined, m[2]))
  // 14.15 is a time and 24.12 a date; minutes are hardly ever 12. But deadlines are at 23.59.
  each('(?:(?:at|from|on|by|klo|в|с) )?(\\d{1,2})\\.(\\d{2})', m => {
    if ((+m[2] % 5 === 0 || m[2] === '59') && single(m[1], m[2]) !== false) return
    return COUNTED.test(before(m)) || out.days.length ? false : add(date(+m[1], +m[2] - 1), m)
  })
  each('(?:at|klo|kello|в) (\\d{1,2})', m => single(m[1]))

  /* ---------- days in words ---------- */

  each('(?:the )?day after tomorrow|ylihuomenna|послезавтра', m => add(addDays(today, 2), m))
  each('(?:(?:by|до) )?(?:tomorrow|завтра)|huomenna', m => add(addDays(today, 1), m))
  each('(?:by )?today|tänään|сегодня', m => add(today, m))
  let todayByName = false
  const weekday = (day: number, m: RegExpExecArray, prefix?: string) => {
    const first = Math.max(today, startOfDay(base))
    const from = prefix && /next|ensi/i.test(prefix) ? addDays(startOfWeek(first), 7) : first
    let t = addDays(startOfWeek(from), day)
    if (t < from) t = addDays(t, 7)
    todayByName ||= t === today
    return add(t, m)
  }
  const prefix = `(?:(${EVERY}|${ON}) )?`
  // Not "Monday.com" and "Black Friday".
  each(`${prefix}(?<!(?:black|good) )(${WEEKDAYS.join('|')})(?!\\.\\p{L})\\.?`, m => weekday(which(WEEKDAYS, m[2].replace('.', '')), m, m[1]))
  const AFTER = new RegExp(`^(?:\\d|(?:[\\s,]|(?:${AND})\\s)*\\0)`, 'iu'), BEFORE = new RegExp(`\\0(?:[\\s,]|\\s(?:${AND}))*$`, 'iu')
  const near = (m: RegExpExecArray) => AFTER.test(after(m)) || BEFORE.test(before(m))
  // In both directions, because in "ma, ke, pe 10-12" and "10-12 ma, ke, pe" one makes the next one clear.
  for (const back of [true, false]) {
    each(`${prefix}(mon|sat|sun)`, m => (m[1] || near(m) || !after(m) ? weekday(which(SHORT, m[2]), m, m[1]) : false), back)
    each(`(?:(joka|ensi) )?(${FINNISH.join('|')})`, m =>
      m[1] || (near(m) && !/\d$/.test(before(m))) ? weekday(which(FINNISH, m[2]), m, m[1]) : false, back)
  }
  // "fri 14"
  if (out.start === undefined) {
    const m = /\0\s*(\d{1,2})(?![\p{L}\p{N}.:-])/u.exec(left)
    if (m && +m[1] >= 7 && single(m[1]) !== false) take({ index: m.index + m[0].length - m[1].length, 0: m[1] })
  }
  // "Sun 9", said on a Sunday afternoon.
  if (todayByName && out.start !== undefined && today + out.start * 60_000 < now) {
    out.days = out.days.map(t => (t === today ? addDays(t, 7) : t))
  }
  if (out.repeat) each('until|till|до', m => (after(m).startsWith('\0') ? undefined : false))
  if (out.days.length > 1) each(AND, m => (before(m).endsWith('\0') && after(m).startsWith('\0') ? undefined : false))

  /* ---------- kind and place ---------- */

  each('all day|koko päivän?|весь день', () => void (out.allDay = true))
  for (const [kind, pattern] of KINDS) if (!out.kind && words(pattern).test(left)) out.kind = kind
  if (!out.until && out.marks.some(k => /^(?:by|до)\s/iu.test(text.slice(k.from, k.to)))) out.kind ??= 'deadline'
  // "Homework due fri": the word has done its work. Not if it is the whole title.
  if (out.kind === 'deadline' && out.marks.length) each('due|deadline|dl|дедлайн', m => (left.replace(m[0], '').replace(/[\0\s]/g, '') ? undefined : false))

  const at = /(?<!\S)@\s*([^\0]*[^\0\s])/u.exec(left)
  if (at) {
    out.place = at[1]
    take(at)
  } else if (out.kind !== 'deadline') {
    // What stands after the time looks like a room: "T1", "at Väre", but not "with Anna".
    const last = left.lastIndexOf('\0') + 1
    const m = /^\s*((?:at|in) )?([\p{L}\p{N}][^,]*?)\s*$/u.exec(left.slice(last))
    const isPlace = m && !/^\d+\s?[-–—]\s?\d+$/.test(m[2]) && (m[1] || /^\p{Lu}|\d/u.test(m[2])) && m[2].split(/\s+/).length <= 4
    if (last && isPlace && left.slice(0, last).replace(/[\0\s]/g, '')) {
      out.place = m[2]
      const index = last + m[0].length - m[0].trimStart().length
      take({ index, 0: left.slice(index).trimEnd() })
    }
  }

  out.days = [...new Set(out.days)].sort((a, b) => a - b)
  if (out.lastDay !== undefined && daysBetween(out.days[0], out.lastDay) < 1) delete out.lastDay
  out.marks.sort((a, b) => a.from - b.from)
  out.title = left.replace(/[\0\s]+/g, ' ').replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '').replace(/ (?:, ?)+/g, ', ')
  return out
}

/** The one course that the title is about: by its code, its name, or the first word of the name. */
export function guessCourse(title: string, courses: Pick<Course, 'id' | 'name' | 'code'>[]) {
  const has = (part: string) => part.length > 2 && words(part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(title)
  for (const part of [(c: (typeof courses)[0]) => c.code, (c: (typeof courses)[0]) => c.name, (c: (typeof courses)[0]) => /^\p{L}{4,}/u.exec(c.name)?.[0] ?? '']) {
    const found = courses.filter(c => has(part(c)))
    if (found.length === 1) return found[0].id
  }
}
