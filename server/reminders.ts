import type { Env, User } from './env.ts'
import { fromBase64Url, isPushService, newPushKey, pushRequest, type Device, type PushKey } from './webpush.ts'

/*
 * The app sends the list of its reminders for the coming weeks. Every minute the worker
 * looks up what is due and passes it to the browsers of that person.
 */

const CONTACT = 'https://notemaxxing.notemaxxing.workers.dev' // push services want to know who is sending
const PER_RUN = 8 // the free plan gives a run 10 ms of processor time; the rest goes out a minute later
const MAX_LIST = 1_000_000

async function pushKey(env: Env): Promise<PushKey> {
  const read = () => env.DB.prepare('SELECT public, private FROM push_key').first<PushKey>()
  const known = await read()
  if (known) return known
  const { public: open, private: secret } = await newPushKey()
  await env.DB.prepare('INSERT INTO push_key (id, public, private) VALUES (1, ?, ?) ON CONFLICT DO NOTHING').bind(open, secret).run()
  return (await read())! // another request may have been first
}

export const publicKey = async (env: Env) => (await pushKey(env)).public

/** Body: a PushSubscription as JSON. False if it is not one. */
export async function addDevice(req: Request, user: User, env: Env) {
  const { endpoint, keys } = (await req.json().catch(() => ({}))) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  const { p256dh, auth } = keys ?? {}
  if (!isPushService(endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string') return false
  try {
    if (fromBase64Url(p256dh).length !== 65 || fromBase64Url(auth).length !== 16) return false
  } catch {
    return false
  }
  await env.DB.prepare(
    `INSERT INTO devices (endpoint, user_id, session, p256dh, auth) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, session = excluded.session, p256dh = excluded.p256dh, auth = excluded.auth
     WHERE session <> excluded.session OR p256dh <> excluded.p256dh OR auth <> excluded.auth`,
  ).bind(endpoint, user.id, user.session, p256dh, auth).run()
  return true
}

export const removeDevice = async (req: Request, user: User, env: Env) =>
  env.DB.prepare('DELETE FROM devices WHERE endpoint = ? AND user_id = ?').bind(await req.text(), user.id).run()

/**
 * Body: { settings, items }. Replaces the list, writing only what differs. Refused (false)
 * if the device has not seen all changes, because then its list is out of date.
 */
export async function setReminders(req: Request, since: number, user: User, env: Env, now = Date.now()) {
  const body = await req.text()
  if (since !== user.seq || body.length > MAX_LIST) return false
  const [{ results }] = await env.DB.batch<{ id: string }>([
    env.DB.prepare('SELECT id FROM users WHERE id = ?1 AND seq = ?2').bind(user.id, since),
    // What is due already waits to be sent, so it stays.
    env.DB.prepare(
      `DELETE FROM reminders WHERE user_id = ?1 AND at > ?4 AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND seq = ?2)
       AND (at, event_id) NOT IN (SELECT value ->> 'at', value ->> 'id' FROM json_each(?3, '$.items'))`,
    ).bind(user.id, since, body, now),
    env.DB.prepare(
      `INSERT INTO reminders (at, user_id, event_id, data)
       SELECT r.value ->> 'at', u.id, r.value ->> 'id', r.value FROM users u, json_each(?3, '$.items') r
       WHERE u.id = ?1 AND u.seq = ?2 AND r.value ->> 'at' > ?4
       ON CONFLICT (at, user_id, event_id) DO UPDATE SET data = excluded.data WHERE data <> excluded.data`,
    ).bind(user.id, since, body, now),
    env.DB.prepare(
      `UPDATE users SET reminders = ?3 -> '$.settings' WHERE id = ?1 AND seq = ?2
       AND ?3 ->> '$.settings.updatedAt' > coalesce(reminders ->> 'updatedAt', 0)`,
    ).bind(user.id, since, body),
  ])
  return results.length > 0
}

type Send = (r: Request) => Promise<Response>

/** Sends one reminder to every browser of a person. Browsers that no longer exist are forgotten. */
async function deliver(env: Env, userId: string, data: string, ttl: number, key: PushKey, send: Send) {
  const { results: devices } = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM devices WHERE user_id = ?').bind(userId).all<Device>()
  return Promise.all(devices.map(async d => {
    const status = await pushRequest(d, data, key, CONTACT, ttl).then(send).then(res => res.status, () => 503)
    if (status === 404 || status === 410) await env.DB.prepare('DELETE FROM devices WHERE endpoint = ?').bind(d.endpoint).run()
    else if (status >= 400) console.error(`Push refused with ${status} by ${new URL(d.endpoint).hostname}`)
    return status
  }))
}

/** Sent at once. False if no push service took it. */
export async function sendTest(user: User, env: Env, now = Date.now(), send: Send = r => fetch(r)) {
  const data = JSON.stringify({ id: 'test', at: now, title: 'Reminders work on this device', start: now, until: now, place: '' })
  return (await deliver(env, user.id, data, 600, await pushKey(env), send)).some(status => status < 300)
}

interface Due {
  at: number
  user_id: string
  event_id: string
  data: string
}

export async function sendDue(env: Env, now = Date.now(), send: Send = r => fetch(r)) {
  const { results: due } = await env.DB.prepare('SELECT at, user_id, event_id, data FROM reminders WHERE at <= ? ORDER BY at LIMIT ?').bind(now, PER_RUN).all<Due>()
  if (!due.length) return
  const key = await pushKey(env)
  await Promise.all(due.map(async r => {
    const { until } = JSON.parse(r.data) as { until: number }
    const answers = until > now ? await deliver(env, r.user_id, r.data, (until - now) / 1000, key, send) : []
    if (answers.some(status => status === 429 || status >= 500)) return // the push service is busy: try in a minute
    await env.DB.prepare('DELETE FROM reminders WHERE at = ? AND user_id = ? AND event_id = ?').bind(r.at, r.user_id, r.event_id).run()
  }))
}
