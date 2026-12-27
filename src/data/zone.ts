import { dialog } from '../ui/overlay'
import { flush } from './store'

const zone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone

/**
 * After a flight every time on the screen has to be worked out again. Loading the page anew does
 * that in one go. It waits while a window is open or something is being typed.
 */
export function watchZone() {
  const first = zone()
  const check = () => {
    if (document.visibilityState !== 'visible' || zone() === first) return
    if (dialog.get() || document.activeElement?.matches('input, textarea, [contenteditable]')) return
    void flush().then(() => location.reload())
  }
  document.addEventListener('visibilitychange', check)
  setInterval(check, 60_000)
}
