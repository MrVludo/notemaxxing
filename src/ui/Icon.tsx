const PATHS = {
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  book: 'M5 4h13v16H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h11M9 4v12',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4 4',
  plus: 'M12 5v14M5 12h14',
  left: 'M14.5 6l-6 6 6 6',
  right: 'M9.5 6l6 6-6 6',
  note: 'M6 4h8l4 4v12H6zM14 4v4h4M9 12h6M9 16h6',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  hide: 'M4 12s3-6 8-6 8 6 8 6-3 6-8 6-8-6-8-6zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM5 19L19 5',
  bell: 'M6 17V11a6 6 0 0 1 12 0v6l2 1.5H4zM10 21h4',
  edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  pin: 'M12 21s6-6 6-11a6 6 0 0 0-12 0c0 5 6 11 6 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  close: 'M6 6l12 12M18 6L6 18',
  bullets: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  numbers: 'M10 6h10M10 12h10M10 18h10M4 4.5l1.5-.5v4.5M4 15.5c0-2 3-2 3 0 0 1.5-3 2-3 4h3',
  tasks: 'M4 5h5v5H4zM4 14h5v5H4zM13 7h7M13 16h7',
  quote: 'M5 5v14M10 7h10M10 12h10M10 17h6',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
  undo: 'M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-4',
  settings: 'M10.2 5.5l.3-2.4h3l.3 2.4 1.5.7 1.9-1.5 2.1 2.1-1.5 1.9.7 1.5 2.4.3v3l-2.4.3-.7 1.5 1.5 1.9-2.1 2.1-1.9-1.5-1.5.7-.3 2.4h-3l-.3-2.4-1.5-.7-1.9 1.5-2.1-2.1 1.5-1.9-.7-1.5-2.4-.3v-3l2.4-.3.7-1.5-1.5-1.9 2.1-2.1 1.9 1.5zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z',
  redo: 'M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h4',
}

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
