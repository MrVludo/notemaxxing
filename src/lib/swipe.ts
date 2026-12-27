const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * How many columns a swipe moves the calendar on (or back, if negative). It goes as far as it was
 * pulled, and glides on by the square of its speed: a nudge turns a day, a hard push a week or more.
 * `dx` is in pixels, `v` in pixels per millisecond, `steps` is how many columns the screen has.
 */
export function swipeSteps(dx: number, v: number, width: number, steps: number): number {
  let n = -Math.round((dx + 150 * v * Math.abs(v)) / width)
  if (!n && Math.abs(v) > 0.35 && Math.abs(dx) > 24) n = -Math.sign(v)
  if (!n && Math.abs(dx) / width > 0.35 && v * dx >= 0) n = -Math.sign(dx)
  const most = steps === 1 ? 1 : steps * 3
  return clamp(n, -most, most) || 0
}

/** The way to where it stops: starts as fast as the finger was and slows down. */
export function glide(rest: number, v: number): { ms: number; curve: string } {
  const fast = Math.abs(v) > 0.2 && rest > 1
  const ms = fast ? clamp((2.5 * rest) / Math.abs(v), 220, 900) : 220
  const slope = fast ? clamp((Math.abs(v) * ms) / rest, 1, 4) : 3
  return { ms, curve: `cubic-bezier(.25,${(slope / 4).toFixed(2)},.35,1)` }
}
