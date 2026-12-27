import { useEffect, useState } from 'react'
import { get, put } from '../data/store'
import type { Note } from '../data/types'
import { toast } from '../ui/overlay'

/*
 * The editor is most of the code, so it is loaded apart. Not with lazy(): React keeps the
 * placeholder of a lazy component for 300 ms, even if the code has been here for long.
 */
let Editor: typeof import('./Editor').default | undefined
const load = () => import('./Editor').then(m => void (Editor = m.default))

/** Fetch the editor while the app is idle, so the first note opens at once. */
export const preloadEditor = () => (window.requestIdleCallback ?? setTimeout)(() => void load().catch(console.warn))

interface Props {
  noteId: string
  placeholder: string
  autoFocus?: boolean
  /** Row to create on the first keystroke; lecture notes do not exist before that. */
  create: () => Omit<Note, 'updatedAt' | 'text'>
}

export function NoteEditor({ noteId, placeholder, autoFocus, create }: Props) {
  const [, setLoaded] = useState(!!Editor)
  useEffect(() => {
    if (!Editor) load().then(() => setLoaded(true), () => toast('Couldn’t load the editor. Connect to the internet and open the note again.'))
  }, [])
  if (!Editor) return <div className="editor" />
  return (
    <Editor
      key={noteId}
      noteId={noteId}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onText={text => put('notes', [{ ...(get('notes', noteId) ?? create()), text }])}
    />
  )
}
