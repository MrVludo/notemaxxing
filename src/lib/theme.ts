import { shell } from './shell'
import { createValue } from './value'

export type Theme = 'system' | 'light' | 'dark'

declare global {
  /** Puts the chosen theme on the page and tells if it is dark. In index.html, to run before the first paint. */
  function showTheme(): boolean
}

const KEY = 'theme'
const read = () => (localStorage.getItem(KEY) ?? 'system') as Theme

/**
 * The clock of the phone lies on the app and must suit its theme. In an older Android the app
 * begins below the clock, which then keeps the theme of the phone; see SystemBars.java in Capacitor.
 */
const UNDER_CLOCK = Number(/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1]) >= 140

/** Of this device only. */
export const theme = createValue(read())

function show() {
  theme.set(read())
  const style = showTheme() ? 'DARK' : 'LIGHT'
  if (UNDER_CLOCK) void shell?.SystemBars?.setStyle({ style })
}

export function setTheme(next: Theme) {
  if (next === 'system') localStorage.removeItem(KEY)
  else localStorage.setItem(KEY, next)
  show()
}

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', show)
addEventListener('storage', e => e.key === KEY && show()) // changed in another tab
show()
