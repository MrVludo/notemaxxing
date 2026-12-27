import { afterEach, describe, expect, test, vi } from 'vitest'
import { midnightHere } from './dates'

const ZONES = ['Pacific/Honolulu', 'America/Los_Angeles', 'UTC', 'Europe/Rome', 'Europe/Helsinki', 'Asia/Kolkata', 'Asia/Tokyo', 'Pacific/Auckland']
const DATES = [[2026, 11, 27], [2026, 5, 20], [2027, 2, 28]] as const // the last one is a change to summer time

afterEach(() => vi.unstubAllEnvs())
const midnight = (zone: string, [y, m, d]: readonly [number, number, number]) => {
  vi.stubEnv('TZ', zone)
  return new Date(y, m, d).getTime()
}

describe('midnightHere', () => {
  test('the test really changes the time zone', () => {
    expect(midnight('Europe/Rome', DATES[0]) - midnight('Europe/Helsinki', DATES[0])).toBe(3_600_000)
  })

  test('a date stays the same in every time zone', () => {
    for (const date of DATES) for (const from of ZONES) for (const to of ZONES) {
      const written = midnight(from, date)
      const here = midnight(to, date)
      expect(midnightHere(written), `${date} from ${from} to ${to}`).toBe(here)
    }
  })

  test('midnight here never moves, even at the edge of the world', () => {
    for (const zone of [...ZONES, 'Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
      const here = midnight(zone, DATES[0])
      expect(midnightHere(here), zone).toBe(here)
    }
  })
})
