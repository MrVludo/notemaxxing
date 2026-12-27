import { expect, test } from 'vitest'
import { colorStyle, hexToOklch, markColors, toHex } from './color'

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

test('there and back again', () => {
  for (const hex of ['#ff0000', '#7a4a1e', '#3f7fbf', '#808080', '#ffffff']) {
    const { l, c, h } = hexToOklch(hex)
    expect(toHex(l, c, h)).toBe(hex)
  }
})

test('colours for the widget: light paper with dark ink by day, the other way round by night', () => {
  const light = (hex: string) => hexToOklch(hex).l
  for (const color of [undefined, 25, 145, '#7a4a1e', '#ffee99']) {
    const { paper, ink } = markColors(color, false)
    expect(light(paper[0]) - light(ink[0])).toBeGreaterThan(0.4)
    expect(light(ink[1]) - light(paper[1])).toBeGreaterThan(0.4)
    const solid = markColors(color, true)
    expect(Math.abs(light(solid.paper[0]) - light(solid.ink[0]))).toBeGreaterThan(0.35)
    expect(Math.abs(light(solid.paper[1]) - light(solid.ink[1]))).toBeGreaterThan(0.35)
  }
})
