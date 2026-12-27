import { useMemo, useState, type KeyboardEvent } from 'react'
import { eventColor, eventPath, noteColor, notePath, noteTitle } from '../data/actions'
import { get, list } from '../data/store'
import type { Color, Note } from '../data/types'
import { colorStyle } from '../lib/color'
import { fmtRelativeDay, fmtWhen } from '../lib/dates'
import { navigate } from '../lib/router'
import { closeDialog, Dialog } from './overlay'

interface Hit {
  key: string
  to: string
  title: string
  detail: string
  color?: Color
}

/** A changed note is a new object, so the long texts are made lower-case only once. */
const lowered = new WeakMap<Note, string>()
function lower(n: Note) {
  let text = lowered.get(n)
  if (text === undefined) lowered.set(n, (text = n.text.toLowerCase()))
  return text
}

/** Every word must occur; matches in the title rank above matches in the text. `text` is in lower case. */
function score(words: string[], title: string, text: string) {
  title = title.toLowerCase()
  let s = 0
  for (const w of words) {
    if (title.startsWith(w)) s += 4
    else if (title.includes(w)) s += 3
    else if (text.includes(w)) s += 1
    else return 0
  }
  return s / words.length
}

function snippet(n: Note, word = '') {
  const { text } = n
  const at = Math.max(0, lower(n).indexOf(word) - 30)
  return (at ? '…' : '') + text.slice(at, at + 110).replace(/\s+/g, ' ')
}

function search(query: string): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) {
    return list('notes')
      .filter(n => !n.eventId || n.text.trim())
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 8)
      .map(n => ({ key: n.id, to: notePath(n), title: noteTitle(n), detail: snippet(n), color: noteColor(n) }))
  }
  // One letter may be in every note, so only those that will be shown are written out.
  const found: { score: number; hit: () => Hit }[] = []
  for (const c of list('courses')) {
    const s = score(words, c.name, c.code.toLowerCase())
    if (s) found.push({ score: s + 2, hit: () => ({ key: c.id, to: `/course/${c.id}`, title: c.name, detail: c.code, color: c.hue }) })
  }
  for (const n of list('notes')) {
    const s = n.eventId && !n.text.trim() ? 0 : score(words, noteTitle(n), lower(n))
    if (!s) continue
    found.push({
      score: s + 1,
      hit() {
        const date = n.eventId ? `${fmtRelativeDay(get('events', n.eventId)?.start ?? n.createdAt)}: ` : ''
        return { key: n.id, to: notePath(n), title: noteTitle(n), detail: date + snippet(n, words[0]), color: noteColor(n) }
      },
    })
  }
  // A weekly lecture shows up once, as its next occurrence.
  const now = Date.now()
  const far = (t: number) => (t >= now ? t - now : (now - t) * 1000)
  const best = new Map<string, (typeof found)[number] & { far: number }>()
  for (const e of list('events')) {
    if (far(e.start) >= (best.get(e.title)?.far ?? Infinity)) continue
    const s = score(words, e.title, e.location.toLowerCase())
    if (!s) continue
    best.set(e.title, {
      score: s,
      far: far(e.start),
      hit: () => ({ key: e.id, to: eventPath(e), title: e.title, detail: fmtWhen(e), color: eventColor(e) }),
    })
  }
  return [...found, ...best.values()].sort((a, b) => b.score - a.score).slice(0, 30).map(f => f.hit())
}

export function Search() {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const hits = useMemo(() => search(query), [query])

  const open = (h?: Hit) => {
    if (!h) return
    closeDialog()
    navigate(h.to)
  }
  function key(e: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (step && hits.length) {
      e.preventDefault()
      const next = (active + step + hits.length) % hits.length
      setActive(next)
      document.getElementById(`hit-${next}`)?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      open(hits[active])
    }
  }

  return (
    <Dialog title="Search" wide>
      <div className="search">
        <input
          type="search"
          autoFocus
          placeholder="Search notes, courses and events"
          aria-label="Search"
          value={query}
          onChange={e => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={key}
        />
        <ul>
          {hits.map((h, i) => (
            <li key={h.key} id={`hit-${i}`}>
              <button className={i === active ? 'hit active' : 'hit'} onClick={() => open(h)} onPointerMove={() => setActive(i)}>
                <i className="dot" style={colorStyle(h.color)} />
                <span>{h.title}<small>{h.detail}</small></span>
              </button>
            </li>
          ))}
        </ul>
        {!hits.length && <p className="empty">{query ? 'Nothing matches.' : 'Your latest notes will be listed here.'}</p>}
      </div>
    </Dialog>
  )
}
