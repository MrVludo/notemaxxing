import { useState } from 'react'
import { signOut, syncNow, syncState, type SyncState } from '../data/sync'
import { fmtTime } from '../lib/dates'
import { navigate } from '../lib/router'
import { shell } from '../lib/shell'
import { toast } from './overlay'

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

const canSignIn = (state: SyncState) => state === 'off' || state === 'signed-out'

/** How the sync is doing. Signs in, or leads to the account. */
export function SyncButton() {
  const { state } = syncState.use()
  return <button className="nav-item small sync" data-state={state} onClick={canSignIn(state) ? signIn : () => navigate('/settings')}>{LABELS[state]}</button>
}

export function AccountSettings() {
  const { state, email, at } = syncState.use()
  const [leaving, setLeaving] = useState(false)
  if (canSignIn(state)) return (
    <section>
      <h2>Account</h2>
      <p>With an account, your notes and calendar are the same on all your devices.</p>
      <div className="actions"><button className="btn primary" onClick={signIn}>Sign in with Google</button></div>
    </section>
  )
  return (
    <section>
      <h2>Account</h2>
      {state === 'other-account' ? (
        <p>The notes on this device belong to {email}, but another account is signed in. Nothing is synced until you sign in with {email}.</p>
      ) : (
        <p>{email}<br />{LABELS[state]}{state === 'done' && at && ` at ${fmtTime(at)}`}. Everything also works without a connection.</p>
      )}
      {leaving ? (
        <div className="actions">
          <p>Sign out? Your notes are removed from this device and stay in your account.</p>
          <button className="btn" onClick={() => setLeaving(false)}>Stay</button>
          <button className="btn danger" onClick={() => {
            setLeaving(false)
            void signOut()
          }}>Sign out</button>
        </div>
      ) : (
        <div className="actions">
          {state === 'other-account'
            ? <button className="btn primary" onClick={signIn}>Sign in</button>
            : <>
                <button className="btn" onClick={() => void syncNow()}>Sync now</button>
                <button className="btn danger" onClick={() => setLeaving(true)}>Sign out</button>
              </>}
        </div>
      )}
    </section>
  )
}
