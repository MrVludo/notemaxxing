import { expect, test } from 'vitest'
import { colorStyle, hexToOklch } from './color'

test('converts to OKLCH', () => {
  const red = hexToOklch('#ff0000')
  expect(red.l).toBeCloseTo(0.628, 2)
  expect(red.c).toBeCloseTo(0.258, 2)
  expect(red.h).toBeCloseTo(29.2, 0)
  expect(hexToOklch('#808080').c).toBeCloseTo(0, 3)
})

test('brown is not just orange: the lightness is kept', () => {
  const brown = colorStyle('#7a4a1e') as Record<string, number>
  const orange = colorStyle('#ff9c40') as Record<string, number>
  expect(orange['--l'] - brown['--l']).toBeGreaterThan(0.2)
})
