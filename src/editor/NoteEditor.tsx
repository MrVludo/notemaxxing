import { lazy, Suspense } from 'react'
import { get, put } from '../data/store'
import type { Note } from '../data/types'

const load = () => import('./Editor')
const Editor = lazy(load)

/** Fetch the editor while the app is idle, so the first note opens at once. */
export const preloadEditor = () => (window.requestIdleCallback ?? setTimeout)(() => void load())

interface Props {
  noteId: string
  placeholder: string
  autoFocus?: boolean
  /** Row to create on the first keystroke; lecture notes do not exist before that. */
  create: () => Omit<Note, 'updatedAt' | 'text'>
}

export function NoteEditor({ noteId, placeholder, autoFocus, create }: Props) {
  return (
    <Suspense fallback={<div className="editor" />}>
      <Editor
        key={noteId}
        noteId={noteId}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onText={text => put('notes', [{ ...(get('notes', noteId) ?? create()), text }])}
      />
    </Suspense>
  )
}
