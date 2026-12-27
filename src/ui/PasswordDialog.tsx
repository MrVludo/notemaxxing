import { useState } from 'react'
import { signedIn } from '../data/sync'
import { closeDialog, Dialog, toast } from './overlay'

/** Google knows the person, but this app does not yet. */
export function PasswordDialog() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const password = String(new FormData(e.currentTarget).get('password'))
    setBusy(true)
    const res = await fetch('/api/signup', { method: 'POST', body: password }).catch(() => null)
    setBusy(false)
    if (!res?.ok) return setError(res ? await res.text() : 'Connect to the internet first.')
    closeDialog()
    toast('Signed in')
    void signedIn()
  }

  return (
    <Dialog title="New account">
      <form className="form" onSubmit={submit}>
        <h2>New account</h2>
        <p>For now a new account needs a password. Ask the person who told you about the app.</p>
        <label className="field">
          Password
          <input name="password" type="password" autoComplete="off" required autoFocus />
        </label>
        <p role="alert">{error}</p>
        <a className="more-toggle" href="/privacy">What is stored about you</a>
        <div className="actions">
          <span className="spacer" />
          <button type="button" className="btn" onClick={closeDialog}>Cancel</button>
          <button className="btn primary" disabled={busy}>Sign in</button>
        </div>
      </form>
    </Dialog>
  )
}
