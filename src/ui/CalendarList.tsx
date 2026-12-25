import { put, useTable } from '../data/store'
import { Icon } from './Icon'
import { dialog } from './overlay'

/** Added calendars, each with a switch to hide it. */
export function CalendarList() {
  const calendars = useTable('calendars')
  return (
    <section>
      <div className="nav-head">
        <span>Calendars</span>
        <button className="icon-btn" onClick={() => dialog.set({ type: 'calendar' })} aria-label="Add a calendar" title="Add a calendar"><Icon name="plus" /></button>
      </div>
      {calendars.map(c => (
        <div key={c.id} className="nav-item cal-item">
          <input type="checkbox" checked={!c.hidden} aria-label={`Show ${c.name}`} onChange={e => put('calendars', [{ ...c, hidden: !e.target.checked }])} />
          <button onClick={() => dialog.set({ type: 'calendar', calendar: c })} title="Settings"><span>{c.name}</span></button>
        </div>
      ))}
      {!calendars.length && (
        <button className="nav-item small" onClick={() => dialog.set({ type: 'calendar' })}>Add your lectures</button>
      )}
    </section>
  )
}
