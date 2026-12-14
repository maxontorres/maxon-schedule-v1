# Maxon Schedule — Version 1

A personal daily schedule built with HTML, CSS, and JavaScript. The app is branded **Maxon Agenda** and uses Vientiane time.

## Features

- "Now" card: current activity, time left, progress bar, and what's next.
- One-column day list: today shows only what is left (tap "Show done" to see finished items); the current one is highlighted.
- Day bar stays at the top while scrolling; swipe left/right on the list to change day.
- Built for phones: large tap targets, workout details open as a bottom sheet, works with notches.
- Add to your home screen to open it like an app (needs the folder served over http/https).
- Gym workouts, teaching classes with final-exam dates, and nutrition rules.
- Plain-text download of the whole routine.

## Open the app

Open `index.html` directly in your browser, or serve this folder:

```sh
python3 -m http.server 3000
```

Then visit http://localhost:3000. No dependency installation is needed.

## Edit the routine

Update `schedule.json`. Times use 24-hour `HH:MM` format. An end time earlier than its start continues into the next day. Omit `days` for daily activities, or use weekday names such as `monday` and `saturday`. Add `"nowOnly": true` to an activity to show it only in the Now card (for example, Finish class at 7 PM); it stays out of the timeline and the text download.

Weekday meals (breakfast at 8:30 AM, lunch, and snack) sit with Office in the Work section; weekend lunch, snacks, and Saturday Muay Lao sit in Daytime. A section with nothing on the shown day is hidden.

Activities can name a place with `"place": "<id>"` (for example `gym`, `office`, `college`). The place names and Google Maps directions links live in `places.js`, which git ignores so locations never reach this public repository. Copy `places.example.js` to `places.js` and fill it in. Where `places.js` exists, rows and the Now card show a 📍 link that opens directions; without it (as on the public site) no place tags appear.

Gym workouts are keyed by weekday inside the Gym item’s `workouts` object. Each day has a `name` and an `exercises` array in display order; `optional: true` marks optional sessions. The overview includes Arms Specialization on Monday, Legs + Core on Tuesday, Upper Push on Thursday, and Upper Pull on Friday. Wednesday has no gym session; Muay Lao class takes its place (Wednesday 7–8 AM and Saturday 3–4 PM).

Teaching items have a `classes` array. Each class uses `name`, `startDate`, and `finalExamDate` (`YYYY-MM-DD`), plus optional `days` to narrow the teaching days. Add the next term as another record; the displayed class changes automatically after the final-exam date. Enter the exact final-exam date for each term; leave `finalExamDate` out while it is unknown and the class shows "Final exam: Pending" and stays active until you add it. Add `"classDaysOnly": true` to a teaching item to show it only on dates with a running class (weekend teaching uses this, so it stays hidden before a term starts and after its final exam).

Sunday is a rest day: no alarm (Saturday sleep runs to 7:30 at the latest), a slow unscheduled morning, and nothing after lunch except meals and the usual evening.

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
