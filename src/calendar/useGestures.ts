import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { get } from '../data/store'
import type { CalEvent } from '../data/types'
import { addDays, atMinutes, daysBetween, HOUR, MIN } from '../lib/dates'
import { glide, swipeSteps } from '../lib/swipe'

/*
 * One recogniser for the whole calendar, mouse and touch.
 *
 * Any element with data-zone is a surface that maps a point to a time:
 *   data-zone="time"  columns are days, height is 24 hours
 *   data-zone="days"  a grid of whole days (month view, all-day row)
 * What is on the screen is measured on the element with data-current="time" or
 * "days", which has data-start (first day), data-cols and data-rows. A track
 * moves with a swipe; data-steps says how many days fit across it, 1 if it
 * turns whole pages. Events carry data-ev, and data-edge="end" marks the resize handle.
 *
 * Mouse: drag moves at once. Touch: long press picks up, a quick horizontal
 * drag swipes, vertical drags are left to native scrolling. A swipe glides on
 * by its speed, and a finger can catch the track while it still moves.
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
  drop(d: Drag, touch: boolean): void
  tapEmpty(zone: Zone, time: number, touch: boolean): void
  locked(): void
  /** A page on (1) or back (-1). */
  turn(dir: number): void
  /** By days. */
  slide(n: number): void
  /** A swipe is on its way over this many days. */
  ahead(n: number): void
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
    let x0 = 0, y0 = 0, x = 0, y = 0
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
    let offset = 0 // where the track is, in pixels
    let caught = 0 // where it was when the finger came down
    let trail: { t: number; x: number }[] = []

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
        flushSync(() => h.current.turn(dir))
        updateDrag()
      }
    }

    const tracks = () => el.querySelectorAll<HTMLElement>('.track')
    const place = (dx: number, ms = 0, curve = '') => {
      offset = dx
      tracks().forEach(t => {
        t.style.transition = ms ? `transform ${ms}ms ${curve}` : ''
        t.style.transform = dx ? `translate3d(${dx}px,0,0)` : ''
      })
    }

    const steps = () => Number(tracks()[0]?.dataset.steps ?? 1)
    const stepWidth = () => (tracks()[0]?.clientWidth || 1) / steps()

    const shown = () => el.querySelector<HTMLElement>('[data-current]')?.dataset.start

    /** Takes the days that went by as passed. New days and the moved track land in the same frame. */
    function pass(n: number) {
      if (n) flushSync(() => h.current.slide(n))
      place(offset + n * stepWidth())
    }

    function endSwipe(n: number, v = 0) {
      const from = shown()
      const to = -n * stepWidth()
      const { ms, curve } = glide(Math.abs(to - offset), v)
      const wait = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms
      place(to, wait, curve)
      if (Math.abs(n) > steps()) h.current.ahead(n)
      clearTimeout(settleTimer)
      settle = () => {
        clearTimeout(settleTimer)
        settle = null
        // Today or an arrow key may have led somewhere else meanwhile.
        if (shown() === from) pass(n)
        else h.current.ahead(0)
        place(0)
      }
      settleTimer = window.setTimeout(settle, wait)
    }

    /** Stops the track where it is now. */
    function hold() {
      clearTimeout(settleTimer)
      settle = null
      const [track] = tracks()
      if (!track) return
      offset = new DOMMatrix(getComputedStyle(track).transform).m41
      pass(Math.round(-offset / stepWidth()))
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
      const target = e.target as HTMLElement
      const caughtMoving = (settle || offset) && e.pointerType !== 'mouse' && target.closest('.track')
      if (caughtMoving) hold()
      else if (settle) settle()
      else if (offset) {
        hold()
        place(0)
      }
      suppressClick = false
      const z = target.closest<HTMLElement>('[data-zone]')
      const ev = target.closest<HTMLElement>('[data-ev]')
      const control = !ev && target.closest('button, a, select')
      touch = e.pointerType !== 'mouse'
      if (!touch && (!z || control)) return
      pointer = e.pointerId
      x = x0 = e.clientX
      y = y0 = e.clientY
      caught = offset
      trail = [{ t: e.timeStamp, x }]
      if (caughtMoving) {
        suppressClick = true
        mode = 'swipe'
        return
      }
      mode = 'pending'
      zone = (z?.dataset.zone as Zone) ?? 'days'
      hit = { event: ev ? get('events', ev.dataset.ev) : undefined, edge: !!target.closest('[data-edge]') }
      if (touch && z && !control) pressTimer = window.setTimeout(startDrag, LONG_PRESS)
    }

    function move(e: PointerEvent) {
      if (e.pointerId !== pointer) return
      x = e.clientX
      y = e.clientY
      trail.push({ t: e.timeStamp, x })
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
      if (mode === 'swipe') place(caught + dx)
      if (mode === 'drag') {
        moved ||= Math.hypot(dx, dy) > 6
        if (moved) updateDrag()
      }
    }

    function up(e: PointerEvent) {
      if (e.pointerId !== pointer) return
      if (mode === 'swipe') {
        // Not the last move: browsers guess ahead of the finger there.
        place(caught + e.clientX - x0)
        const recent = trail.find(p => e.timeStamp - p.t < 100)
        const v = recent ? (e.clientX - recent.x) / Math.max(16, e.timeStamp - recent.t) : 0
        endSwipe(swipeSteps(offset, v, stepWidth(), steps()), v)
      } else if (mode === 'drag' && drag) {
        const { event } = drag
        const changed = !event || drag.start !== event.start || drag.end !== event.end
        if (changed) h.current.drop(drag, touch)
      } else if (mode === 'pending' && !hit.event && !(e.target as HTMLElement).closest('button, a, select')) {
        const at = locate()
        if ((e.target as HTMLElement).closest('[data-zone]')) h.current.tapEmpty(zone, at, touch)
      }
      reset()
    }

    function cancel(e: PointerEvent) {
      if (e.pointerId !== pointer) return
      if (mode === 'swipe') endSwipe(Math.round(-offset / stepWidth()))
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

    /** A touchpad moves the track itself; when it stops, so does the track, at the nearest day. */
    function pan(d: number) {
      if (settle) hold()
      place(offset - d)
      const w = stepWidth()
      if (Math.abs(offset) > (steps() - 1) * w) pass(Math.trunc(-offset / w))
      clearTimeout(settleTimer)
      settleTimer = window.setTimeout(() => endSwipe(swipeSteps(offset, 0, w, steps())), 120)
    }

    function wheel(e: WheelEvent) {
      if (e.ctrlKey) {
        e.preventDefault()
        h.current.zoom(Math.exp(-e.deltaY / 400), e.clientY)
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault()
        if (steps() > 1) {
          if (mode === 'idle') pan(e.deltaX * (e.deltaMode ? 16 : 1))
          return
        }
        if (e.timeStamp < wheelLock) return
        wheelX = e.timeStamp - wheelAt > 200 ? e.deltaX : wheelX + e.deltaX
        wheelAt = e.timeStamp
        if (Math.abs(wheelX) < 80) return
        h.current.turn(Math.sign(wheelX))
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
