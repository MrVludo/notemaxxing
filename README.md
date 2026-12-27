# Notemaxxing

A calendar and lecture notes in one place, for university.

I study at Aalto University. I wanted a calendar with notes for myself and my friends that is faster than the usual apps and has nothing extra in it, so that studying is easier and more structured. It shows what is coming up, and every lecture already has a place for its notes.

**Try it:** https://notemaxxing.osmekhin.cv. The calendar and the notes work without an account and stay in your browser. Sync, reminders and calendar links need signing in with Google. For now a new account also needs a password, which I give to people I know.

## What it does

- **Calendar.** Day, three days, week and month. Drag to move, pinch to zoom, swipe to move by days: the harder the push, the further it goes.
- **Timetable from the university.** Add a calendar link or an `.ics` file, and the lectures, exams and courses appear by themselves. Cleaning up the titles is made for Aalto's Sisu.
- **Notes for every lecture.** Open a lecture and write. The notes stay with it, also when the timetable changes, and are collected on the page of the course.
- **An event in one line.** Type "Physics lab fri 14-16 T1" or "Quiz due 8.1. 15.1. 22.1." and the rest fills itself in. It understands English, Finnish and Russian, without AI.
- **Deadlines and exams** stand out from everything else.
- **Undo** for everything in the calendar: Ctrl+Z, or a button on the phone.
- **Reminders** on the phone and the computer, also when the app is closed.
- **Light and dark**, like the device or as you choose in the settings.
- **Works offline** and syncs between devices.
- **Android app.** The same site in a small app, with reminders that the phone sets itself, so they come without the internet too, and a widget with the next classes and the nearest deadline.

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

`npm test` runs the tests and `npm run build` makes the production build.

### The Android app

It is a window made with [Capacitor](https://capacitorjs.com) that opens the site, so it is rebuilt only when something in `android/` changes. You need JDK 21 and the Android SDK.

```
npx cap sync android
cd android
./gradlew assembleRelease
```

The app is then in `android/app/build/outputs/apk/release`. The address it opens is in `capacitor.config.json`.

## License

[MIT](LICENSE)
