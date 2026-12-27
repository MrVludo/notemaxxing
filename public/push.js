// Part of the service worker: shows reminders, also when the app is closed.
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
const date = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

function when({ start, allDay, due }) {
  const midnight = t => new Date(t).setHours(0, 0, 0, 0)
  // An all-day event is a date, maybe counted in another time zone: midnightHere() in src/lib/dates.ts.
  if (allDay && midnight(start) !== start) {
    const d = new Date(start + 13 * 3_600_000)
    start = new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime()
  }
  const days = Math.round((midnight(start) - midnight(Date.now())) / 86_400_000)
  const name = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : date.format(start)
  const day = due && (days === 0 || days === 1) ? name.toLowerCase() : name
  if (allDay) return due ? `Due ${day}` : day
  const minutes = Math.round((start - Date.now()) / 60_000)
  const time = days === 0 ? clock.format(start) : `${day}, ${clock.format(start)}`
  const left = minutes > 0 && minutes <= 90 ? ` (in ${minutes} min)` : ''
  return `${due ? 'Due ' : ''}${time}${left}`
}

self.addEventListener('push', e => {
  const r = e.data.json()
  const test = r.id === 'test'
  e.waitUntil(self.registration.showNotification(r.title, {
    body: test ? 'They arrive like this, even when the app is closed.' : [when(r), r.place].filter(Boolean).join(', '),
    tag: `${r.id} ${r.at}`, // the same one sent twice replaces itself
    icon: '/icon-192.png',
    timestamp: r.start,
    data: test ? '/' : `/event/${encodeURIComponent(r.id)}`,
  }))
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' })
    if (!open) return self.clients.openWindow(e.notification.data)
    await open.focus().catch(() => {}) // the page can still be told where to go
    open.postMessage({ open: e.notification.data })
  })())
})
