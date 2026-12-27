import { useEffect, useState } from 'react'
import { checkDevice, deviceState, reminderSettings, sendTest, setDefaults, turnOff, turnOn } from '../data/reminders'
import { syncNow, syncState } from '../data/sync'
import { choices, type Group } from '../lib/reminders'
import { shell } from '../lib/shell'

const GROUPS: { id: Group; label: string }[] = [
  { id: 'class', label: 'Classes' },
  { id: 'exam', label: 'Exams' },
  { id: 'deadline', label: 'Deadlines' },
  { id: 'event', label: 'Other events' },
  { id: 'allDay', label: 'All-day events' },
]

export function ReminderSettings() {
  const state = deviceState.use()
  const sync = syncState.use().state
  const [message, setMessage] = useState('')
  /** Where the switch was moved, until the device has followed. */
  const [wanted, setWanted] = useState<boolean>()
  const signedOut = sync === 'off' || sync === 'signed-out'
  // The permission may have been changed in the settings of the phone meanwhile.
  useEffect(() => void checkDevice(!signedOut), [signedOut])

  async function run(job: () => Promise<unknown>, done = '') {
    setMessage('')
    try {
      await job()
      setMessage(done)
    } catch (e) {
      console.error(e)
      setMessage(navigator.onLine ? 'That didn’t work. Try again.' : 'Connect to the internet first.')
    }
  }
  async function turn(on: boolean) {
    setWanted(on)
    await run(on ? turnOn : turnOff)
    setWanted(undefined)
  }

  const missing =
    signedOut && !shell ? 'Sign in to get reminders. They come from your account, so they work even when the app is closed.'
    : state === 'unsupported' ? 'This browser can’t get reminders. On a phone, open the app in Chrome or install it.'
    : state === 'blocked' ? 'Notifications from this app are blocked. Allow them in the settings of the browser or the phone, then open the app again.'
    : ''
  return (
    <section>
      <h2>Reminders</h2>
      {missing ? <p>{missing}</p> : (
        <label className="switch-row">
          On this device
          <input type="checkbox" role="switch" disabled={wanted !== undefined} checked={wanted ?? state === 'on'} onChange={e => void turn(e.target.checked)} />
        </label>
      )}
      {!missing && state === 'on' && (
        <>
          <Times />
          <p className="hint">A single event can have its own time: press it in the calendar.</p>
          <div className="actions">
            <button className="btn" onClick={() => void run(sendTest, shell ? 'It comes in a few seconds, also if you close the app.' : 'Sent. If nothing appears, allow notifications for this browser in the settings of the phone or computer.')}>Send a test</button>
          </div>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  )
}

/** When to remind of each kind of event; the same on every device. */
function Times() {
  const settings = reminderSettings.use()
  function change(group: Group, i: number, value: string) {
    const times = settings[group].filter((_, n) => n !== i)
    if (value) times.splice(i, 0, Number(value))
    setDefaults({ [group]: [...new Set(times)].sort((a, b) => b - a) })
    void syncNow()
  }
  return (
    <div className="remind-times">
      {GROUPS.map(({ id, label }) => (
        <div key={id} className="field" role="group" aria-label={label}>
          {label}
          <div className="row nowrap">
            {[0, 1].map(i => (i === 0 || settings[id].length > 0) && (
              <select key={i} aria-label={i ? 'Second reminder' : 'First reminder'} value={settings[id][i] ?? ''} onChange={e => change(id, i, e.target.value)}>
                <option value="">{i ? 'No second one' : 'None'}</option>
                {[...choices(id === 'allDay')].map(([m, text]) => <option key={m} value={m}>{text}</option>)}
              </select>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
