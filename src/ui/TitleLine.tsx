import type { Quick } from '../lib/quick'

interface Props {
  value: string
  onChange(value: string): void
  marks: Quick['marks']
  placeholder: string
}

/** The title, which may say more: what was understood is marked. Grows with the text; Enter saves. */
export function TitleLine({ value, onChange, marks, placeholder }: Props) {
  let at = 0
  const parts = marks.flatMap(m => {
    const plain = value.slice(at, m.from)
    at = m.to
    return [plain, <mark key={m.from}>{value.slice(m.from, m.to)}</mark>]
  })
  return (
    <div className="title-line">
      {/* Under the field, with the same text at the same place. */}
      <div aria-hidden="true">{parts}{value.slice(at)}{' '}</div>
      <textarea
        value={value}
        onChange={e => onChange(e.target.value.replace(/\s*\n\s*/g, ' '))}
        onKeyDown={e => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
          e.preventDefault()
          e.currentTarget.form!.requestSubmit()
        }}
        rows={1} enterKeyHint="done" placeholder={placeholder} aria-label="Title" autoFocus
      />
    </div>
  )
}
