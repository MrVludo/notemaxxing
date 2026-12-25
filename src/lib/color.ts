import type { CSSProperties } from 'react'
import type { Color } from '../data/types'

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)

/** "#rrggbb" to OKLCH, the colour space the styles are written in. */
export function hexToOklch(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    c: Math.hypot(x, y),
    h: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360,
  }
}

const vars = (h: number, c = 1, l = 0) => ({ '--h': h, '--c': c, '--l': l }) as CSSProperties

const NONE = vars(250, 0.15)
const custom = new Map<string, CSSProperties>()

/**
 * Sets what styles.css builds its highlighters from: hue, strength and how much lighter or
 * darker than usual. Shades for text and dark mode follow, so any colour stays readable.
 */
export function colorStyle(color?: Color): CSSProperties {
  if (color === undefined) return NONE
  if (typeof color === 'number') return vars(color)
  let style = custom.get(color)
  if (!style) {
    const { l, c, h } = hexToOklch(color)
    const round = (v: number) => Math.round(v * 1000) / 1000
    style = vars(round(h), round(c / 0.16), round(Math.max(-0.35, Math.min(0.35, l - 0.52))))
    custom.set(color, style)
  }
  return style
}
