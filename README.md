# Maxon Schedule — Version 1

A personal daily schedule built with HTML, CSS, and JavaScript. The app is branded **Maxon Agenda** and uses Vientiane time.

## Features

- "Now" card: current activity, time left, progress bar, and what's next.
- One-column day list: today shows only what is left (tap "Show done" to see finished items); the current one is highlighted.
- Day bar stays at the top while scrolling; swipe left/right on the list to change day.
- Built for phones: large tap targets, a dedicated responsive workout page, works with notches.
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

Activities can name a place with `"place": "<id>"` (for example `gym`, `office`, `college`). The place names live in `places.js`, which git ignores so locations never reach this public repository. Copy `places.example.js` to `places.js` and fill it in. Where `places.js` exists, rows and the Now card show a 📍 place name; without it (as on the public site) no place tags appear.

The Gym item's `workouts` object is the undated reference routine, keyed by weekday. Actual supplied weeks live in its `workoutPlans` array: each has `title`, `startDate`, `endDate`, and a complete `workouts` object for that date range. Append a new plan for each week instead of overwriting earlier plans; overlapping ranges are rejected. Each session has a `name` and ordered `exercises`, plus optional `warmup`, `duration` and `priority` notes. Exercises can specify `load`, `change`, `sets`, `rest` (between sets), and `transition` (before the next exercise). The supplied THE OPERATIVE targets for 21–27 December 2026 are included. No new loads are inferred or carried into a later week without a supplied plan. Dates before the first supplied week show the old routine clearly labeled as an undated reference.

View workout opens a full page with columns ordered Number, Image, Exercise, Load, Sets × reps, Rest, and Before next when supplied. Pick an actual workout date; changing the training-day selector stays within that calendar week. Wide screens use a roomy table; phones and tablets use exercise cards. Dated sessions have shareable links such as `#workout/activity-gym/2026-12-21`; old weekday links still work. Back to schedule restores your position; browser Back also returns to the schedule. The neutral-grip dead hang uses the detailed avatar illustration in `icons/dead-hang.png`. Clicking an exercise image opens the matching enlarged illustration, prescribed load, sets, both rest periods and technique notes. Close or Escape returns to the workout page. Text downloads include all supplied plans with their date ranges and dated sessions. Weekly plan imports update the gym exercise prescription; daily agenda times are configured separately.

Lat Pulldown uses `icons/lat-pulldown.gif`, a looping avatar animation in a bright teal sleeveless top, charcoal shorts and white trainers. Both the row and exercise modal use `icons/lat-pulldown.png` when reduced motion is enabled. Exercise artwork is mapped by name in `exerciseArt` in `console.js`.

Workout-group headings use static front/back muscle diagrams in `icons/muscles-*.png`, with neutral gray male figures and target muscles highlighted in red. The four groups are arms/forearms, legs/core, chest/shoulders/triceps and back/biceps/forearms. `muscleGroupArt` maps the session icon to its diagram; the header map is 128px on desktop and 96px on phones. Exercise demonstration images remain in the numbered exercise rows and detail windows. Prompts are saved in `icons/muscle-map-prompts.json`.

Monday exercises use the same teal gym outfit throughout: EZ-Bar Biceps Curl, Alternating Incline Dumbbell Curl, Hammer Curl, Wrist Curl, Reverse Wrist Curl, Rope Triceps Pushdown, Overhead Cable Triceps Extension and Farmer's Carry. Number 7, Overhead Cable Triceps Extension, uses a looping GIF with a PNG fallback for reduced motion. The other seven illustrations are static; Hammer Curl's lowered hand uses a straight wrist and neutral carry grip. Each image opens the matching enlarged exercise details. Shared exercises use the same image on other training days. The generation prompts are saved in `icons/monday-workout-prompts.json`.

Teaching items have a `classes` array. Each class uses `name`, `startDate`, and `finalExamDate` (`YYYY-MM-DD`), plus optional `days` to narrow the teaching days. Add the next term as another record; the displayed class changes automatically after the final-exam date. Enter the exact final-exam date for each term; leave `finalExamDate` out while it is unknown and the class shows "Final exam: Pending" and stays active until you add it. Add `"classDaysOnly": true` to a teaching item to show it only on dates with a running class (weekend teaching uses this, so it stays hidden before a term starts and after its final exam).

Class rosters live in `students.js`, which git ignores so student names never reach this public repository. Copy `students.example.js` to `students.js` and list names under each class name exactly as it appears in `schedule.json`; when one class runs in several rooms, key it as `Class name (room)` to narrow the roster to that room. To track work, give a class `{"students": [...], "activities": [...]}` instead: each activity has a `title`, an optional `date` and `marks` (short text per student name). A class with a roster shows a “Students (n)” button on its card that opens a table with one row per student and one column per activity or homework, and the roster and marks also appear in the text download; without `students.js` no rosters appear.

Class books live in `books/` and are listed in `books.js`; git ignores both, so the files never reach this public repository. Copy `books.example.js` to `books.js` and add one entry per book with `class` (the class name exactly as in `schedule.json`), an optional `room` to narrow it to one room, and `file` (a relative path such as `books/daily-conversation.pdf`). A matching class card shows a 📖 Open book link that opens the file in a new tab; without `books.js` no book links appear.

Sunday is a rest day: no alarm (Saturday sleep runs to 7:30 at the latest), a slow unscheduled morning, and nothing after lunch except meals and the usual evening.

After editing, refresh the embedded copy used by direct-file and restricted previews:

```sh
node scripts/sync-schedule.cjs
```

Reload the page. The timeline, current activity, index counts, and text download use the loaded routine.

Tuesday's seven exercises have matching static illustrations: Smith Machine Squat, Romanian Deadlift, Bulgarian Split Squat, Seated Leg Press, Standing Calf Raise, Hanging Knee Raise and Forearm Plank. Each image opens the exercise's dated prescription in the detail modal. The same files work when an older plan uses a different exercise order. Prompts are saved in `icons/tuesday-workout-prompts.json`.

## Avatar icons

Generated activity artwork uses the Cosmo's Cosmic Adventure pixel-art style and the identity in `main-avatar.png`. Static PNGs in `icons/` cover Americano, the black protein shaker, office in a black suit and black T-shirt, breakfast, chicken lunch, almonds, teaching in a blue blazer, fish dinner, and sleep. Breakfast uses `icons/breakfast-meal.png`: three eggs, brown rice and half an avocado, matching the existing meal plan. Shower uses `icons/shower-water.gif`, a Windows 98-style shower head and hose with animated water, designed at a native 48×48 pixels for schedule icons and doubled to 96×96 on the Now card. Its reduced-motion still is `icons/shower-water.png`. `activityArt` in `console.js` maps routine icon names to those assets. Weekday and weekend entries use the same artwork, including Now and Up next. Breakfast, lunch and dinner have separate icon names. Animation is added only when explicitly requested.

The remaining full-color pixel icons live in `icons/<name>.txt`. Each file holds a palette (`K = #111015`) and a 32×32 character grid, with `.` for transparent. After you edit or add one, rebuild the fallback `<symbol>`s in `index.html`, then use `"icon": "<name>"` in `schedule.json`:

```sh
node scripts/build-pixel-icons.cjs
```

To redraw the entire base set from the shared face, body, and prop helpers, run `node scripts/author-avatar-icons.cjs` before building. This replaces manual changes to the text grids. Timeline icons render at their native 32×32 size.

Wake up uses `icons/wake-bed.gif`, a shirtless avatar stretching in bed with a sunrise, generated from `main-avatar.png` and the supplied bed reference. It renders in both wake-up rows and the Now/Up next cards. `icons/wake-bed.png` is the still version used when reduced motion is enabled; rebuilding the text-grid symbols does not replace these images.

Muay Lao uses `icons/muay-lao.png`, a static avatar in a fighting guard wearing black shorts with gold trim, black gloves and white ankle wraps, based on the supplied outfit photograph. Both Wednesday and Saturday training entries use it, including Now and Up next.

Free time uses `icons/free-time.png`: the avatar reclining in a teal armchair with his feet up, wearing a black T-shirt, charcoal joggers and white sneakers. This static image appears on the Now card whenever there is a gap in the routine.

## Checks

Requires Node.js with the built-in test runner.

```sh
node tests/schedule.test.cjs
node --check console.js
node scripts/sync-schedule.cjs --check
node scripts/build-pixel-icons.cjs --check
```

## Version

**Version 1**, created December 8, 2026. Git tag: `v1.0.0`.

Font licenses are included in `fonts/`.

Activity and workout icons are project-local pixel art based on `main-avatar.png`.
