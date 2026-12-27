import type { LocalNotificationSchema } from '@capacitor/local-notifications'
import { markColors } from '../lib/color'
import { addDays } from '../lib/dates'
import { reminderText } from '../lib/reminders'
import { navigate } from '../lib/router'
import { shell } from '../lib/shell'
import { closeDialog, dialog } from '../ui/overlay'
import { deviceState, upcoming } from './reminders'
import { eventColor, eventPath, shortTitle } from './actions'
import { get, list, onChange } from './store'
import { finishLogin } from './sync'

/*
 * Only in the Android app. Reminders are set as alarms in the phone itself, so they come
 * without the internet and with the app closed. The server is not needed for them.
 */

const { App, Browser, LocalNotifications, Widget } = shell!

const OFF = 'phone-reminders-off'
const ASKED = 'phone-reminders-asked'
const SECRET = 'login-secret'
const CHANNEL = 'reminders'
const MOST = 200 // Android lets an app have 500 alarms
const TEST = 1

/** A number made of everything in the notification: if anything changes, it is another one. */
function numberOf(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 1
}

function plan(): LocalNotificationSchema[] {
  const now = Date.now()
  return upcoming().filter(r => r.at > now).slice(0, MOST).map(r => {
    const body = [reminderText(r, r.at), r.place].filter(Boolean).join(', ')
    const path = `/event/${encodeURIComponent(r.id)}`
    return {
      id: numberOf(JSON.stringify([path, r.at, r.title, body])), title: r.title, body, channelId: CHANNEL,
      schedule: { at: new Date(r.at), allowWhileIdle: true }, extra: { path },
    }
  })
}

/** Asks for permission once, when there is something to remind of. */
async function allowed(wanted: boolean) {
  let { display } = await LocalNotifications.checkPermissions()
  if (wanted && display.startsWith('prompt') && !localStorage.getItem(ASKED)) {
    localStorage.setItem(ASKED, '1')
    display = (await LocalNotifications.requestPermissions()).display
  }
  deviceState.set(display === 'denied' ? 'blocked' : display === 'granted' && !localStorage.getItem(OFF) ? 'on' : 'off')
  return deviceState.get() === 'on'
}

let first = true
async function setAlarms() {
  let wanted = plan()
  if (!(await allowed(wanted.length > 0))) wanted = []
  const { notifications } = await LocalNotifications.getPending()
  const set = notifications.filter(n => new Date(n.schedule?.at ?? 0).getTime() > Date.now())
  const ids = new Set(wanted.map(n => n.id))
  // The test is not in the calendar: closing the app must not cancel it.
  const gone = set.filter(n => !ids.has(n.id) && n.id !== TEST).map(({ id }) => ({ id }))
  if (gone.length) await LocalNotifications.cancel({ notifications: gone })
  // All of them when the app starts: the phone may have dropped its alarms.
  const known = new Set(first ? [] : set.map(n => n.id))
  const fresh = wanted.filter(n => !known.has(n.id))
  if (fresh.length) await LocalNotifications.schedule({ notifications: fresh })
  first = false
}

const WIDGET_DAYS = 14
const WIDGET_MOST = 60
let shown = ''

/** Leaves the next two weeks to the widget, which draws itself from them; see WidgetProvider.java. */
async function setWidget() {
  const now = Date.now()
  const hidden = new Set(list('calendars').filter(c => c.hidden).map(c => c.id))
  const items = list('events')
    .filter(e => Math.max(e.end, e.start) > now && e.start < addDays(now, WIDGET_DAYS))
    .filter(e => !e.hidden && !e.cancelled && !e.done && !(e.calendarId && hidden.has(e.calendarId)))
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .slice(0, WIDGET_MOST)
    .map(e => ({
      title: shortTitle(e, get('courses', e.courseId)), place: e.location.split(',')[0].trim(), path: eventPath(e),
      start: e.start, until: Math.max(e.end, e.start), allDay: e.allDay, due: e.kind === 'deadline',
      ...markColors(eventColor(e), e.kind === 'deadline' || e.kind === 'exam'),
    }))
  const text = JSON.stringify(items)
  if (text === shown) return
  await Widget?.show({ items: text })
  shown = text
}

let job = Promise.resolve()
/** Brings the alarms and the widget in line with the calendar. */
export const refresh = () => (job = job.then(setAlarms).catch(console.error).then(setWidget).catch(console.error))

export async function turnOn() {
  localStorage.removeItem(OFF)
  await LocalNotifications.requestPermissions()
  await refresh()
}

export async function turnOff() {
  localStorage.setItem(OFF, '1')
  await refresh()
}

export const sendTest = () => LocalNotifications.schedule({ notifications: [{
  id: TEST, title: 'Reminders work on this phone', body: 'They arrive like this, also without the internet.', channelId: CHANNEL,
  schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true }, extra: { path: '/' },
}] })

/* ---------- signing in: Google allows it only in a real browser ---------- */

const hex = (bytes: Uint8Array) => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')

export async function signIn() {
  const secret = hex(crypto.getRandomValues(new Uint8Array(32)))
  localStorage.setItem(SECRET, secret) // the phone may close the app meanwhile
  const challenge = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))))
  await Browser.open({ url: `${location.origin}/api/login?app=${challenge}` })
}

/** Back from the browser through notemaxxing://login?code=…, or from the widget: notemaxxing://open?path=… */
async function arrive(url: string) {
  const path = url.startsWith('notemaxxing://open?') && new URL(url).searchParams.get('path')
  if (path) {
    closeDialog()
    return navigate(/^\/(event\/[^/]+)?$/.test(path) ? path : '/')
  }
  void Browser.close()
  const secret = localStorage.getItem(SECRET)
  if (!secret) return
  localStorage.removeItem(SECRET)
  const code = new URL(url).searchParams.get('code')
  const res = code ? await fetch('/api/enter', { method: 'POST', body: JSON.stringify({ code, secret }) }).catch(() => null) : null
  await finishLogin(res?.ok ? await res.text() : 'failed')
}

/* ---------- start ---------- */

export function startPhone() {
  void App.addListener('backButton', ({ canGoBack }) => {
    if (dialog.get()) closeDialog()
    else if (canGoBack) history.back()
    else void App.minimizeApp()
  })
  // Also if the address started the app: it is kept until someone listens.
  void App.addListener('appUrlOpen', ({ url }) => void arrive(url))
  void LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => navigate(notification.extra.path))
  void LocalNotifications.createChannel({ id: CHANNEL, name: 'Reminders', importance: 4, vibration: true })

  let timer = 0
  onChange(() => {
    clearTimeout(timer)
    timer = window.setTimeout(refresh, 500)
  })
  document.addEventListener('visibilitychange', refresh)
  void refresh()
}
