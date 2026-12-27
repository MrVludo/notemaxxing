import { useEffect, useState } from 'react'
import { checkDevice, deviceState, reminderSettings, sendTest, setDefaults, turnOff, turnOn } from '../data/reminders'
import { syncNow, syncState } from '../data/sync'
import { choices, type Group } from '../lib/reminders'
import { shell } from '../lib/shell'
import { signIn } from './Account'
import { Dialog } from './overlay'

const GROUPS: { id: Group; label: string }[] = [
  { id: 'class', label: 'Classes' },
  { id: 'exam', label: 'Exams' },
  { id: 'deadline', label: 'Deadlines' },
  { id: 'event', label: 'Other events' },
  { id: 'allDay', label: 'All-day events' },
]

export function RemindersDialog() {
  const settings = reminderSettings.use()

  function change(group: Group, i: number, value: string) {
    const times = settings[group].filter((_, n) => n !== i)
    if (value) times.splice(i, 0, Number(value))
    setDefaults({ [group]: [...new Set(times)].sort((a, b) => b - a) })
    void syncNow()
  }

  return (
    <Dialog title="Reminders">
      <div className="form">
        <h2>Reminders</h2>
        <ThisDevice />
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
        <p className="hint">A single event can have its own time: press it in the calendar.</p>
      </div>
    </Dialog>
  )
}

function ThisDevice() {
  const state = deviceState.use()
  const sync = syncState.use().state
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const signedOut = sync === 'off' || sync === 'signed-out'
  // The permission may have been changed in the settings of the phone meanwhile.
  useEffect(() => void checkDevice(!signedOut), [signedOut])
  const run = (job: () => Promise<unknown>, done = '') => async () => {
    setBusy(true)
    setMessage('')
    try {
      await job()
      setMessage(done)
    } catch (e) {
      console.error(e)
      setMessage(navigator.onLine ? 'That didn’t work. Try again.' : 'Connect to the internet first.')
    }
    setBusy(false)
  }

  if (signedOut && !shell) return (
    <div className="actions">
      <p>Reminders come from your account, so they work even when the app is closed.</p>
      <button className="btn primary" onClick={signIn}>Sign in</button>
    </div>
  )
  if (state === 'unsupported') return <p>This browser can’t get reminders. On a phone, open the app in Chrome or install it.</p>
  if (state === 'blocked') return <p>Notifications from this app are blocked. Allow them in the settings of the browser or the phone, then open the app again.</p>
  return (
    <div className="actions">
      <p role="status">{message || (state === 'on' ? 'On for this device.' : 'Off for this device.')}</p>
      {state === 'on' ? (
        <>
          <button className="btn" disabled={busy} onClick={run(sendTest, shell ? 'It comes in a few seconds, also if you close the app.' : 'Sent. If nothing appears, allow notifications for this browser in the settings of the phone or computer.')}>Send a test</button>
          <button className="btn" disabled={busy} onClick={run(turnOff)}>Turn off</button>
        </>
      ) : (
        <button className="btn primary" disabled={busy} onClick={run(turnOn)}>Turn on for this device</button>
      )}
    </div>
  )
}
