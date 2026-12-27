import { exportAll, importAll } from '../data/store'
import { toDateInput } from '../lib/dates'
import { shell } from '../lib/shell'
import { setTheme, theme, type Theme } from '../lib/theme'
import { AccountSettings } from '../ui/Account'
import { ReminderSettings } from '../ui/ReminderSettings'
import { Back } from '../ui/Tabs'
import { toast } from '../ui/overlay'

const THEMES: { id: Theme; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
]

export function SettingsPage() {
  const chosen = theme.use()
  return (
    <div className="page-scroll settings">
      <header>
        <div className="only-narrow"><Back from="course" /></div>
        <h1>Settings</h1>
      </header>
      <section>
        <h2>Theme</h2>
        <div className="segments" role="group" aria-label="Theme">
          {THEMES.map(t => <button key={t.id} aria-pressed={chosen === t.id} onClick={() => setTheme(t.id)}>{t.label}</button>)}
        </div>
      </section>
      <ReminderSettings />
      <AccountSettings />
      <DataSettings />
    </div>
  )
}

async function backup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(await exportAll())], { type: 'application/json' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: `notemaxxing-${toDateInput(Date.now())}.json` })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

async function restore(file?: File) {
  if (!file) return
  try {
    await importAll(JSON.parse(await file.text()))
    toast('Backup restored')
  } catch {
    toast(`${file.name} isn’t a Notemaxxing backup`)
  }
}

function DataSettings() {
  return (
    <section>
      <h2>Your data</h2>
      <p>{shell ? 'A backup is one file with everything in it. To make one, open the site in a browser.' : 'A backup is one file with everything in it.'}</p>
      <div className="actions">
        {/* The window of the Android app can't save files. */}
        {!shell && <button className="btn" onClick={backup}>Back up</button>}
        <label className="btn file">
          Restore
          <input type="file" accept=".json,application/json" onChange={e => {
            void restore(e.target.files?.[0])
            e.target.value = ''
          }} />
        </label>
      </div>
      <a className="more-toggle" href="/privacy">What is stored about you</a>
    </section>
  )
}
