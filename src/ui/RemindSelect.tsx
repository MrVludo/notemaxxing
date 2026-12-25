import { reminderSettings } from '../data/reminders'
import type { CalEvent } from '../data/types'
import { choices, describe, groupOf } from '../lib/reminders'

interface Props {
  event: Pick<CalEvent, 'allDay' | 'kind' | 'remind'>
  onChange(remind: number[] | undefined): void
}

/** When to remind of one event: the usual times, never, or one time of its own. */
export function RemindSelect({ event, onChange }: Props) {
  const usual = reminderSettings.use()[groupOf(event)]
  const { remind, allDay } = event
  return (
    <select aria-label="Reminder" value={remind ? remind[0] ?? 'none' : ''} onChange={e => {
      const v = e.target.value
      onChange(v === '' ? undefined : v === 'none' ? [] : [Number(v)])
    }}>
      <option value="">{usual.length ? `As usual: ${describe(usual, allDay).toLowerCase()}` : 'As usual: none'}</option>
      <option value="none">None</option>
      {[...choices(allDay)].map(([m, text]) => <option key={m} value={m}>{text}</option>)}
    </select>
  )
}
