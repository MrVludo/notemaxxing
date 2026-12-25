# Notemaxxing

A calendar and lecture notes in one place, for university.

I study at Aalto University. I wanted a calendar with notes for myself and my friends that is faster than the usual apps and has nothing extra in it, so that studying is easier and more structured. It shows what is coming up, and every lecture already has a place for its notes.

**Try it:** https://notemaxxing.notemaxxing.workers.dev. The calendar and the notes work without an account and stay in your browser. Sync, reminders and calendar links need signing in, which is only open to people I have invited.

## What it does

- **Calendar.** Day, three days, week and month. Drag to move, pinch to zoom, swipe to turn the page.
- **Timetable from the university.** Add a calendar link or an `.ics` file, and the lectures, exams and courses appear by themselves. Cleaning up the titles is made for Aalto's Sisu.
- **Notes for every lecture.** Open a lecture and write. The notes stay with it, also when the timetable changes, and are collected on the page of the course.
- **Deadlines and exams** stand out from everything else.
- **Reminders** on the phone and the computer, also when the app is closed.
- **Works offline** and syncs between devices.

What it leaves out on purpose: databases, page trees, templates, AI.

## How it is built

TypeScript, React and plain CSS, with [TipTap](https://tiptap.dev) as the editor. All data lives in memory and in the browser's own storage, so nothing on the screen waits for the network. A small Cloudflare Worker with a D1 database takes care of sync, signing in with Google and reminders.

## Run it yourself

You need [Node.js](https://nodejs.org) 22.

```
npm install
npm run dev
```

Then open http://localhost:5173. Everything except sync and reminders works right away.

`npm test` runs the tests and `npm run build` makes the production build. [CLAUDE.md](CLAUDE.md) describes how the code fits together.

## License

[MIT](LICENSE)
