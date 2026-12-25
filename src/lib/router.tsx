import type { AnchorHTMLAttributes, MouseEvent } from 'react'
import { createValue } from './value'

const path = createValue(location.pathname)

type Visit = (to: string, from: string, sameTab: boolean) => void
const visitors = new Set<Visit>()
/** Called right before another page is shown. */
export const onVisit = (f: Visit) => void visitors.add(f)

function show(sameTab = false) {
  const from = path.get()
  if (from !== location.pathname) visitors.forEach(f => f(location.pathname, from, sameTab))
  path.set(location.pathname)
}
addEventListener('popstate', () => show())

interface Options {
  replace?: boolean
  /** Show it in place of the note that is open now instead of in a tab of its own. */
  sameTab?: boolean
}

export function navigate(to: string, { replace, sameTab }: Options = {}) {
  if (to === location.pathname) return
  history[replace ? 'replaceState' : 'pushState']({ from: replace ? history.state?.from : location.pathname }, '', to)
  show(sameTab)
}

/** Steps back in the history where that leads to the same page, so the back gesture of the phone stays in order. */
export function returnTo(to: string) {
  if (history.state?.from === to) history.back()
  else navigate(to)
}

export const usePath = path.use

/** Path split into decoded segments: "/course/abc" -> ["course", "abc"] */
export const segments = (p: string) => p.split('/').filter(Boolean).map(decodeURIComponent)

export function Link({ to, sameTab, onClick, ...rest }: { to: string; sameTab?: boolean } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(to, { sameTab })
  }
  return <a href={to} onClick={click} {...rest} />
}
