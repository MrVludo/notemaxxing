import { addDays, startOfDay } from '../lib/dates'
import { DEFAULTS, planReminders, type Defaults } from '../lib/reminders'
import { shell } from '../lib/shell'
import { createValue } from '../lib/value'
import { list } from './store'

/*
 * This device works out when to remind and gives the list to the server, which sends the
 * notifications. That way they arrive with the app closed. In the Android app the phone does
 * it by itself, see phone.ts.
 */
const phone = () => import('./phone')

const DAYS_AHEAD = 60

/* ---------- default times, the same on every device ---------- */

interface Settings extends Defaults {
  updatedAt: number
}
const SETTINGS = 'reminders'
const SENT = 'reminders-sent'

export const reminderSettings = createValue<Settings>({ ...DEFAULTS, updatedAt: 0, ...JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') })

function store(next: Settings) {
  localStorage.setItem(SETTINGS, JSON.stringify(next))
  reminderSettings.set(next)
  if (shell) void phone().then(p => p.refresh())
}
export const setDefaults = (change: Partial<Defaults>) => store({ ...reminderSettings.get(), ...change, updatedAt: Date.now() })

/** What the server has; the later change wins. */
export function takeSettings(theirs: Settings | null | undefined) {
  if (theirs && theirs.updatedAt > reminderSettings.get().updatedAt) store({ ...DEFAULTS, ...theirs })
}

/** The reminders from today on. */
export function upcoming() {
  const today = startOfDay(Date.now())
  const hidden = new Set(list('calendars').filter(c => c.hidden).map(c => c.id))
  return planReminders(list('events'), hidden, reminderSettings.get(), today, addDays(today, DAYS_AHEAD))
}

/** Called when everything is synced. Sends nothing if the list is the same as the last time. */
export async function sendReminders(call: (path: string, init: RequestInit) => Promise<Response>, account: { id: string; seq: number }) {
  const body = JSON.stringify({ settings: reminderSettings.get(), items: upcoming() })
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(account.id + body)))
  const mark = btoa(String.fromCharCode(...digest))
  if (localStorage.getItem(SENT) === mark) return
  const res = await call(`/api/reminders?since=${account.seq}`, { method: 'POST', body })
  if (res.ok) localStorage.setItem(SENT, mark)
}

/* ---------- notifications on this device ---------- */

export type DeviceState = 'unsupported' | 'blocked' | 'off' | 'on'
export const deviceState = createValue<DeviceState>('off')

const registration = async () => ('PushManager' in window && 'Notification' in window ? navigator.serviceWorker?.getRegistration() : undefined)

const post = async (path: string, method: string, body?: string) => {
  const res = await fetch(path, { method, body })
  if (!res.ok) throw new Error(await res.text())
  return res
}

/** Also tells the server again, in case the browser got a new address or the user signed in anew. */
export async function checkDevice(signedIn: boolean) {
  if (shell) return (await phone()).refresh()
  const r = await registration()
  if (!r) return deviceState.set('unsupported')
  const s = Notification.permission === 'granted' ? await r.pushManager.getSubscription() : null
  deviceState.set(Notification.permission === 'denied' ? 'blocked' : s && signedIn ? 'on' : 'off')
  if (s && signedIn) await post('/api/devices', 'POST', JSON.stringify(s)).catch(console.error)
}

/** Must be called from a press of a button, or the browser does not ask. */
export async function turnOn() {
  if (shell) return (await phone()).turnOn()
  if ((await Notification.requestPermission()) !== 'granted') return checkDevice(true)
  const r = (await registration())!
  const key = await (await post('/api/devices/key', 'GET')).text()
  const s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  await post('/api/devices', 'POST', JSON.stringify(s))
  deviceState.set('on')
}

export async function turnOff() {
  if (shell) return (await phone()).turnOff()
  const s = await (await registration())?.pushManager.getSubscription()
  if (s) {
    await post('/api/devices', 'DELETE', s.endpoint).catch(console.error) // the push service will tell the server anyway
    await s.unsubscribe()
  }
  await checkDevice(false)
}

export const sendTest = async () => (shell ? (await phone()).sendTest() : post('/api/reminders/test', 'POST'))

/** When signing out. The server forgets the device together with the session. */
export async function forgetReminders() {
  localStorage.removeItem(SETTINGS)
  localStorage.removeItem(SENT)
  await (await registration())?.pushManager.getSubscription().then(s => s?.unsubscribe())
}
