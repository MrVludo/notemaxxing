import '@fontsource-variable/onest'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { keepFresh } from './data/sections'
import { openStore } from './data/store'
import { startSync } from './data/sync'
import { watchZone } from './data/zone'
import { preloadEditor } from './editor/NoteEditor'
import './styles.css'
import { navigate } from './lib/router'
import { shell } from './lib/shell'
import './lib/theme'
import { toast } from './ui/overlay'

const root = createRoot(document.getElementById('root')!)

openStore(e => {
  console.error(e)
  toast('Couldn’t save the last change. Check that the device has free space.')
}).then(
  () => {
    root.render(<App />)
    preloadEditor()
    watchZone()
    if (shell) void import('./data/phone').then(p => p.startPhone())
    // Other devices may already have updated the calendars.
    void startSync().then(keepFresh)
    // Ask the browser not to clear the data when the device runs low on space.
    void navigator.storage?.persist?.()
    // A reminder was pressed while the app was open.
    navigator.serviceWorker?.addEventListener('message', ({ data }) => data?.open && navigate(data.open))
  },
  e => {
    console.error(e)
    root.render(<p className="empty">Storage is unavailable, so notes can’t be saved. Private browsing windows can cause this.</p>)
  },
)
