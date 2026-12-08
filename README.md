# Maxon Schedule — Version 1

A personal daily schedule built with HTML, CSS, and JavaScript. The app is branded **Maxon OS** and uses Vientiane time.

## Features

- Nighttime office and skyline photograph in the hero.
- Live clock, current activity, and upcoming activity.
- Weekday and weekend routines, with overnight sleep tracking.
- Routine blocks, with lunch and snacks grouped inside Work Time.
- Interactive schedule index and colored activity icons.
- Gym muscle-day summaries and a workout overview with numbered exercises.
- Teaching class names, term dates, and final-exam dates.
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

Gym workouts are keyed by weekday inside the Gym item’s `workouts` object. Each day has a `name` and an `exercises` array in display order; `optional: true` marks optional sessions. The overview includes Arms Specialization on Monday, Legs + Core on Tuesday, optional Recovery on Wednesday, Upper Push on Thursday, Upper Pull on Friday, and Walking on the weekend.

Teaching items have a `classes` array. Each class uses `name`, `startDate`, and `finalExamDate` (`YYYY-MM-DD`), plus optional `days` to narrow the teaching days. Add the next term as another record; the displayed class changes automatically after the final-exam date. Enter the exact final-exam date for each term.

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

Workout silhouettes from [Game-icons.net](https://game-icons.net/) are used under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Delapouite created Biceps, Weight Lifting Down, Weight Lifting Up, Pull, and Walk. Lorc created Meditation. The schedule displays them in mint.
