import { expect, test } from 'vitest'
import { encrypt, fromBase64Url, isPushService, newPushKey, pushRequest, toBase64Url } from './webpush'

const PUBLIC = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'
const device = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }

test('encrypts exactly like the example in RFC 8291', async () => {
  const point = fromBase64Url(PUBLIC)
  const jwk = { kty: 'EC', crv: 'P-256', x: toBase64Url(point.slice(1, 33)), y: toBase64Url(point.slice(33)), ext: true }
  const load = (more: object, uses: KeyUsage[]) => crypto.subtle.importKey('jwk', { ...jwk, ...more }, { name: 'ECDH', namedCurve: 'P-256' }, true, uses)
  const keys = { publicKey: await load({}, []), privateKey: await load({ d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, ['deriveBits']) }
  const sealed = await encrypt('When I grow up, I want to be a watermelon', device, keys, fromBase64Url('DGv6ra1nlYgDCS1FRnbzlw'))
  expect(toBase64Url(sealed)).toBe(
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  )
})

test('the signature can be checked with the public key', async () => {
  const key = await newPushKey()
  const req = await pushRequest({ ...device, endpoint: 'https://fcm.googleapis.com/fcm/send/abc' }, 'hi', key, 'https://app.example', 90, 1_000_000)
  const [, head, claims, signature, open] = req.headers.get('authorization')!.match(/^vapid t=(.+)\.(.+)\.(.+), k=(.+)$/)!
  expect(JSON.parse(atob(claims))).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1000 + 12 * 3600, sub: 'https://app.example' })
  const checker = await crypto.subtle.importKey('raw', fromBase64Url(open), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, checker, fromBase64Url(signature), new TextEncoder().encode(`${head}.${claims}`))).toBe(true)
  expect(req.headers.get('ttl')).toBe('90')
})

test('messages go only to real push services', () => {
  const ok = ['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://db5p.notify.windows.com/w/?token=a', 'https://web.push.apple.com/a']
  const bad = ['http://fcm.googleapis.com/a', 'https://fcm.googleapis.com.evil.com/a', 'https://evilnotify.windows.com.evil/a', 'https://127.0.0.1/a', 'https://fcm.googleapis.com:8443/a', 'x', null]
  expect(ok.map(isPushService)).toEqual(ok.map(() => true))
  expect(bad.map(isPushService)).toEqual(bad.map(() => false))
})
