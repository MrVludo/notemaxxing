import { isLocal, type Env, type User } from './env.ts'

/*
 * Sign-in with Google (authorization code flow) and sessions in a cookie.
 * Google tells who the person is; this app never sees their password.
 *
 * Who may come in: ALLOWED_EMAILS, those who already have an account, and for now anyone who
 * knows SIGNUP_PASSWORD, which is asked once, when the account is made.
 *
 * Google does not allow signing in inside an app, so the Android app opens the browser. It sends
 * the hash of a secret (?app=…), gets a code back through its own link, and exchanges the code
 * and the secret for a session. Another app that catches the link has only the code.
 */

const SESSION = '__Host-session'
const LOGIN = '__Host-login'
const WAITING = '__Host-waiting'
const APP = 'notemaxxing://login'
const HOUR = 60 * 60
const TRIES = 5
const YEAR = 365 * 24 * 60 * 60

const cookie = (name: string, value: string, maxAge: number) => `${name}=${value}; Path=/; Max-Age=${maxAge}; Secure; HttpOnly; SameSite=Lax`

const readCookie = (req: Request, name: string) =>
  req.headers.get('cookie')?.split('; ').find(c => c.startsWith(`${name}=`))?.slice(name.length + 1)

const hex = (bytes: Uint8Array) => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('')
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)))
const hash = async (text: string) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))))

function redirect(to: string, ...cookies: string[]) {
  const headers = new Headers({ location: to, 'cache-control': 'no-store' })
  cookies.forEach(c => headers.append('set-cookie', c))
  return new Response(null, { status: 302, headers })
}

export async function currentUser(req: Request, env: Env): Promise<User | null> {
  const token = readCookie(req, SESSION)
  if (!token) return null
  return env.DB.prepare('SELECT u.id, u.email, u.seq, u.reminders, s.token_hash AS session FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
    .bind(await hash(token), Date.now())
    .first<User>()
}

export async function login(url: URL, env: Env) {
  const challenge = url.searchParams.get('app')
  if (challenge && !/^[0-9a-f]{64}$/.test(challenge)) return redirect('/?login=failed')
  if (isLocal(url) && env.DEV_LOGIN) return arrive(env, `dev:${env.DEV_LOGIN}`, env.DEV_LOGIN, challenge)
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return redirect('/?login=setup')
  const state = challenge ? `${random()}.${challenge}` : random()
  const to = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  to.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${url.origin}/api/callback`,
    response_type: 'code',
    scope: 'openid email',
    prompt: 'select_account',
    state,
  }).toString()
  return redirect(to.href, cookie(LOGIN, state, 600))
}

export async function callback(req: Request, url: URL, env: Env, get: typeof fetch = fetch) {
  const forget = cookie(LOGIN, '', 0)
  const state = readCookie(req, LOGIN)
  const code = url.searchParams.get('code')
  const challenge = state?.split('.')[1] ?? null
  const failed = () => redirect(`${challenge ? APP : '/'}?login=failed`, forget)
  // Without the matching cookie this sign-in was not started here.
  if (!code || !state || state !== url.searchParams.get('state')) return failed()

  const res = await get('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: `${url.origin}/api/callback`,
      grant_type: 'authorization_code',
    }),
  })
  if (!res.ok) return failed()
  const { id_token } = (await res.json()) as { id_token: string }
  // Came straight from Google over https, so the signature needs no checking.
  const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(id_token.split('.')[1]))) as { sub: string; aud: string; email?: string; email_verified?: boolean }
  if (claims.aud !== env.GOOGLE_CLIENT_ID || !claims.email || !claims.email_verified) return failed()
  return arrive(env, claims.sub, claims.email, challenge, forget)
}

const fromBase64Url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

/** Google has said who it is. */
async function arrive(env: Env, googleId: string, email: string, challenge: string | null, ...cookies: string[]) {
  if (challenge) return redirect(`${APP}?code=${await keepWaiting(env, googleId, email, challenge)}`, ...cookies)
  const { status, cookies: more } = await admit(env, googleId, email)
  return redirect(`/?login=${status}`, ...more, ...cookies)
}

/** Lets in those who are known; others wait for the password. */
async function admit(env: Env, googleId: string, email: string): Promise<{ status: 'ok' | 'password' | 'denied'; cookies: string[] }> {
  const allowed = (env.ALLOWED_EMAILS ?? env.DEV_LOGIN ?? '').toLowerCase().split(',').map(e => e.trim())
  const known = allowed.includes(email.toLowerCase()) || (await env.DB.prepare('SELECT 1 FROM users WHERE google_id = ?').bind(googleId).first())
  if (known) return { status: 'ok', cookies: [await startSession(env, googleId, email)] }
  if (!env.SIGNUP_PASSWORD) return { status: 'denied', cookies: [] }
  return { status: 'password', cookies: [cookie(WAITING, await keepWaiting(env, googleId, email, null), HOUR)] }
}

/** Wrong passwords stay counted, so signing in again does not give new tries. */
async function keepWaiting(env: Env, googleId: string, email: string, challenge: string | null) {
  const token = random()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM logins WHERE expires_at < ?').bind(Date.now()),
    env.DB.prepare(
      `INSERT INTO logins (google_id, token_hash, email, challenge, expires_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (google_id) DO UPDATE SET token_hash = excluded.token_hash, email = excluded.email, challenge = excluded.challenge, expires_at = excluded.expires_at`,
    ).bind(googleId, await hash(token), email, challenge, Date.now() + HOUR * 1000),
  ])
  return token
}

interface Waiting {
  google_id: string
  email: string
}

const answer = (body: string, status: number, cookies: string[] = []) => {
  const headers = new Headers({ 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
  cookies.forEach(c => headers.append('set-cookie', c))
  return new Response(body, { status, headers })
}

/** The Android app is back from the browser. Body: { code, secret }. Answers like ?login= on the web. */
export async function enter(req: Request, env: Env) {
  const { code, secret } = (await req.json().catch(() => ({}))) as { code?: unknown; secret?: unknown }
  // Works once.
  const who = await env.DB.prepare('UPDATE logins SET challenge = NULL, token_hash = ? WHERE token_hash = ? AND challenge = ? AND expires_at > ? RETURNING google_id, email')
    .bind(random(), await hash(String(code)), await hash(String(secret)), Date.now())
    .first<Waiting>()
  if (!who) return answer('failed', 200)
  const { status, cookies } = await admit(env, who.google_id, who.email)
  return answer(status, 200, cookies)
}

/** A new account. Body: the password. */
export async function signup(req: Request, env: Env) {
  const token = readCookie(req, WAITING)
  const who = token && await env.DB.prepare('UPDATE logins SET tries = tries + 1 WHERE token_hash = ? AND challenge IS NULL AND expires_at > ? RETURNING google_id, email, tries')
    .bind(await hash(token), Date.now())
    .first<Waiting & { tries: number }>()
  if (!who) return answer('Sign in with Google again.', 410)
  if (who.tries > TRIES) return answer('Too many tries. Try again in an hour.', 429)
  if (!env.SIGNUP_PASSWORD || (await req.text()).trim() !== env.SIGNUP_PASSWORD.trim()) return answer('That is not the password.', 403)
  return answer('', 200, [await startSession(env, who.google_id, who.email), cookie(WAITING, '', 0)])
}

/** Makes the account if there is none. Returns the cookie. */
async function startSession(env: Env, googleId: string, email: string) {
  const token = random()
  await env.DB.batch([
    env.DB.prepare('INSERT INTO users (id, google_id, email) VALUES (?, ?, ?) ON CONFLICT (google_id) DO UPDATE SET email = excluded.email').bind(crypto.randomUUID(), googleId, email),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) SELECT ?, id, ? FROM users WHERE google_id = ?').bind(await hash(token), Date.now() + YEAR * 1000, googleId),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(Date.now()),
    env.DB.prepare('DELETE FROM logins WHERE google_id = ?').bind(googleId),
  ])
  return cookie(SESSION, token, YEAR)
}

export async function logout(req: Request, env: Env) {
  const token = readCookie(req, SESSION)
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await hash(token)).run()
  return new Response(null, { status: 204, headers: { 'set-cookie': cookie(SESSION, '', 0) } })
}
