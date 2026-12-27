import { openDB, type IDBPDatabase } from 'idb'
import { useSyncExternalStore } from 'react'
import { midnightHere } from '../lib/dates'
import type { CalEvent, Row, TableName, Tables } from './types'

/*
 * All rows live in memory, so every screen renders synchronously.
 * IndexedDB is written behind the UI. Note bodies are the only large data
 * and are loaded one at a time.
 */

export const TABLES: TableName[] = ['courses', 'events', 'notes', 'calendars']

type Maps = { [K in TableName]: Map<string, Tables[K]> }
type Lists = { [K in TableName]: Tables[K][] }
type Message = { table: TableName; rows: Tables[TableName][] } | { body: string; dirty: boolean } | 'erased'

export interface Body {
  id: string
  doc: object
  updatedAt: number
  dirty?: 1
}

const maps: Maps = { courses: new Map(), events: new Map(), notes: new Map(), calendars: new Map() }
const lists: Lists = { courses: [], events: [], notes: [], calendars: [] }
const listeners = new Set<() => void>()
const bodyListeners = new Set<(id: string) => void>()

let db: IDBPDatabase
let channel: BroadcastChannel
let onError: (e: unknown) => void = console.error

export async function openStore(reportError: (e: unknown) => void) {
  onError = reportError
  db = await openDB('notemaxxing', 1, {
    upgrade(d) {
      for (const t of [...TABLES, 'bodies']) d.createObjectStore(t, { keyPath: 'id' })
    },
  })
  const all = await Promise.all(TABLES.map(t => db.getAll(t)))
  TABLES.forEach((t, i) => remember(t, all[i]))

  // Keep other open tabs in step.
  channel = new BroadcastChannel('notemaxxing')
  channel.onmessage = ({ data }: MessageEvent<Message>) => {
    if (data === 'erased') location.reload()
    else if ('body' in data) {
      if (data.dirty) unsentBodies?.add(data.body)
      bodyListeners.forEach(f => f(data.body))
    } else {
      // A synced row may arrive after a newer edit made here.
      const newer = (r: Row) => !r.dirty && raw(data.table, r.id)?.dirty && raw(data.table, r.id)!.updatedAt > r.updatedAt
      remember(data.table, data.rows.filter(r => !newer(r)))
      listeners.forEach(f => f())
    }
  }
}

/** An all-day event is a date. It may have been written down in another time zone, where midnight is at another moment. */
function here(e: CalEvent): CalEvent {
  if (!e.allDay) return e
  const start = midnightHere(e.start)
  const end = midnightHere(e.end)
  return start === e.start && end === e.end ? e : { ...e, start, end }
}

function remember<K extends TableName>(table: K, rows: Tables[K][]) {
  const map = maps[table] as Map<string, Row>
  for (const r of rows) map.set(r.id, table === 'events' ? here(r as CalEvent) : r)
  ;(lists[table] as Tables[K][]) = [...map.values()].filter(r => !r.deleted) as Tables[K][]
  if (table === 'courses') lists.courses.sort((a, b) => a.name.localeCompare(b.name))
}

/** Called after every change, also those from other tabs and devices. */
export function onChange(f: () => void) {
  listeners.add(f)
  return () => void listeners.delete(f)
}

/** Live rows of a table. The array is stable until something in the table changes. */
export function useTable<K extends TableName>(table: K): Tables[K][] {
  return useSyncExternalStore(onChange, () => lists[table])
}

export const list = <K extends TableName>(table: K): Tables[K][] => lists[table]

export function get<K extends TableName>(table: K, id: string | null | undefined): Tables[K] | undefined {
  const row = id ? maps[table].get(id) : undefined
  return row?.deleted ? undefined : (row as Tables[K] | undefined)
}

/** Also finds deleted rows. */
export const raw = <K extends TableName>(table: K, id: string) => maps[table].get(id) as Tables[K] | undefined

type Input<T> = Omit<T, 'updatedAt' | 'dirty'>

/** A row before and after something was done. A new row has no `before`. */
export interface Change {
  table: TableName
  before?: Row
  after: Row
}
let changes: Map<string, Change> | undefined

/** Runs something and tells which rows it changed. */
export function record(run: () => void): Change[] {
  const mine = (changes = new Map())
  try {
    run()
  } finally {
    changes = undefined
  }
  return [...mine.values()]
}

/** Insert or replace rows. The UI updates at once, the disk write follows. */
export function put<K extends TableName>(table: K, input: Input<Tables[K]>[]) {
  if (!input.length) return
  const now = Date.now()
  const rows = input.map(r => ({ ...r, updatedAt: Math.max(now, (raw(table, r.id)?.updatedAt ?? 0) + 1), dirty: 1 }) as unknown as Tables[K])
  if (changes) {
    for (const after of rows) {
      const key = `${table}/${after.id}`
      changes.set(key, { table, before: changes.has(key) ? changes.get(key)!.before : raw(table, after.id), after })
    }
  }
  accept(table, rows)
  changeListeners.forEach(f => f())
}

/** Take rows exactly as they are: from the server, or already marked. */
export function accept<K extends TableName>(table: K, rows: Tables[K][]) {
  if (!rows.length) return
  remember(table, rows)
  listeners.forEach(f => f())
  channel.postMessage({ table, rows } satisfies Message)

  const tx = db.transaction(table, 'readwrite')
  for (const r of rows) tx.store.put(r).catch(() => {}) // reported once through tx.done
  tx.done.catch(onError)
}

/** Deleted rows stay as tombstones so other devices can learn about the deletion. */
export function remove<K extends TableName>(table: K, ids: string[]) {
  const rows = ids.map(id => maps[table].get(id)).filter(r => r != null) as Tables[K][]
  put(table, rows.map(r => ({ ...r, deleted: true })))
}

export async function loadBody(id: string): Promise<object | undefined> {
  return ((await db.get('bodies', id)) as Body | undefined)?.doc
}

export async function saveBody(id: string, doc: object) {
  try {
    await db.put('bodies', { id, doc, updatedAt: Date.now(), dirty: 1 } satisfies Body)
    unsentBodies?.add(id)
    channel.postMessage({ body: id, dirty: true } satisfies Message)
    changeListeners.forEach(f => f())
  } catch (e) {
    onError(e)
  }
}

/** Called when another tab or device saved the body of a note. */
export function onBodyChange(f: (id: string) => void) {
  bodyListeners.add(f)
  return () => void bodyListeners.delete(f)
}

/* ---------- for sync ---------- */

const changeListeners = new Set<() => void>()
/** Called after every change made in this tab. */
export const onLocalChange = (f: () => void) => void changeListeners.add(f)

const flushers = new Set<() => Promise<void> | undefined>()
/** Editors save with a short delay; sync asks them to do it now. */
export function onFlush(f: () => Promise<void> | undefined) {
  flushers.add(f)
  return () => void flushers.delete(f)
}
export const flush = () => Promise.all([...flushers].map(f => f()))

export const unsentRows = <K extends TableName>(table: K) => [...maps[table].values()].filter(r => r.dirty) as Tables[K][]

/** Bodies are not in memory, so the changed ones are looked up once and tracked from then on. */
let unsentBodies: Set<string> | undefined
export async function unsentBodyIds() {
  if (!unsentBodies) {
    unsentBodies = new Set()
    for (let c = await db.transaction('bodies').store.openCursor(); c; c = await c.continue()) if (c.value.dirty) unsentBodies.add(c.value.id)
  }
  return [...unsentBodies]
}

export const readBody = (id: string) => db.get('bodies', id) as Promise<Body | undefined>

/** Change a stored body in one step, so that an edit made meanwhile is not lost. */
export async function changeBody(id: string, change: (old?: Body) => Body | undefined) {
  const tx = db.transaction('bodies', 'readwrite')
  const next = change(await tx.store.get(id))
  if (next) await tx.store.put(next)
  await tx.done
  if (!next) return
  if (next.dirty) unsentBodies?.add(id)
  else unsentBodies?.delete(id)
  channel.postMessage({ body: id, dirty: !!next.dirty } satisfies Message)
}

export const showBody = (id: string) => bodyListeners.forEach(f => f(id))

/** Only after signing out: everything is on the server by then. */
export async function eraseAll() {
  const tx = db.transaction([...TABLES, 'bodies'], 'readwrite')
  await Promise.all([...TABLES, 'bodies'].map(t => tx.objectStore(t).clear()))
  await tx.done
  channel.postMessage('erased' satisfies Message)
}

export async function exportAll() {
  const bodies = await db.getAll('bodies')
  return { version: 1, tables: Object.fromEntries(TABLES.map(t => [t, lists[t]])), bodies }
}

export async function importAll(data: Awaited<ReturnType<typeof exportAll>>) {
  if (data?.version !== 1 || !data.tables || !Array.isArray(data.bodies)) throw new Error('Not a Notemaxxing backup')
  for (const b of data.bodies) await saveBody(b.id, b.doc)
  for (const t of TABLES) put(t, (data.tables[t] ?? []) as Tables[typeof t][])
}
