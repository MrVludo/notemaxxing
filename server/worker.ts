import { callback, currentUser, enter, login, logout, signup } from './auth.ts'
import { isLocal, type Env } from './env.ts'
import { fetchIcs, IcsError } from './ics.ts'
import { addDevice, publicKey, removeDevice, sendDue, sendTest, setReminders } from './reminders.ts'
import { pull, push, sinceOf } from './sync.ts'

/** Everything under /api and /assets. Cloudflare serves the rest of the app without coming here. */
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname.startsWith('/assets/')) return asset(req, env)
    const route = `${req.method} ${url.pathname}`
    if (route === 'GET /api/login') return login(url, env)
    if (route === 'GET /api/callback') return callback(req, url, env)

    // The rest is only for the app itself, not for other sites open in the browser.
    if (req.headers.get('sec-fetch-site') !== 'same-origin') return text('Forbidden', 403)
    if (route === 'POST /api/logout') return logout(req, env)
    if (route === 'POST /api/enter') return enter(req, env)
    if (route === 'POST /api/signup') return signup(req, env)

    const user = await currentUser(req, env)
    if (route === 'POST /api/ics') {
      if (!user && !isLocal(url)) return text('Sign in to add a calendar from a link, or add it as a file.', 401)
      return calendar(req)
    }
    if (!user) return text('Sign in first', 401)
    if (route === 'GET /api/sync') return pull(url, user, env)
    if (route === 'POST /api/sync') return push(req, url, user, env)
    if (route === 'POST /api/reminders') return (await setReminders(req, sinceOf(url), user, env)) ? text('', 200) : text('Sync first', 409)
    if (route === 'POST /api/reminders/test') return (await sendTest(user, env)) ? text('', 200) : text('Not delivered', 502)
    if (route === 'GET /api/devices/key') return text(await publicKey(env), 200)
    if (route === 'POST /api/devices') return (await addDevice(req, user, env)) ? text('', 200) : text('Not a push subscription', 400)
    if (route === 'DELETE /api/devices') {
      await removeDevice(req, user, env)
      return text('', 200)
    }
    return text('Not found', 404)
  },

  /** Every minute. */
  scheduled: (_: unknown, env: Env) => sendDue(env),
}

/**
 * Unknown addresses get the page of the app. For a missing script that would be harmful:
 * the service worker would keep the page in its place, and the app would no longer open.
 */
async function asset(req: Request, env: Env) {
  const res = await env.ASSETS.fetch(req)
  return res.headers.get('content-type')?.startsWith('text/html') ? text('Not found', 404) : res
}

const text = (body: string, status: number) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })

async function calendar(req: Request) {
  const link = await req.text()
  if (link.length > 4000) return text('Too long', 413)
  try {
    return text(await fetchIcs(link), 200)
  } catch (e) {
    return e instanceof IcsError ? text(e.message, 422) : text('Couldn’t load the calendar.', 500)
  }
}
