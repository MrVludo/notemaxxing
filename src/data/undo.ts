import { deleteCourse, deleteEvents } from './actions'
import { takeBack } from './merge'
import { get, put, raw, record, remove, TABLES, type Change } from './store'
import type { TableName } from './types'

/** Something done here that can be taken back. `what` says it in the past: "Event moved". */
export interface Step {
  what: string
  changes: Change[]
}

const MOST = 50
let done: Step[] = []
let undone: Step[] = []

/** Does something in a way that Ctrl+Z can take back. */
export function act(what: string, run: () => void): Step {
  const step = { what, changes: record(run) }
  if (step.changes.length) {
    done = [...done.slice(1 - MOST), step]
    undone = []
  }
  return step
}

/** The step back is a step too: it can be taken back itself. */
function revert({ what, changes }: Step): Step {
  return {
    what,
    changes: record(() => {
      const back = (table: TableName) =>
        changes.filter(c => c.table === table).flatMap(({ before, after }) => takeBack(before, after, raw(table, after.id)!) ?? [])
      const rows = TABLES.map(t => [t, back(t)] as const)
      for (const [table, all] of rows) put(table, all.filter(r => !r.deleted) as never[])
      // What goes away goes the usual way, so that notes written meanwhile stay.
      const gone = (table: TableName) => rows.find(([t]) => t === table)![1].filter(r => r.deleted).map(r => r.id)
      deleteEvents(gone('events').flatMap(id => get('events', id) ?? []))
      gone('courses').forEach(deleteCourse)
      remove('calendars', gone('calendars'))
    }),
  }
}

/** Takes back a step, by default the last one. */
export function undo(step = done.at(-1)) {
  if (!step || !done.includes(step)) return
  done = done.filter(s => s !== step)
  const back = revert(step)
  undone.push(back)
  return back
}

export function redo() {
  const step = undone.pop()
  if (!step) return
  const again = revert(step)
  done.push(again)
  return again
}
