import { useEffect, useRef, type MouseEvent } from 'react'
import { createNote, notePath } from '../data/actions'
import { useTable } from '../data/store'
import { backTarget, closeOthers, closeTab, goBack, moveTab, openTabs, tabs } from '../data/tabs'
import { colorStyle } from '../lib/color'
import { Link, navigate, usePath } from '../lib/router'
import { Icon } from './Icon'
import { closeDialog, dialog, Dialog } from './overlay'

function useTabs() {
  useTable('events')
  useTable('notes')
  useTable('courses')
  return { open: openTabs(tabs.use()), path: usePath() }
}

/** Open notes, above the page on a wide screen. */
export function TabStrip() {
  const { open, path } = useTabs()
  const strip = useRef<HTMLElement>(null)
  const dragged = useRef('')

  useEffect(() => {
    strip.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [path, open.length])

  // Ctrl+W and Ctrl+Tab belong to the browser.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || dialog.get()) return
      const list = openTabs(tabs.get())
      const digit = /^Digit([1-9])$/.exec(e.code)
      if (digit && list[Number(digit[1]) - 1]) navigate(list[Number(digit[1]) - 1].path)
      else if (e.code === 'KeyW' && list.some(t => t.path === location.pathname)) closeTab(location.pathname)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])

  if (!open.length) return null
  const middle = (e: MouseEvent, tab: string) => {
    if (e.button !== 1) return
    e.preventDefault()
    closeTab(tab)
  }
  return (
    <nav className="strip only-wide" aria-label="Open notes" ref={strip} onWheel={e => {
      if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY
    }}>
      {open.map((t, i) => (
        <div
          key={t.path}
          className="tab"
          aria-current={t.path === path ? 'page' : undefined}
          style={colorStyle(t.color)}
          draggable
          onDragStart={() => (dragged.current = t.path)}
          onDragOver={e => dragged.current && e.preventDefault()}
          onDragEnter={() => dragged.current && moveTab(dragged.current, t.path)}
          onDragEnd={() => (dragged.current = '')}
          onMouseDown={e => e.button === 1 && e.preventDefault()}
          onAuxClick={e => middle(e, t.path)}
        >
          <Link to={t.path} draggable={false} title={i < 9 ? `${t.title} (Alt+${i + 1})` : t.title}>
            <i className="dot" /> <span>{t.label}</span>
          </Link>
          <button onClick={() => closeTab(t.path)} aria-label={`Close ${t.label}`} title="Close (Alt+W)"><Icon name="close" /></button>
        </div>
      ))}
      <button className="icon-btn" onClick={() => navigate(notePath(createNote(null)))} aria-label="New note" title="New note"><Icon name="plus" /></button>
      {open.length > 1 && open.some(t => t.path === path) && (
        <button className="close-others" onClick={() => closeOthers(path)}>Close others</button>
      )}
    </nav>
  )
}

/** The same on a phone: a button with their number that opens a list. */
export function TabsButton() {
  const { open, path } = useTabs()
  if (!open.length) return null
  return (
    <button onClick={() => dialog.set({ type: 'tabs' })} aria-current={open.some(t => t.path === path) ? 'page' : undefined}>
      <span className="count">{open.length}</span> Open
    </button>
  )
}

export function TabsDialog() {
  const { open, path } = useTabs()
  return (
    <Dialog title="Open notes">
      <div className="menu tab-list">
        <h2>Open notes</h2>
        {open.map(t => (
          <div key={t.path} className="nav-item" aria-current={t.path === path ? 'page' : undefined} style={colorStyle(t.color)}>
            <Link to={t.path} onClick={closeDialog}><i className="dot" /> <span>{t.label}</span></Link>
            <button className="icon-btn" onClick={() => {
              if (open.length === 1) closeDialog()
              closeTab(t.path)
            }} aria-label={`Close ${t.label}`}><Icon name="close" /></button>
          </div>
        ))}
        {open.length > 1 && (
          <button className="nav-item small" onClick={() => {
            closeDialog()
            const here = open.some(t => t.path === path)
            closeOthers(here ? path : open[0].path)
            if (!here) closeTab(open[0].path)
          }}>{open.some(t => t.path === path) ? 'Close the others' : 'Close all'}</button>
        )}
      </div>
    </Dialog>
  )
}

/** Leads out of a note or a course, to the page it was opened from. */
export function Back({ from }: { from: 'note' | 'course' }) {
  const { label } = backTarget(from)
  return (
    <button className="back" onClick={() => goBack(from)} aria-label={`Back to ${label}`} title={`Back to ${label}`}>
      <Icon name="left" /> <span className="only-wide">{label}</span>
    </button>
  )
}
