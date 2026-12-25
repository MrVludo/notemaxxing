import { useSyncExternalStore } from 'react'

/** A tiny observable value that components can subscribe to. */
export function createValue<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  const subscribe = (f: () => void) => {
    listeners.add(f)
    return () => void listeners.delete(f)
  }
  return {
    get: () => value,
    set(next: T) {
      value = next
      listeners.forEach(f => f())
    },
    use: () => useSyncExternalStore(subscribe, () => value),
  }
}
