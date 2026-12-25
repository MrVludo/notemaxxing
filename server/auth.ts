import { isLocal, type Env, type User } from './env.ts'

/*
 * Sign-in with Google (authorization code flow) and sessions in a cookie.
 * Google tells who the person is; this app never sees a password.
 */

const SESSION = '__Host-session'
const LOGIN = '__Host-login'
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
  if (isLocal(url) && env.DEV_LOGIN) return startSession(env, `dev:${env.DEV_LOGIN}`, env.DEV_LOGIN)
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return redirect('/?login=setup')
  const state = random()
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
  // Without the matching cookie this sign-in was not started here.
  if (!code || !state || state !== url.searchParams.get('state')) return redirect('/?login=failed', forget)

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
  if (!res.ok) return redirect('/?login=failed', forget)
  const { id_token } = (await res.json()) as { id_token: string }
  // Came straight from Google over https, so the signature needs no checking.
  const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(id_token.split('.')[1]))) as { sub: string; aud: string; email?: string; email_verified?: boolean }
  if (claims.aud !== env.GOOGLE_CLIENT_ID || !claims.email || !claims.email_verified) return redirect('/?login=failed', forget)

  const allowed = (env.ALLOWED_EMAILS ?? '').toLowerCase().split(',').map(e => e.trim())
  if (!allowed.includes(claims.email.toLowerCase())) return redirect('/?login=denied', forget)
  return startSession(env, claims.sub, claims.email, forget)
}

const fromBase64Url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

async function startSession(env: Env, googleId: string, email: string, ...cookies: string[]) {
  const token = random()
  await env.DB.batch([
    env.DB.prepare('INSERT INTO users (id, google_id, email) VALUES (?, ?, ?) ON CONFLICT (google_id) DO UPDATE SET email = excluded.email').bind(crypto.randomUUID(), googleId, email),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) SELECT ?, id, ? FROM users WHERE google_id = ?').bind(await hash(token), Date.now() + YEAR * 1000, googleId),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(Date.now()),
  ])
  return redirect('/?login=ok', cookie(SESSION, token, YEAR), ...cookies)
}

export async function logout(req: Request, env: Env) {
  const token = readCookie(req, SESSION)
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await hash(token)).run()
  return new Response(null, { status: 204, headers: { 'set-cookie': cookie(SESSION, '', 0) } })
}
