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

/** The highlighters of styles.css as "#rrggbb", by day and by night, for places without styles. */
export function markColors(color: Color | undefined, solid: boolean) {
  const { '--h': h, '--c': c, '--l': l } = colorStyle(color) as { '--h': number; '--c': number; '--l': number }
  const soft = Math.min(c, 1.4)
  return solid
    ? { paper: [toHex(0.52 + l, 0.16 * c, h), toHex(0.76 + 0.4 * l, 0.13 * c, h)], ink: [toHex(l > 0.16 ? 0.24 : 0.99, 0.01, 250), toHex(0.24, 0.02, 250)] }
    : { paper: [toHex(0.89 + 0.12 * l, 0.085 * soft, h), toHex(0.38 + 0.12 * l, 0.075 * soft, h)], ink: [toHex(0.31, 0.09 * c, h), toHex(0.94, 0.04 * c, h)] }
}

/** OKLCH to "#rrggbb"; what a screen can't show is cut off, as browsers do. */
export function toHex(L: number, C: number, H: number) {
  const a = C * Math.cos((H * Math.PI) / 180)
  const b = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const hex = (v: number) => {
    const x = Math.min(1, Math.max(0, v))
    return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0')
  }
  return `#${hex(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)}${hex(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)}${hex(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)}`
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
