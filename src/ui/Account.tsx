import { useState } from 'react'
import { signOut, syncNow, syncState, type SyncState } from '../data/sync'
import { fmtTime } from '../lib/dates'
import { shell } from '../lib/shell'
import { closeDialog, dialog, Dialog, toast } from './overlay'

const LABELS: Record<SyncState, string> = {
  off: 'Sign in to sync',
  working: 'Syncing',
  done: 'Synced',
  offline: 'Offline, will sync later',
  'signed-out': 'Sign in again to sync',
  'other-account': 'Other account signed in',
  failed: 'Sync isn’t working',
}

export const signIn = () => {
  if (!navigator.onLine) toast('Connect to the internet to sign in.')
  else if (shell) void import('../data/phone').then(p => p.signIn())
  else location.assign('/api/login')
}

export function AccountButton() {
  const { state } = syncState.use()
  const run = state === 'off' || state === 'signed-out' ? signIn : () => dialog.set({ type: 'account' })
  return <button className="nav-item small sync" data-state={state} onClick={run}>{LABELS[state]}</button>
}

export function AccountDialog() {
  const { state, email, at } = syncState.use()
  const [leaving, setLeaving] = useState(false)
  return (
    <Dialog title="Account">
      <div className="form">
        <h2>{email}</h2>
        {state === 'other-account' ? (
          <p>The notes on this device belong to {email}, but another account is signed in. Nothing is synced until you sign in with {email}.</p>
        ) : (
          <p>{LABELS[state]}{state === 'done' && at && ` at ${fmtTime(at)}`}. Everything also works without a connection.</p>
        )}
        <a className="more-toggle" href="/privacy">What is stored about you</a>
        {leaving ? (
          <div className="actions">
            <p>Sign out? Your notes are removed from this device and stay in your account.</p>
            <button className="btn" onClick={() => setLeaving(false)}>Stay</button>
            <button className="btn danger" onClick={() => {
              closeDialog()
              void signOut()
            }}>Sign out</button>
          </div>
        ) : (
          <div className="actions">
            {state !== 'other-account' && <button className="btn danger" onClick={() => setLeaving(true)}>Sign out</button>}
            <span className="spacer" />
            {state === 'other-account'
              ? <button className="btn primary" onClick={signIn}>Sign in</button>
              : <button className="btn" onClick={() => void syncNow()}>Sync now</button>}
          </div>
        )}
      </div>
    </Dialog>
  )
}
