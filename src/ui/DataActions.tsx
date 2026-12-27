import { exportAll, importAll } from '../data/store'
import { toDateInput } from '../lib/dates'
import { shell } from '../lib/shell'
import { AccountButton } from './Account'
import { dialog, toast } from './overlay'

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

export function DataActions() {
  return (
    <div className="data-actions">
      <AccountButton />
      <button className="nav-item small" onClick={() => dialog.set({ type: 'reminders' })}>Reminders</button>
      {/* The window of the Android app can't save files. */}
      {!shell && <button className="nav-item small" onClick={backup}>Back up</button>}
      <label className="nav-item small file">
        Restore
        <input type="file" accept=".json,application/json" onChange={e => {
          restore(e.target.files?.[0])
          e.target.value = ''
        }} />
      </label>
    </div>
  )
}
