import { useState, type DragEvent, type FormEvent } from 'react'
import { removeCalendar } from '../data/actions'
import type { FoundCourse, ParsedCalendar } from '../data/ics'
import { applyImport, fetchCalendar } from '../data/sections'
import { list, put } from '../data/store'
import type { Calendar } from '../data/types'
import { fmtRelativeDay, fmtTime } from '../lib/dates'
import { actWithUndo } from './eventActions'
import { closeDialog, Dialog, toast } from './overlay'

interface Loaded {
  parsed: ParsedCalendar
  found: FoundCourse[]
  url?: string
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Add a calendar from a link or a file, or manage one that was added before. */
export function CalendarDialog({ calendar }: { calendar?: Calendar }) {
  const [name, setName] = useState(calendar?.name ?? '')
  const [url, setUrl] = useState(calendar?.url ?? '')
  const [loaded, setLoaded] = useState<Loaded>()
  const [skipped, setSkipped] = useState(new Set<string>())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)

  async function load(read: () => Promise<ParsedCalendar>, fallbackName: string, from?: string) {
    setError('')
    setBusy(true)
    try {
      const parsed = await read()
      if (!parsed.events.length) throw new Error('This calendar has no events in it.')
      const { findCourses } = await import('../data/ics')
      setLoaded({ parsed, found: findCourses(parsed.events, list('courses')), url: from })
      setName(n => n || parsed.name || fallbackName)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const readFile = (file?: File) =>
    file &&
    load(async () => {
      const text = await file.text()
      const { parseIcs } = await import('../data/ics')
      try {
        return parseIcs(text)
      } catch {
        throw new Error(`${file.name} isn’t a calendar file. Export your calendar as .ics and choose that file.`)
      }
    }, file.name.replace(/\.ics$/i, ''))

  const readLink = (e: FormEvent) => {
    e.preventDefault()
    void load(() => fetchCalendar(url), 'Calendar', url.trim())
  }

  async function run() {
    if (!loaded) return
    const newCourses = loaded.found.filter(f => !skipped.has(f.code))
    const plan = await applyImport(loaded.parsed, { name, url: loaded.url, calendar, newCourses })
    closeDialog()
    const parts = [`${plan.added} new`, `${plan.updated} changed`, plan.removed.length && `${plan.removed.length} removed`]
    toast(`${name}: ${parts.filter(Boolean).join(', ')}`)
  }

  function saveName() {
    if (calendar && name.trim() && name.trim() !== calendar.name) put('calendars', [{ ...calendar, name: name.trim() }])
    closeDialog()
  }

  const drop = (e: DragEvent) => {
    e.preventDefault()
    void readFile(e.dataTransfer.files[0])
  }
  const toggle = (code: string, on: boolean) => {
    const next = new Set(skipped)
    if (on) next.delete(code)
    else next.add(code)
    setSkipped(next)
  }
  const hidden = calendar ? list('events').filter(e => e.calendarId === calendar.id && e.hidden) : []
  const nameField = (
    <label className="field">
      Name
      <input value={name} onChange={e => setName(e.target.value)} placeholder="Lectures" />
    </label>
  )

  return (
    <Dialog title={calendar ? calendar.name : 'Add a calendar'}>
      <div className="form" onDragOver={e => e.preventDefault()} onDrop={drop}>
        <h2>{calendar ? calendar.name : 'Add a calendar'}</h2>
        {loaded ? (
          <>
            {nameField}
            <p>{plural(loaded.parsed.events.length, 'event')} found.</p>
            {loaded.found.length > 0 && (
              <fieldset className="found">
                <legend>Create these courses and link their events</legend>
                {loaded.found.map(f => (
                  <label key={f.code} className="check">
                    <input type="checkbox" checked={!skipped.has(f.code)} onChange={e => toggle(f.code, e.target.checked)} />
                    <span>{f.name}<small>{f.code}, {plural(f.count, 'event')}</small></span>
                  </label>
                ))}
              </fieldset>
            )}
            <div className="actions">
              <span className="spacer" />
              <button className="btn" onClick={() => setLoaded(undefined)}>Back</button>
              <button className="btn primary" onClick={run}>{calendar ? 'Update' : 'Add calendar'}</button>
            </div>
          </>
        ) : (
          <>
            {calendar && nameField}
            <form className="field" onSubmit={readLink}>
              <label htmlFor="ics-link">Link{calendar ? '' : ', for example the calendar sharing link from Sisu. It updates by itself.'}</label>
              <div className="row nowrap">
                <input id="ics-link" inputMode="url" autoComplete="off" spellCheck={false} required value={url} onChange={e => setUrl(e.target.value)} placeholder="https://" />
                <button className="btn primary" disabled={busy}>{busy ? 'Loading' : calendar ? 'Update now' : 'Load'}</button>
              </div>
            </form>
            <label className="btn file">
              {calendar ? 'Update from an .ics file' : 'Choose an .ics file instead'}
              <input type="file" accept=".ics,text/calendar" onChange={e => {
                void readFile(e.target.files?.[0])
                e.target.value = ''
              }} />
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            {calendar && <p className="empty">Last updated {fmtRelativeDay(calendar.importedAt).toLowerCase()} at {fmtTime(calendar.importedAt)}.</p>}
            {hidden.length > 0 && (
              <button className="btn" onClick={() => {
                closeDialog()
                put('events', hidden.map(e => ({ ...e, hidden: undefined })))
              }}>Show {plural(hidden.length, 'hidden event')} again</button>
            )}
            {calendar && (removing ? (
              <div className="actions">
                <p>Remove this calendar and its events? Events with notes stay.</p>
                <button className="btn" onClick={() => setRemoving(false)}>Keep</button>
                <button className="btn danger" onClick={() => {
                  closeDialog()
                  actWithUndo(`${calendar.name} removed`, () => removeCalendar(calendar.id))
                }}>Remove calendar</button>
              </div>
            ) : (
              <div className="actions">
                <button className="btn danger" onClick={() => setRemoving(true)}>Remove</button>
                <span className="spacer" />
                <button className="btn primary" onClick={saveName}>Done</button>
              </div>
            ))}
          </>
        )}
      </div>
    </Dialog>
  )
}
