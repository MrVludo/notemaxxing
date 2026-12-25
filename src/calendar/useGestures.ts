import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { get } from '../data/store'
import type { CalEvent } from '../data/types'
import { addDays, atMinutes, daysBetween, HOUR, MIN } from '../lib/dates'

/*
 * One recogniser for the whole calendar, mouse and touch.
 *
 * Any element with data-zone is a surface that maps a point to a time:
 *   data-zone="time"  columns are days, height is 24 hours
 *   data-zone="days"  a grid of whole days (month view, all-day row)
 * What is on the screen is measured on the element with data-current="time" or
 * "days", which has data-start (first day), data-cols and data-rows. A track
 * moves with a swipe; data-steps says how many steps fit across it. Events
 * carry data-ev, and data-edge="end" marks the resize handle.
 *
 * Mouse: drag moves at once. Touch: long press picks up, a quick horizontal
 * drag swipes pages, vertical drags are left to native scrolling.
 */

export type Zone = 'time' | 'days'

export interface Drag {
  mode: 'move' | 'end' | 'create'
  zone: Zone
  event?: CalEvent
  start: number
  end: number
}

export interface GestureHandlers {
  setGhost(d: Drag | null): void
  drop(d: Drag): void
  tapEmpty(zone: Zone, time: number, touch: boolean): void
  locked(): void
  flip(steps: number): void
  zoom(factor: number, clientY: number): void
}

const SNAP = 15 * MIN
const LONG_PRESS = 320
const EDGE = 28
const snap = (t: number) => Math.round(t / SNAP) * SNAP
const snapDown = (t: number) => Math.floor(t / SNAP) * SNAP
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function useGestures(root: RefObject<HTMLElement | null>, handlers: GestureHandlers) {
  const h = useRef(handlers)
  useLayoutEffect(() => {
    h.current = handlers
  })

  useEffect(() => {
    const el = root.current!
    let mode: 'idle' | 'pending' | 'swipe' | 'drag' = 'idle'
    let pointer = -1
    let touch = false
    let x0 = 0, y0 = 0, x = 0, y = 0, t0 = 0
    let zone: Zone = 'time'
    let hit: { event?: CalEvent; edge: boolean } = { edge: false }
    let drag: Drag | null = null
    let grab = 0 // offset between the pointer and the start of what is dragged
    let moved = false
    let suppressClick = false
    let pressTimer = 0
    let settleTimer = 0
    let settle: (() => void) | null = null
    let frame = 0
    let pinch = 0
    let edgeSince = 0

    const zoneEl = () => el.querySelector<HTMLElement>(`[data-current="${zone}"]`)

    /** Time under a point (by default the pointer), clamped to the visible page. */
    function locate(px = x, py = y): number {
      const z = zoneEl()
      if (!z) return Date.now()
      const r = z.getBoundingClientRect()
      const cols = Number(z.dataset.cols)
      const rows = Number(z.dataset.rows)
      const col = clamp(Math.floor(((px - r.left) / r.width) * cols), 0, cols - 1)
      const fy = clamp((py - r.top) / r.height, 0, 0.9999)
      const row = zone === 'days' ? Math.floor(fy * rows) : 0
      const day = addDays(Number(z.dataset.start), row * cols + col)
      return zone === 'days' ? day : atMinutes(day, fy * 1440)
    }

    function startDrag() {
      suppressClick = true
      const at = locate(x0, y0) // where it was pressed, not where it has got to since
      const { event, edge } = hit
      if (event?.calendarId) {
        mode = 'idle'
        h.current.locked()
        return
      }
      mode = 'drag'
      moved = false
      el.setPointerCapture(pointer)
      if (event) {
        drag = { mode: edge ? 'end' : 'move', zone, event, start: event.start, end: event.end }
        grab = zone === 'days' ? daysBetween(event.start, at) : at - event.start
      } else if (zone === 'days') {
        drag = { mode: 'create', zone, start: at, end: addDays(at, 1) }
        grab = at
      } else {
        const start = snapDown(at)
        drag = { mode: 'create', zone, start, end: start + (touch ? HOUR : SNAP) }
        grab = start
      }
      if (touch) navigator.vibrate?.(12)
      h.current.setGhost(drag)
      frame = requestAnimationFrame(autoScroll)
    }

    function updateDrag() {
      if (!drag) return
      const at = locate()
      const { event } = drag
      let { start, end } = drag
      if (drag.mode === 'create') {
        if (zone === 'days') {
          start = Math.min(at, grab)
          end = addDays(Math.max(at, grab), 1)
        } else if (moved) {
          start = Math.min(grab, snapDown(at))
          end = Math.max(grab, snapDown(at)) + SNAP
        }
      } else if (drag.mode === 'end') {
        end = Math.max(start + SNAP, snap(at))
      } else if (zone === 'days') {
        const n = daysBetween(event!.start, at) - grab
        start = addDays(event!.start, n)
        end = addDays(event!.end, n)
      } else {
        start = snap(at - grab)
        end = start + event!.end - event!.start
      }
      if (start === drag.start && end === drag.end) return
      drag = { ...drag, start, end }
      h.current.setGhost(drag)
    }

    /** While dragging: scroll near the top and bottom, turn the page at the sides. */
    function autoScroll(now: number) {
      if (mode !== 'drag') return
      frame = requestAnimationFrame(autoScroll)
      if (!moved) return
      const s = el.querySelector<HTMLElement>('[data-scroller]')
      if (s && zone === 'time') {
        const r = s.getBoundingClientRect()
        const speed = Math.min(0, y - r.top - 40) + Math.max(0, y - r.bottom + 40)
        if (speed) {
          s.scrollTop += clamp(speed / 3, -14, 14)
          updateDrag()
        }
      }
      const r = zoneEl()?.getBoundingClientRect()
      if (!r || drag?.mode !== 'move') return
      const dir = x < r.left + EDGE ? -1 : x > r.right - EDGE ? 1 : 0
      if (!dir) edgeSince = 0
      else if (!edgeSince) edgeSince = now
      else if (now - edgeSince > 650) {
        edgeSince = now
        flushSync(() => h.current.flip(dir))
        updateDrag()
      }
    }

    const tracks = () => el.querySelectorAll<HTMLElement>('.track')
    const place = (dx: number, ms = 0) =>
      tracks().forEach(t => {
        t.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.8,.3,1)` : ''
        t.style.transform = dx ? `translate3d(${dx}px,0,0)` : ''
      })

    const steps = () => Number(tracks()[0]?.dataset.steps ?? 1)
    const stepWidth = () => (tracks()[0]?.clientWidth || 1) / steps()

    function endSwipe(n: number) {
      const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220
      place(-n * stepWidth(), ms)
      settle = () => {
        clearTimeout(settleTimer)
        settle = null
        // New pages and the reset transform land in the same frame.
        if (n) flushSync(() => h.current.flip(n))
        place(0)
      }
      settleTimer = window.setTimeout(settle, ms)
    }

    function reset() {
      clearTimeout(pressTimer)
      cancelAnimationFrame(frame)
      if (drag) h.current.setGhost(null)
      drag = null
      edgeSince = 0
      mode = 'idle'
      pointer = -1
    }

    function down(e: PointerEvent) {
      if (mode !== 'idle' || pinch || (e.pointerType === 'mouse' && e.button)) return
      settle?.()
      suppressClick = false
      const target = e.target as HTMLElement
      const z = target.closest<HTMLElement>('[data-zone]')
      const ev = target.closest<HTMLElement>('[data-ev]')
      const control = !ev && target.closest('button, a, select')
      touch = e.pointerType !== 'mouse'
      if (!touch && (!z || control)) return
      pointer = e.pointerId
      x = x0 = e.clientX
      y = y0 = e.clientY
      t0 = e.timeStamp
      mode = 'pending'
      zone = (z?.dataset.zone as Zone) ?? 'days'
      hit = { event: ev ? get('events', ev.dataset.ev) : undefined, edge: !!target.closest('[data-edge]') }
      if (touch && z && !control) pressTimer = window.setTimeout(startDrag, LONG_PRESS)
    }

    function move(e: PointerEvent) {
      if (e.pointerId !== pointer) return
      x = e.clientX
      y = e.clientY
      const dx = x - x0
      const dy = y - y0
      if (mode === 'pending') {
        if (!touch && Math.hypot(dx, dy) > 4) {
          startDrag()
          moved = true
          updateDrag()
        } else if (touch && Math.hypot(dx, dy) > 9) {
          clearTimeout(pressTimer)
          suppressClick = true
          mode = Math.abs(dx) > Math.abs(dy) ? 'swipe' : 'idle'
          if (mode === 'idle') pointer = -1
        }
      }
      if (mode === 'swipe') place(dx)
      if (mode === 'drag') {
        moved ||= Math.hypot(dx, dy) > 6
        if (moved) updateDrag()
      }
    }

    function up(e: PointerEvent) {
      if (e.pointerId !== pointer) return
      if (mode === 'swipe') {
        // Not the last move: browsers guess ahead of the finger there.
        const dx = e.clientX - x0
        const far = Math.abs(dx) / stepWidth()
        const flick = Math.abs(dx) > 24 && Math.abs(dx) / Math.max(1, e.timeStamp - t0) > 0.35
        // The first step is easy to turn, more of them take a longer way.
        const n = clamp(Math.round(far), flick || far > 0.35 ? 1 : 0, steps())
        endSwipe(dx < 0 ? n : -n)
      } else if (mode === 'drag' && drag) {
        const { event } = drag
        const changed = !event || drag.start !== event.start || drag.end !== event.end
        if (changed) h.current.drop(drag)
      } else if (mode === 'pending' && !hit.event && !(e.target as HTMLElement).closest('button, a, select')) {
        const at = locate()
        if ((e.target as HTMLElement).closest('[data-zone]')) h.current.tapEmpty(zone, at, touch)
      }
      reset()
    }

    function cancel(e: PointerEvent) {
      if (e.pointerId !== pointer) return
      if (mode === 'swipe') endSwipe(0)
      reset()
    }

    const click = (e: MouseEvent) => {
      if (!suppressClick) return
      suppressClick = false
      e.stopPropagation()
      e.preventDefault()
    }

    const distance = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    function touchStart(e: TouchEvent) {
      if (e.touches.length !== 2 || mode === 'drag') return
      if (mode === 'swipe') place(0)
      reset()
      suppressClick = true
      pinch = distance(e.touches)
    }
    function touchMove(e: TouchEvent) {
      if (mode === 'drag' || pinch) if (e.cancelable) e.preventDefault()
      if (!pinch || e.touches.length !== 2) return
      const d = distance(e.touches)
      h.current.zoom(d / pinch, (e.touches[0].clientY + e.touches[1].clientY) / 2)
      pinch = d
    }
    const touchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = 0
    }

    let wheelX = 0
    let wheelAt = 0
    let wheelLock = 0
    function wheel(e: WheelEvent) {
      if (e.ctrlKey) {
        e.preventDefault()
        h.current.zoom(Math.exp(-e.deltaY / 400), e.clientY)
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault()
        if (e.timeStamp < wheelLock) return
        wheelX = e.timeStamp - wheelAt > 200 ? e.deltaX : wheelX + e.deltaX
        wheelAt = e.timeStamp
        if (Math.abs(wheelX) < 80) return
        h.current.flip(Math.sign(wheelX))
        wheelX = 0
        wheelLock = e.timeStamp + 450
      }
    }

    // A long press picks an event up; its context menu must not open on top of that.
    const menu = (e: Event) => {
      if (!touch) return
      e.preventDefault()
      e.stopPropagation()
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && mode === 'drag' && reset()

    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', cancel)
    el.addEventListener('click', click, true)
    el.addEventListener('contextmenu', menu, true)
    el.addEventListener('touchstart', touchStart, { passive: true })
    el.addEventListener('touchmove', touchMove, { passive: false })
    el.addEventListener('touchend', touchEnd)
    el.addEventListener('touchcancel', touchEnd)
    el.addEventListener('wheel', wheel, { passive: false })
    // A mouse can be released outside the calendar.
    const lost = (e: PointerEvent) => mode === 'pending' && !el.contains(e.target as Node) && reset()
    addEventListener('pointerup', lost)
    addEventListener('keydown', key)
    return () => {
      reset()
      clearTimeout(settleTimer)
      removeEventListener('pointerup', lost)
      removeEventListener('keydown', key)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', cancel)
      el.removeEventListener('click', click, true)
      el.removeEventListener('contextmenu', menu, true)
      el.removeEventListener('touchstart', touchStart)
      el.removeEventListener('touchmove', touchMove)
      el.removeEventListener('touchend', touchEnd)
      el.removeEventListener('touchcancel', touchEnd)
      el.removeEventListener('wheel', wheel)
    }
  }, [root])
}
