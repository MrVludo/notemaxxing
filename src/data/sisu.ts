import type { ParsedEvent } from './ics'

/*
 * Timetables from Sisu put everything into the title:
 *   "CS-A1110, Ohjelmointi 1, Lähiopetus 31.8.–7.12.2026 - Luento - L01 - C-sali - Y205"
 *    code      name           teaching period             type     group  place
 * and repeat an exam once per room.
 */

const HEAD = /^(.*?\d{4}) - (.+)$/s
/** Group tags such as L01, H07_su, KT: they say nothing the timetable does not. */
const TAG = /^(KT|[LHTR]\d+)(?![A-Za-zÅÄÖåäö0-9])/

const sentenceCase = (s: string) => (s.length > 4 && s === s.toUpperCase() ? s[0] + s.slice(1).toLowerCase() : s)

function cleanTitle(e: ParsedEvent): string | null {
  const place = ` - ${e.location}`
  const text = e.location && e.title.endsWith(place) ? e.title.slice(0, -place.length) : e.title
  const [, head, tail] = text.match(HEAD) ?? []
  if (!head) return null
  const [code, name, ...rest] = head.split(/, (?![^(]*\))/) // commas outside parentheses
  if (!name || !/^[\w-]*\d{3,}$/.test(code)) return null
  const [type, ...groups] = tail.split(' - ').map(s => sentenceCase(s.replaceAll('_', ' ').trim()))
  const notes = groups.filter(g => !TAG.test(g))
  if (rest.some(r => /uusinta/i.test(r))) notes.push('uusinta')
  return `${code} ${name}, ${type}${notes.length ? ` (${notes.join(', ')})` : ''}`
}

export function tidySisu(events: ParsedEvent[]): ParsedEvent[] {
  const merged = new Map<string, ParsedEvent>()
  for (const e of events) {
    const title = cleanTitle(e)
    const tidy = title ? { ...e, title, description: e.description || e.title } : e
    const id = title ? `${e.start}|${e.end}|${title}` : e.key
    const other = merged.get(id)
    if (!other) merged.set(id, tidy)
    else {
      other.location = [...new Set([...other.location.split(', '), e.location])].filter(Boolean).join(', ')
      if (e.key < other.key) other.key = e.key // the same choice whatever the order in the file
    }
  }
  return [...merged.values()]
}
