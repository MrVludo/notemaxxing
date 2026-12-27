import { dialog, toast } from '../ui/overlay'
import { createValue } from '../lib/value'
import { noteCourse, noteTitle } from './actions'
import { checkDevice, forgetReminders, sendReminders, takeSettings } from './reminders'
import { docText, findDuplicates, keepLocal, mergeBody, relink } from './merge'
import {
  accept, changeBody, eraseAll, flush, get, list, onLocalChange, put, raw, readBody, remove, showBody, unsentBodyIds, unsentRows, type Body,
} from './store'
import type { CalEvent, TableName, Tables } from './types'

/*
 * Pull what other devices wrote, settle conflicts here, then push what changed here.
 * The server refuses a push if something new came in between; then it starts over.
 */

type Change = { t: TableName; d: Tables[TableName] } | { t: 'bodies'; d: Body }

/** The account this device belongs to, and the number of the last change it has seen. */
interface Account {
  id: string
  email: string
  seq: number
}
const KEY = 'account'
const account = (): Account | null => JSON.parse(localStorage.getItem(KEY) ?? 'null')
const remember = (a: Account) => localStorage.setItem(KEY, JSON.stringify(a))

export type SyncState = 'off' | 'working' | 'done' | 'offline' | 'signed-out' | 'other-account' | 'failed'
export const syncState = createValue<{ state: SyncState; email?: string; at?: number }>({ state: 'off' })
const show = (state: SyncState) => syncState.set({ ...syncState.get(), state, email: account()?.email, ...(state === 'done' && { at: Date.now() }) })

const PUSH_CHARS = 400_000
const PUSH_ROWS = 500
// Notes go before events: a deleted event must not arrive before the note that was detached from it.
const ORDER: TableName[] = ['notes', 'calendars', 'courses', 'events']

class Stop extends Error {
  constructor(readonly state: SyncState) {
    super(state)
  }
}

async function call(path: string, init?: RequestInit) {
  let res: Response
  try {
    res = await fetch(path, { ...init, signal: AbortSignal.timeout(30_000) })
  } catch {
    throw new Stop('offline')
  }
  if (res.status === 401) throw new Stop('signed-out')
  if (!res.ok && res.status !== 409) throw new Stop('failed')
  return res
}

async function pull(first: boolean) {
  for (let more = true; more; ) {
    const known = account()
    const res = await (await call(`/api/sync?since=${known?.seq ?? 0}`)).json() as { user: { id: string; email: string }; seq: number; more: boolean; rows: Change[]; reminders?: Parameters<typeof takeSettings>[0] }
    if (known && known.id !== res.user.id) throw new Stop('other-account')
    takeSettings(res.reminders)
    await flush()
    await apply(res.rows)
    remember({ ...res.user, seq: res.seq })
    more = res.more
  }
  if (first) mergeDuplicates()
  restoreLectures()
}

async function apply(changes: Change[]) {
  for (const t of ORDER) {
    const rows = changes.filter(c => c.t === t).map(c => c.d as Tables[typeof t])
    accept(t, rows
      .filter(r => !keepLocal(raw(t, r.id), r))
      // Never older than what it replaces, so that other tabs take it too.
      .map(r => ({ ...r, updatedAt: Math.max(r.updatedAt, raw(t, r.id)?.updatedAt ?? 0) })))
  }
  for (const c of changes) {
    if (c.t !== 'bodies') continue
    let spare: Body | undefined
    await changeBody(c.d.id, local => {
      const merged = mergeBody(local, c.d)
      spare = merged.spare
      return merged.keep
    })
    showBody(c.d.id)
    if (spare) await keepSpare(spare)
  }
}

/** The version of a note that lost becomes a note of its own, in the same course. */
async function keepSpare({ id, doc }: Body) {
  const note = get('notes', id)
  const copy = crypto.randomUUID()
  await changeBody(copy, () => ({ id: copy, doc, updatedAt: Date.now(), dirty: 1 }))
  put('notes', [{
    id: copy, title: `${note ? noteTitle(note) : 'Note'} (other version)`, courseId: note ? noteCourse(note) : null,
    eventId: null, text: docText(doc), createdAt: Date.now(),
  }])
  toast('A note was edited on two devices. Both versions are kept.')
}

function mergeDuplicates() {
  const into = findDuplicates(list('courses'), list('calendars'))
  if (!into.size) return
  put('events', relink(list('events'), into))
  put('notes', relink(list('notes'), into))
  put('courses', list('courses').flatMap(c => {
    const twins = list('courses').filter(o => into.get(o.id) === c.id)
    return twins.length ? [{ ...c, rules: [...new Set([...c.rules, ...twins.flatMap(o => o.rules)])] }] : []
  }))
  const gone = [...into.keys()]
  remove('courses', gone)
  remove('calendars', gone)
}

/** A lecture dropped on one device may have got notes on another. Then it stays, marked as cancelled. */
function restoreLectures() {
  put('events', list('notes').flatMap(n => {
    const event: CalEvent | undefined = n.eventId && n.text.trim() ? raw('events', n.eventId) : undefined
    return event?.deleted ? [{ ...event, deleted: undefined, cancelled: true }] : []
  }))
}

/** False if the server has something newer that must be pulled first. */
async function push(): Promise<boolean> {
  const changes: Change[] = ORDER.flatMap(t => unsentRows(t).map(d => ({ t, d })))
  for (const id of await unsentBodyIds()) {
    const d = await readBody(id)
    if (d) changes.push({ t: 'bodies', d })
  }
  for (let from = 0; from < changes.length; ) {
    const parts: string[] = []
    let size = 0
    while (from + parts.length < changes.length && parts.length < PUSH_ROWS) {
      const { t, d } = changes[from + parts.length]
      const part = JSON.stringify({ t, d: { ...d, dirty: undefined } })
      if (parts.length && size + part.length > PUSH_CHARS) break
      parts.push(part)
      size += part.length
    }
    const known = account()!
    const res = await call(`/api/sync?since=${known.seq}`, { method: 'POST', body: `[${parts.join(',')}]` })
    if (res.status === 409) return false
    remember({ ...known, seq: (await res.json() as { seq: number }).seq })
    await markSent(changes.slice(from, from + parts.length))
    from += parts.length
  }
  return true
}

/** Anything edited again while it was on its way stays marked for the next round. */
async function markSent(sent: Change[]) {
  for (const t of ORDER) {
    const rows = sent.filter(c => c.t === t).map(c => c.d as Tables[typeof t])
    accept(t, rows.filter(r => raw(t, r.id) === r).map(r => ({ ...r, dirty: undefined })))
  }
  for (const { t, d } of sent) {
    if (t === 'bodies') await changeBody(d.id, now => (now?.updatedAt === d.updatedAt ? { ...now, dirty: undefined } : undefined))
  }
}

async function run(signIn: boolean) {
  if (!signIn && !account()) return
  if (syncState.get().state !== 'done') show('working')
  try {
    do await pull(!account())
    while (!(await push()))
    show('done')
    await sendReminders(call, account()!).catch(console.error) // tried again after the next sync
  } catch (e) {
    if (!(e instanceof Stop)) console.error(e)
    show(e instanceof Stop ? e.state : 'failed')
  }
}

let running: Promise<void> | undefined
let again = false

/** One at a time, also across tabs. */
export function syncNow(signIn = false): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = navigator.locks.request('sync', () => run(signIn)).finally(() => {
    running = undefined
    if (!again) return
    again = false
    void syncNow()
  })
  return running
}

const LOGIN_MESSAGES: Record<string, string> = {
  failed: 'Signing in didn’t work. Try again.',
  denied: 'New accounts can’t be made at the moment.',
  setup: 'Signing in isn’t set up here yet. Everything stays on this device.',
}

export function startSync() {
  let timer = 0
  onLocalChange(() => {
    clearTimeout(timer)
    timer = window.setTimeout(syncNow, 1500)
  })
  const visible = () => document.visibilityState === 'visible'
  document.addEventListener('visibilitychange', () => void (visible() ? syncNow() : flush().then(() => syncNow())))
  addEventListener('online', () => void syncNow())
  setInterval(() => visible() && syncNow(), 60_000)

  // Coming back from Google.
  const login = new URLSearchParams(location.search).get('login')
  if (login) history.replaceState(null, '', location.pathname)
  return finishLogin(login)
}

/** How a sign-in ended: "ok", "password" for a new account, or what went wrong. */
export function finishLogin(status: string | null) {
  if (status === 'password') dialog.set({ type: 'password' })
  else if (status && LOGIN_MESSAGES[status]) toast(LOGIN_MESSAGES[status])
  return signedIn(status === 'ok')
}

export const signedIn = (now = true) =>
  syncNow(now).then(() => checkDevice(!['off', 'signed-out', 'other-account'].includes(syncState.get().state)))

/** Leaves nothing behind on this device, so first makes sure that everything is on the server. */
export async function signOut() {
  await flush()
  await syncNow()
  const unsent = ORDER.some(t => unsentRows(t).length) || (await unsentBodyIds()).length > 0
  if (syncState.get().state !== 'done' || unsent) return toast('Not everything is synced yet. Try again when you are online.')
  await call('/api/logout', { method: 'POST' }).catch(() => {})
  await forgetReminders().catch(console.error)
  localStorage.removeItem(KEY)
  await eraseAll()
  location.assign('/')
}
