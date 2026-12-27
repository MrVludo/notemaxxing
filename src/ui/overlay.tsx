import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { CalEvent, Calendar, Course } from '../data/types'
import { createValue } from '../lib/value'
import { Icon } from './Icon'

/** Edges of the element a menu belongs to. */
export type Anchor = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

export type DialogState =
  | { type: 'menu'; id: string; anchor: Anchor }
  /** `loose`: nobody chose the time, so a day without a time means the whole day. */
  | { type: 'event'; event: Partial<CalEvent>; loose?: boolean }
  | { type: 'course'; course?: Course }
  | { type: 'calendar'; calendar?: Calendar }
  | { type: 'search' }
  | { type: 'password' }
  | { type: 'tabs' }
  | null

export const dialog = createValue<DialogState>(null)
export const closeDialog = () => dialog.set(null)

interface DialogProps {
  title: string
  wide?: boolean
  /** Opens next to this place instead of the middle; on a phone it is a sheet anyway. */
  anchor?: Anchor
  children: ReactNode
}

export function Dialog({ title, wide, anchor, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const outside = useRef(false)
  useLayoutEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    d.style.left = d.style.top = ''
    if (!anchor || matchMedia('(max-width: 720px)').matches) return
    const { offsetWidth: w, offsetHeight: h } = d
    const fit = (v: number, size: number, room: number) => Math.max(8, Math.min(v, room - size - 8))
    const right = anchor.right + 6
    d.style.left = `${fit(right + w + 8 > innerWidth ? anchor.left - w - 6 : right, w, innerWidth)}px`
    d.style.top = `${fit(anchor.top, h, innerHeight)}px`
  }, [anchor])
  return (
    <dialog
      ref={ref}
      className={`dialog${wide ? ' wide' : ''}${anchor ? ' anchored' : ''}`}
      aria-label={title}
      onClose={closeDialog}
      // Closes on the click. Closing at the press would leave the rest of it, the click, to the page underneath.
      onPointerDown={e => (outside.current = e.target === ref.current)}
      onClick={e => outside.current && e.target === ref.current && ref.current.close()}
    >
      {/* The inner box covers the dialog, so only the backdrop hits the dialog itself. */}
      <div className="dialog-body">{children}</div>
      {/* Last, so that it does not take the focus when the dialog opens. */}
      <button className="icon-btn dialog-close" onClick={() => ref.current!.close()} aria-label="Close"><Icon name="close" /></button>
    </dialog>
  )
}

/* ---------- toast ---------- */

export interface Action {
  label: string
  run: () => void
}
interface Toast {
  text: string
  actions: Action[]
}
const toastValue = createValue<Toast | null>(null)
let timer = 0

export function toast(text: string, ...actions: Action[]) {
  clearTimeout(timer)
  toastValue.set({ text, actions })
  timer = window.setTimeout(() => toastValue.set(null), actions.length ? 7000 : 3500)
}

export function ToastHost() {
  const t = toastValue.use()
  return (
    <div className="toast-host" role="status">
      {t && (
        <div className="toast">
          <span>{t.text}</span>
          {t.actions.map(a => (
            <button key={a.label} onClick={() => {
              toastValue.set(null)
              a.run() // may show the next one
            }}>{a.label}</button>
          ))}
        </div>
      )}
    </div>
  )
}
