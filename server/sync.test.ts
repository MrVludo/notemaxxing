import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { getPlatformProxy } from 'wrangler'
import { callback } from './auth'
import type { Env } from './env'
import { sendDue, sendTest } from './reminders'
import type { User } from './env'
import worker from './worker'

// A real D1 database in memory.
let env: Env
let dispose: () => Promise<void>
beforeAll(async () => {
  const proxy = await getPlatformProxy<Record<string, unknown>>({ persist: false })
  env = { DB: proxy.env.DB as Env['DB'], ASSETS: proxy.env.ASSETS as Env['ASSETS'], DEV_LOGIN: 'a@example.com' }
  dispose = proxy.dispose
  const sql = readdirSync('server/migrations').sort().map(f => readFileSync(`server/migrations/${f}`, 'utf8')).join('\n').replace(/--.*$/gm, '')
  for (const s of sql.split(';').filter(s => s.trim())) await env.DB.prepare(s).run()
}, 30_000)
afterAll(() => dispose())

const cookieOf = (res: Response, name: string) => res.headers.getSetCookie().find(c => c.startsWith(name))?.split(';')[0] ?? ''
const signIn = async (email: string) => cookieOf(await worker.fetch(new Request('http://localhost/api/login'), { ...env, DEV_LOGIN: email }), '__Host-session')

function device(cookie: string) {
  const call = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`http://localhost${path}`, { ...init, headers: { cookie, 'sec-fetch-site': 'same-origin' } }), env)
  return {
    call,
    pull: async (since: number) => (await call(`/api/sync?since=${since}`)).json() as Promise<{ seq: number; more: boolean; rows: { t: string; d: { id: string; name?: string } }[] }>,
    push: (since: number, ...rows: object[]) => call(`/api/sync?since=${since}`, { method: 'POST', body: JSON.stringify(rows) }),
  }
}
const row = (id: string, more = {}) => ({ t: 'courses', d: { id, ...more } })

test('a second device gets what the first one pushed, and only what is new', async () => {
  const cookie = await signIn('sync@example.com')
  const [a, b] = [device(cookie), device(cookie)]
  expect(await (await a.push(0, row('1', { name: 'Ää "x" 🙂' }), row('2'))).json()).toEqual({ seq: 2 })
  expect((await b.pull(0)).rows).toEqual([row('1', { name: 'Ää "x" 🙂' }), row('2')])
  await b.push(2, row('1', { name: 'new' }))
  expect(await a.pull(2)).toMatchObject({ seq: 3, more: false, rows: [row('1', { name: 'new' })] })
})

test('refuses a push from a device that has not seen everything', async () => {
  const d = device(await signIn('late@example.com'))
  await d.push(0, row('1', { name: 'first' }))
  expect((await d.push(0, row('1', { name: 'late' }))).status).toBe(409)
  expect((await d.pull(0)).rows).toEqual([row('1', { name: 'first' })])
})

test('sends large amounts in pages without losing or repeating rows', async () => {
  const d = device(await signIn('pages@example.com'))
  const small = Array.from({ length: 700 }, (_, i) => row(`s${i}`))
  await d.push(0, ...small)
  await d.push(700, ...['x', 'y', 'z'].map(id => ({ t: 'bodies', d: { id, doc: 'a'.repeat(600_000) } })))
  const ids: string[] = []
  let since = 0
  for (let more = true; more; ) {
    const page = await d.pull(since)
    ids.push(...page.rows.map(r => r.d.id))
    ;({ seq: since, more } = page)
  }
  expect(ids).toEqual([...small.map(r => r.d.id), 'x', 'y', 'z'])
})

test('users see only their own rows, strangers and other sites nothing', async () => {
  const one = device(await signIn('one@example.com'))
  const cookie = await signIn('two@example.com')
  await one.push(0, row('secret'))
  expect((await device(cookie).pull(0)).rows).toEqual([])
  expect((await device('').call('/api/sync')).status).toBe(401)
  const foreign = new Request('http://localhost/api/sync', { headers: { cookie, 'sec-fetch-site': 'cross-site' } })
  expect((await worker.fetch(foreign, env)).status).toBe(403)
  await one.call('/api/logout', { method: 'POST' })
  expect((await one.call('/api/sync')).status).toBe(401)
})

test('the sign-in for development works only on this computer', async () => {
  const res = await worker.fetch(new Request('https://notes.example.com/api/login'), env)
  expect(res.headers.get('location')).toBe('/?login=setup')
})

test('Google sign-in lets in only the listed people, and only if it was started here', async () => {
  const google = { ...env, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', ALLOWED_EMAILS: 'me@example.com, friend@example.com' }
  const start = await worker.fetch(new Request('https://notes.example.com/api/login'), google)
  const state = new URL(start.headers.get('location')!).searchParams.get('state')
  const token = (claims: object) => `h.${Buffer.from(JSON.stringify({ sub: 'g1', aud: 'id', email_verified: true, ...claims })).toString('base64url')}.s`
  const finish = async (claims: object, cookie = cookieOf(start, '__Host-login')) => {
    const url = new URL(`https://notes.example.com/api/callback?code=c&state=${state}`)
    const get = vi.fn(async () => Response.json({ id_token: token(claims) }))
    return (await callback(new Request(url, { headers: { cookie } }), url, google, get as unknown as typeof fetch)).headers.get('location')
  }
  expect(await finish({ email: 'Friend@example.com' })).toBe('/?login=ok')
  expect(await finish({ sub: 'other', email: 'stranger@example.com' })).toBe('/?login=denied')
  expect(await finish({ email: 'me@example.com', email_verified: false })).toBe('/?login=failed')
  expect(await finish({ email: 'me@example.com', aud: 'other app' })).toBe('/?login=failed')
  expect(await finish({ email: 'me@example.com' }, '')).toBe('/?login=failed')
})

test('a new account needs the password once', async () => {
  const strict = { ...env, DEV_LOGIN: 'new@example.com', ALLOWED_EMAILS: 'me@example.com', SIGNUP_PASSWORD: 'open sesame\n' }
  const start = () => worker.fetch(new Request('http://localhost/api/login'), strict)
  const signup = (cookie: string, password: string) =>
    worker.fetch(new Request('http://localhost/api/signup', { method: 'POST', body: password, headers: { cookie, 'sec-fetch-site': 'same-origin' } }), strict)

  const first = await start()
  expect(first.headers.get('location')).toBe('/?login=password')
  expect(cookieOf(first, '__Host-session')).toBe('')
  const waiting = cookieOf(first, '__Host-waiting')
  expect((await signup('', 'open sesame')).status).toBe(410)
  expect((await signup(waiting, 'wrong')).status).toBe(403)
  const right = await signup(waiting, ' open sesame ')
  expect(right.status).toBe(200)
  expect((await device(cookieOf(right, '__Host-session')).pull(0)).seq).toBe(0)
  expect((await signup(waiting, 'open sesame')).status).toBe(410) // works once
  expect((await start()).headers.get('location')).toBe('/?login=ok')

  // Guessing: signing in again does not give new tries.
  strict.DEV_LOGIN = 'guess@example.com'
  let cookie = cookieOf(await start(), '__Host-waiting')
  for (let i = 0; i < 5; i++) expect((await signup(cookie, `guess ${i}`)).status).toBe(403)
  cookie = cookieOf(await start(), '__Host-waiting')
  expect((await signup(cookie, 'open sesame')).status).toBe(429)
})

test('the Android app gets its session with a code and its secret', async () => {
  const secret = 'only the app knows this'
  const challenge = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))).toString('hex')
  const local = { ...env, DEV_LOGIN: 'phone@example.com' }
  const start = async (more = {}) => {
    const res = await worker.fetch(new Request(`http://localhost/api/login?app=${challenge}`), { ...local, ...more })
    expect(res.headers.getSetCookie()).toEqual([]) // the browser gets nothing
    return new URL(res.headers.get('location')!)
  }
  const enter = (code: string | null, secret: string, more = {}) =>
    worker.fetch(new Request('http://localhost/api/enter', { method: 'POST', body: JSON.stringify({ code, secret }), headers: { 'sec-fetch-site': 'same-origin' } }), { ...local, ...more })

  const link = await start()
  expect(link.href).toMatch(/^notemaxxing:\/\/login\?code=[0-9a-f]{64}$/)
  const code = link.searchParams.get('code')
  expect(await (await enter(code, 'a guess')).text()).toBe('failed')
  const res = await enter(code, secret)
  expect(await res.text()).toBe('ok')
  expect((await device(cookieOf(res, '__Host-session')).pull(0)).seq).toBe(0)
  expect(await (await enter(code, secret)).text()).toBe('failed') // works once

  // A new account: the code from the link is no use without the secret, not even with the password.
  const strict = { DEV_LOGIN: 'phone2@example.com', ALLOWED_EMAILS: '', SIGNUP_PASSWORD: 'pw' }
  const raw = (await start(strict)).searchParams.get('code')
  const signup = (cookie: string) =>
    worker.fetch(new Request('http://localhost/api/signup', { method: 'POST', body: 'pw', headers: { cookie, 'sec-fetch-site': 'same-origin' } }), { ...local, ...strict })
  expect((await signup(`__Host-waiting=${raw}`)).status).toBe(410)
  const wait = await enter(raw, secret, strict)
  expect(await wait.text()).toBe('password')
  expect((await signup(cookieOf(wait, '__Host-waiting'))).status).toBe(200)
})

/* ---------- reminders ---------- */

const browser = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } }
const HOUR = 3_600_000
const item = (id: string, at: number, more = {}) => ({ id, at, title: id, start: at, until: at + HOUR, place: '', ...more })
const waiting = async () => (await env.DB.prepare('SELECT event_id, at FROM reminders ORDER BY at').all<{ event_id: string; at: number }>()).results

test('reminders go out once, when they are due, to the browsers of their owner', async () => {
  const now = Date.now()
  const d = device(await signIn('remind@example.com'))
  const other = device(await signIn('other@example.com'))
  const post = (path: string, body: unknown) => d.call(path, { method: 'POST', body: JSON.stringify(body) })
  await post('/api/devices', { ...browser, endpoint: `${browser.endpoint}1` })
  await other.call('/api/devices', { method: 'POST', body: JSON.stringify({ ...browser, endpoint: `${browser.endpoint}2` }) })
  const settings = { class: [30], updatedAt: 5 }
  const list = (...items: object[]) => post('/api/reminders?since=0', { settings, items })
  expect((await list(item('past', now - HOUR), item('a', now + HOUR), item('b', now + 2 * HOUR))).status).toBe(200)
  expect((await waiting()).map(r => r.event_id)).toEqual(['a', 'b'])
  expect(await d.pull(0)).toMatchObject({ reminders: settings })

  // b was moved, c is new
  await list(item('a', now + HOUR), item('b', now + 3 * HOUR), item('c', now + 4 * HOUR))
  expect((await waiting()).map(r => (r.at - now) / HOUR)).toEqual([1, 3, 4])

  const sent: string[] = []
  const send = (status: number) => async (r: Request) => {
    sent.push(r.url)
    return new Response(null, { status })
  }
  await sendDue(env, now, send(201))
  expect(sent).toEqual([])
  await sendDue(env, now + HOUR, send(503)) // the push service is down: try again
  await sendDue(env, now + HOUR + 60_000, send(201))
  await sendDue(env, now + HOUR + 120_000, send(201))
  expect(sent).toEqual([`${browser.endpoint}1`, `${browser.endpoint}1`])

  await sendDue(env, now + 5 * HOUR, send(201)) // both are pointless by now
  expect(sent.length).toBe(2)
  expect(await waiting()).toEqual([])
})

test('a list from a device that has not seen everything is refused', async () => {
  const d = device(await signIn('stale@example.com'))
  await d.push(0, row('1'))
  const res = await d.call('/api/reminders?since=0', { method: 'POST', body: JSON.stringify({ settings: {}, items: [item('x', Date.now() + HOUR)] }) })
  expect(res.status).toBe(409)
  expect(await waiting()).toEqual([])
})

test('a browser is forgotten when it signs out or its address is gone', async () => {
  const devices = async () => (await env.DB.prepare('SELECT endpoint FROM devices').all()).results.length
  await env.DB.prepare('DELETE FROM devices').run()
  const d = device(await signIn('leaving@example.com'))
  const add = () => d.call('/api/devices', { method: 'POST', body: JSON.stringify(browser) })
  await add()
  expect(await devices()).toBe(1)
  const { user_id: id } = (await env.DB.prepare('SELECT user_id FROM devices').first<{ user_id: string }>())!
  const test = (status: number) => sendTest({ id } as User, env, Date.now(), async () => new Response(null, { status }))
  expect(await test(201)).toBe(true)
  expect(await test(410)).toBe(false)
  expect(await devices()).toBe(0)
  await add()
  await d.call('/api/logout', { method: 'POST' })
  expect(await devices()).toBe(0)
  const evil = device(await signIn('leaving@example.com')).call('/api/devices', { method: 'POST', body: JSON.stringify({ ...browser, endpoint: 'https://localhost/x' }) })
  expect((await evil).status).toBe(400)
})
