import { useEffect, useRef } from 'react'
import { HUES } from '../data/actions'
import { list } from '../data/store'
import type { Color } from '../data/types'
import { colorStyle } from '../lib/color'
import { Icon } from './Icon'

interface Props {
  value?: Color
  onChange: (color?: Color) => void
  /** Offers to have no colour of its own; this is what it looks like then. */
  inherit?: { label: string; color?: Color }
}

/** In the order of HUES. */
const NAMES = ['Blue', 'Red', 'Green', 'Violet', 'Amber', 'Turquoise', 'Pink', 'Olive', 'Indigo', 'Orange', 'Mint', 'Plum']

const isOwn = (c?: Color): c is string => typeof c === 'string'

/** Ready colours, own colours already in use, and a button to mix a new one. */
export function ColorPicker({ value, onChange, inherit }: Props) {
  const own = new Set([...list('courses').map(c => c.hue), ...list('events').map(e => e.hue), value].filter(isOwn))
  const swatch = (color: Color | undefined, label: string, look = color) => (
    <label key={color ?? 'inherit'} className={color === undefined ? 'swatch inherit' : 'swatch'} style={colorStyle(look)} title={label}>
      <input type="radio" name="color" checked={color === value} onChange={() => onChange(color)} aria-label={label} />
    </label>
  )
  return (
    <fieldset className="swatches">
      <legend>Colour</legend>
      {inherit && swatch(undefined, inherit.label, inherit.color)}
      {HUES.map((h, i) => swatch(h, NAMES[i]))}
      {[...own].map(c => swatch(c, `Own colour ${c}`))}
      <MixButton value={isOwn(value) ? value : '#3f7fbf'} onChange={onChange} />
    </fieldset>
  )
}

/** The colour window reports every movement, so pass on only where it comes to rest. */
function MixButton({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const pending = useRef<{ timer: ReturnType<typeof setTimeout>; send: () => void }>(undefined)
  const flush = () => {
    if (!pending.current) return
    clearTimeout(pending.current.timer)
    pending.current.send()
    pending.current = undefined
  }
  useEffect(() => flush, [])
  return (
    <label className="swatch mix" title="Mix your own colour">
      <Icon name="plus" />
      <input type="color" defaultValue={value} aria-label="Mix your own colour" onChange={e => {
        clearTimeout(pending.current?.timer)
        const color = e.target.value
        pending.current = { send: () => onChange(color), timer: setTimeout(flush, 120) }
      }} />
    </label>
  )
}
