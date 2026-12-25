import { useMemo, useState, type KeyboardEvent } from 'react'
import { eventColor, eventPath, noteColor, notePath, noteTitle } from '../data/actions'
import { get, list } from '../data/store'
import type { Color } from '../data/types'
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
  score: number
}

/** Every word must occur; matches in the title rank above matches in the text. */
function score(words: string[], title: string, text = '') {
  title = title.toLowerCase()
  text = text.toLowerCase()
  let s = 0
  for (const w of words) {
    if (title.startsWith(w)) s += 4
    else if (title.includes(w)) s += 3
    else if (text.includes(w)) s += 1
    else return 0
  }
  return s / words.length
}

function snippet(text: string, words: string[]) {
  const at = Math.max(0, text.toLowerCase().indexOf(words[0]) - 30)
  return (at ? '…' : '') + text.slice(at, at + 110).replace(/\s+/g, ' ')
}

function search(query: string): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) {
    return list('notes')
      .filter(n => !n.eventId || n.text.trim())
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 8)
      .map(n => ({ key: n.id, to: notePath(n), title: noteTitle(n), detail: snippet(n.text, ['']), color: noteColor(n), score: 0 }))
  }
  const hits: Hit[] = []
  for (const c of list('courses')) {
    const s = score(words, c.name, c.code)
    if (s) hits.push({ key: c.id, to: `/course/${c.id}`, title: c.name, detail: c.code, color: c.hue, score: s + 2 })
  }
  for (const n of list('notes')) {
    const s = n.eventId && !n.text.trim() ? 0 : score(words, noteTitle(n), n.text)
    const date = n.eventId ? `${fmtRelativeDay(get('events', n.eventId)?.start ?? n.createdAt)}: ` : ''
    if (s) hits.push({ key: n.id, to: notePath(n), title: noteTitle(n), detail: date + snippet(n.text, words), color: noteColor(n), score: s + 1 })
  }
  // A weekly lecture shows up once, as its next occurrence.
  const now = Date.now()
  const far = (t: number) => (t >= now ? t - now : (now - t) * 1000)
  const best = new Map<string, Hit & { far: number }>()
  for (const e of list('events')) {
    const s = score(words, e.title, e.location)
    if (!s || far(e.start) >= (best.get(e.title)?.far ?? Infinity)) continue
    best.set(e.title, { key: e.id, to: eventPath(e), title: e.title, detail: fmtWhen(e), color: eventColor(e), score: s, far: far(e.start) })
  }
  return [...hits, ...best.values()].sort((a, b) => b.score - a.score).slice(0, 30)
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
