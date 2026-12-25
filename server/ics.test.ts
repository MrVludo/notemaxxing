import { expect, test } from 'vitest'
import { fetchIcs } from './ics'

const CAL = 'BEGIN:VCALENDAR\r\nEND:VCALENDAR'
const site = (pages: Record<string, () => Response>) => (async (url: URL) => pages[url.href]?.() ?? new Response('', { status: 404 })) as unknown as typeof fetch

test('follows webcal links and redirects', async () => {
  const get = site({
    'https://a.fi/cal': () => new Response(null, { status: 302, headers: { location: 'https://b.fi/x.ics' } }),
    'https://b.fi/x.ics': () => new Response(CAL),
  })
  expect(await fetchIcs('webcal://a.fi/cal', get)).toBe(CAL)
  expect(await fetchIcs('https://a.fi:443/cal', get)).toBe(CAL)
})

test('stays out of private networks, also through redirects', async () => {
  const get = site({ 'https://a.fi/': () => new Response(null, { status: 302, headers: { location: 'https://192.168.0.1/' } }) })
  for (const url of ['https://localhost/', 'https://127.0.0.1/', 'https://[::1]/', 'https://nas.local/', 'https://a.fi:8080/', 'file:///etc/passwd', 'https://a.fi/'])
    await expect(fetchIcs(url, get), url).rejects.toThrow('can’t be used')
})

test('explains what is wrong with a link', async () => {
  const get = site({ 'https://a.fi/page': () => new Response('<html>') })
  await expect(fetchIcs('hello', get)).rejects.toThrow('isn’t a link')
  await expect(fetchIcs('https://a.fi/page', get)).rejects.toThrow('no calendar')
  await expect(fetchIcs('https://a.fi/gone', get)).rejects.toThrow('404')
})
