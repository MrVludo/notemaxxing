import type { Env, User } from './env.ts'

/*
 * The server keeps the latest version of every row, numbered in the order of writing.
 * A device pulls everything after the last number it has seen, settles conflicts itself,
 * and then pushes. A push from a device that has not seen everything is refused (409),
 * so nothing is ever overwritten unseen.
 *
 * Rows travel as text and are taken apart by the database: parsing here would use up
 * the 10 ms of processor time a free request gets.
 */

const PAGE_ROWS = 500
const PAGE_CHARS = 1_000_000
const MAX_PUSH = 1_900_000 // D1 takes values up to 2 MB

const json = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export const sinceOf = (url: URL) => {
  const n = Number(url.searchParams.get('since'))
  return Number.isSafeInteger(n) && n >= 0 ? n : 0
}

export async function pull(url: URL, user: User, env: Env) {
  const since = sinceOf(url)
  const { results } = await env.DB.prepare(
    `SELECT tbl, data, seq FROM (
       SELECT tbl, data, seq, SUM(length(data)) OVER (ORDER BY seq) - length(data) AS before FROM (
         SELECT tbl, data, seq FROM rows WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ${PAGE_ROWS}
       )
     ) WHERE before < ${PAGE_CHARS} ORDER BY seq`,
  )
    .bind(user.id, since)
    .all<{ tbl: string; data: string; seq: number }>()
  const seq = results.at(-1)?.seq ?? since
  const rows = results.map(r => `{"t":"${r.tbl}","d":${r.data}}`).join(',')
  return json(`{"user":${JSON.stringify({ id: user.id, email: user.email })},"seq":${seq},"more":${seq < user.seq},"reminders":${user.reminders ?? null},"rows":[${rows}]}`)
}

/** Body: [{ t: table, d: row }, ...]. All of it is written, or nothing. */
export async function push(req: Request, url: URL, user: User, env: Env) {
  const since = sinceOf(url)
  if (Number(req.headers.get('content-length')) > MAX_PUSH) return json('{}', 413)
  const body = await req.text()
  if (body.length > MAX_PUSH) return json('{}', 413)
  const [, { results }] = await env.DB.batch<{ seq: number }>([
    env.DB.prepare(
      `INSERT INTO rows (user_id, tbl, id, data, seq)
       SELECT u.id, r.value ->> 't', r.value -> 'd' ->> 'id', r.value -> 'd', u.seq + r.key + 1
       FROM users u, json_each(?2) r WHERE u.id = ?1 AND u.seq = ?3
       ON CONFLICT (user_id, tbl, id) DO UPDATE SET data = excluded.data, seq = excluded.seq`,
    ).bind(user.id, body, since),
    env.DB.prepare('UPDATE users SET seq = seq + json_array_length(?2) WHERE id = ?1 AND seq = ?3 RETURNING seq').bind(user.id, body, since),
  ])
  return results.length ? json(`{"seq":${results[0].seq}}`) : json('{}', 409)
}
