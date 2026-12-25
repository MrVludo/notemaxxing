/*
 * Browsers may not read a calendar from another site, so the server fetches it.
 * Uses only web standards, because it runs in a Cloudflare worker.
 */

const MAX_BYTES = 5_000_000
const MAX_REDIRECTS = 3

export class IcsError extends Error {}

function checkUrl(input: string): URL {
  let url: URL
  try {
    url = new URL(input.trim().replace(/^(webcal|http):/i, 'https:'))
  } catch {
    throw new IcsError('That isn’t a link. Copy the whole address, starting with https.')
  }
  // Only public sites by name: the server must not be a way into a private network.
  const host = url.hostname
  const isPrivate = !host.includes('.') || /^[\d.]+$/.test(host) || host.startsWith('[') || /\.(local|localhost|internal|lan)$/i.test(host)
  if (url.protocol !== 'https:' || isPrivate || (url.port && url.port !== '443')) throw new IcsError('This link can’t be used. It has to be a public https address.')
  return url
}

export async function fetchIcs(input: string, get: typeof fetch = fetch): Promise<string> {
  let url = checkUrl(input)
  for (let i = 0; i <= MAX_REDIRECTS; i++) {
    let res: Response
    try {
      res = await get(url, { redirect: 'manual', headers: { accept: 'text/calendar' }, signal: AbortSignal.timeout(15_000) })
    } catch {
      throw new IcsError(`${url.hostname} didn’t answer. Try again in a moment.`)
    }
    const next = res.headers.get('location')
    if (res.status >= 300 && res.status < 400 && next) {
      url = checkUrl(new URL(next, url).href)
      continue
    }
    if (!res.ok) throw new IcsError(`${url.hostname} refused the link (${res.status}). It may have expired; create a new one there.`)
    const text = await readLimited(res)
    if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text)) throw new IcsError('There is no calendar behind this link. Look for a sharing or iCal link.')
    return text
  }
  throw new IcsError('This link redirects too many times.')
}

async function readLimited(res: Response) {
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength
    if (size > MAX_BYTES) throw new IcsError('This calendar is too large.')
    text += decoder.decode(chunk, { stream: true })
  }
  return text + decoder.decode()
}
