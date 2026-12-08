# Maxon Schedule — Version 1

A personal daily schedule built with HTML, CSS, and JavaScript. The app is branded **Maxon OS** and uses Vientiane time.

## Features

- Spinning blue digital globe with reduced-motion support.
- Live clock, current activity, and upcoming activity.
- Weekday and weekend routines, with overnight sleep tracking.
- Interactive schedule index and colored activity icons.
- Human-readable `.txt` download from the hero.
- Responsive layout and locally bundled fonts.

## Open the app

Open `index.html` directly in your browser, or serve this folder:

```sh
python3 -m http.server 3000
```

Then visit http://localhost:3000. No dependency installation is needed.

## Edit the routine

Update `schedule.json`. Times use 24-hour `HH:MM` format. An end time earlier than its start continues into the next day. Omit `days` for daily activities, or use weekday names such as `monday` and `saturday`.

After editing, refresh the embedded copy used by direct-file and restricted previews:

```sh
node scripts/sync-schedule.cjs
```

Reload the page. The timeline, current activity, index counts, and text download use the loaded routine.

## Checks

Requires Node.js with the built-in test runner.

```sh
node tests/schedule.test.cjs
node --check console.js
node scripts/sync-schedule.cjs --check
```

## Version

**Version 1**, created December 8, 2026. Git tag: `v1.0.0`.

Font licenses are included in `fonts/`.
