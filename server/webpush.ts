/*
 * Web Push: a message encrypted for one browser (RFC 8291) and signed by this server (RFC 8292).
 * The push service of the browser passes it on without being able to read it.
 */

export interface Device {
  endpoint: string
  p256dh: string
  auth: string
}
export interface PushKey {
  /** Uncompressed point, base64url: what browsers want to see when they subscribe. */
  public: string
  /** JWK as text. */
  private: string
}

const EC = { name: 'ECDH', namedCurve: 'P-256' }
const SIGN = { name: 'ECDSA', namedCurve: 'P-256' }

export const toBase64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const fromBase64Url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const utf8 = (s: string) => new TextEncoder().encode(s)

function join(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

async function hkdf(salt: Uint8Array<ArrayBuffer>, secret: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8))
}

const newKeys = (algorithm: EcKeyGenParams, uses: KeyUsage[]) => crypto.subtle.generateKey(algorithm, true, uses) as Promise<CryptoKeyPair>

/** The key pair and salt are new for every message; tests pass the ones from the standard. */
export async function encrypt(text: string, device: Pick<Device, 'p256dh' | 'auth'>, keys?: CryptoKeyPair, salt = crypto.getRandomValues(new Uint8Array(16))) {
  keys ??= await newKeys(EC, ['deriveBits'])
  const theirs = fromBase64Url(device.p256dh)
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))
  const shared = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, EC, false, []) }, keys.privateKey, 256))
  const secret = await hkdf(fromBase64Url(device.auth), shared, join(utf8('WebPush: info\0'), theirs, ours), 32)
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, secret, utf8('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt'])
  const iv = await hkdf(salt, secret, utf8('Content-Encoding: nonce\0'), 12)
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(utf8(text), new Uint8Array([2]))) // 2 ends the last record
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, new Uint8Array(sealed))
}

export async function newPushKey(): Promise<PushKey> {
  const keys = await newKeys(SIGN, ['sign', 'verify'])
  return {
    public: toBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey))),
    private: JSON.stringify(await crypto.subtle.exportKey('jwk', keys.privateKey)),
  }
}

async function authorization(endpoint: string, key: PushKey, contact: string, now: number) {
  const part = (o: object) => toBase64Url(utf8(JSON.stringify(o)))
  const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`
  const signer = await crypto.subtle.importKey('jwk', JSON.parse(key.private) as JsonWebKey, SIGN, false, ['sign'])
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, utf8(text))
  return `vapid t=${text}.${toBase64Url(new Uint8Array(signature))}, k=${key.public}`
}

export async function pushRequest(device: Device, text: string, key: PushKey, contact: string, ttl: number, now = Date.now()) {
  return new Request(device.endpoint, {
    method: 'POST',
    headers: {
      authorization: await authorization(device.endpoint, key, contact, now),
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      ttl: String(Math.max(0, Math.round(ttl))),
      urgency: 'high', // or a sleeping phone gets it only when it wakes up
    },
    body: await encrypt(text, device),
  })
}

/** The address comes from the browser, so only real push services are accepted. */
export function isPushService(endpoint: unknown): endpoint is string {
  if (typeof endpoint !== 'string' || endpoint.length > 2000 || !URL.canParse(endpoint)) return false
  const { protocol, hostname, port } = new URL(endpoint)
  return protocol === 'https:' && !port && (
    ['fcm.googleapis.com', 'web.push.apple.com'].includes(hostname) || /\.(push\.services\.mozilla|notify\.windows|push\.apple)\.com$/.test(hostname)
  )
}
