import { expect, test } from 'vitest'
import { glide, swipeSteps } from './swipe'

const WEEK = [47, 7] as const // width of a day on a phone, days on the screen

test('a slow pull stops at the nearest day', () => {
  expect(swipeSteps(-150, 0, ...WEEK)).toBe(3)
  expect(swipeSteps(150, 0, ...WEEK)).toBe(-3)
  expect(swipeSteps(-10, 0, ...WEEK)).toBe(0)
})

test('the harder the push, the further it goes', () => {
  const days = [0.4, 1, 1.5, 2, 6].map(v => swipeSteps(-50, -v, ...WEEK))
  expect(days).toEqual([2, 4, 8, 14, 21])
})

test('a push back wins over the pull before it', () => {
  expect(swipeSteps(-60, 1.2, ...WEEK)).toBeLessThan(0)
})

test('a day and a month turn one at a time', () => {
  expect(swipeSteps(-60, -3, 330, 1)).toBe(1)
  expect(swipeSteps(30, 0.5, 330, 1)).toBe(-1)
  expect(swipeSteps(-60, 0, 330, 1)).toBe(0)
})

test('it slows down for at most a second', () => {
  expect(glide(1000, 2).ms).toBe(900)
  expect(glide(20, 0).ms).toBe(220)
})
