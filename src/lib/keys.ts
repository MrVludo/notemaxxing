/** The letter on the key, also with a Russian or another non-Latin layout. */
export const letter = (e: KeyboardEvent) =>
  /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : /^Key[A-Z]$/.test(e.code) ? e.code[3].toLowerCase() : e.key

/** Typing there has its own meaning of keys and its own undo. */
export const isTyping = (e: KeyboardEvent) =>
  !!(e.target as HTMLElement).closest?.('input:not([type=checkbox], [type=radio]), textarea, select, [contenteditable=true]')
