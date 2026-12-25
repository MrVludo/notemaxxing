import { expect, test } from 'vitest'
import type { Env } from './env.ts'
import worker from './worker.ts'

const files: Record<string, string> = { '/assets/app.js': 'text/javascript' }
const env = {
  // Like Cloudflare: an unknown address gets the page of the app.
  ASSETS: { fetch: async (req: Request) => new Response('', { headers: { 'content-type': files[new URL(req.url).pathname] ?? 'text/html; charset=utf-8' } }) },
} as unknown as Env

test('a missing script is an error, not the page of the app', async () => {
  const get = (path: string) => worker.fetch(new Request(`https://app.example${path}`), env)
  expect((await get('/assets/app.js')).status).toBe(200)
  expect((await get('/assets/old.js')).status).toBe(404)
})
