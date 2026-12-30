# Maxon Schedule — Version 1

A personal daily schedule built with HTML, CSS, and JavaScript. The app is branded **Maxon Agenda** and uses Vientiane time.

## Features

- "Now" card: current activity, time left, progress bar, and what's next.
- One-column day list: today shows only what is left (tap "Show done" to see finished items); the current one is highlighted.
- Day bar stays at the top while scrolling; the arrows (and ← → keys) change week, the day buttons pick a day, and swiping left/right on the list changes day. Weeks are numbered from Monday (ISO), so January 4, 2027 starts week 1.
- Built for phones: large tap targets, a dedicated responsive workout page, works with notches.
- Add to your home screen to open it like an app (needs the folder served over http/https).
- Gym workouts, teaching classes with final-exam dates, and nutrition rules.
- **Week as text**: one week (Monday to Sunday) as plain text in a window, day by day with each workout and anything logged. Arrows change the week; Copy puts it on the clipboard, Download week saves it as a .txt file, and Download full routine saves the whole routine. The workout page's Training plan box has its own View or download this week as text button, which opens on that workout's week with **Training only** ticked (gym sessions and Muay Lao, with rest days marked); untick it for the full week.

## Open the app

Open `index.html` directly in your browser, or serve this folder:

```sh
python3 -m http.server 3000
```

Then visit http://localhost:3000. No dependency installation is needed.

## Edit the routine

Update `schedule.json`. Times use 24-hour `HH:MM` format. An end time earlier than its start continues into the next day. Omit `days` for daily activities, or use weekday names such as `monday` and `saturday`. Add `"nowOnly": true` to an activity to show it only in the Now card (for example, Finish class at 7 PM); it stays out of the timeline and the text download.

Add `"closedDates": ["2026-12-31"]` to an activity for one-off closures. It disappears from the timeline, Now and Up next on those dates; the workout page and week text say it is closed.

List the dates the maid comes in the top-level `"maidDays"`. Those days show "Maid comes" under the date and in the text downloads.

List public holidays in the top-level `"holidays"`, each with a `date` and `name`. The day gets a star and a red date in the day bar, and the name shows under the date and in the text downloads. It is only a label: add the date to an activity's `closedDates` to take that activity off. The 2027 dates come from the Lao Prime Minister's Office notice No. 1782 of 23 December 2026.

Weekday meals (breakfast at 8:30 AM, lunch, and snack) sit with Office in the Work section; weekend lunch, snacks, and Saturday Muay Lao sit in Daytime. A section with nothing on the shown day is hidden.

Activities can name a place with `"place": "<id>"` (for example `gym`, `office`, `college`). The place names live in `places.js`, which git ignores so locations never reach this public repository. Copy `places.example.js` to `places.js` and fill it in. Where `places.js` exists, rows and the Now card show a 📍 place name; without it (as on the public site) no place tags appear.

The Gym item's `workouts` object is the undated reference routine, keyed by weekday. Actual supplied weeks live in its `workoutPlans` array: each has `title`, `startDate`, `endDate`, and a complete `workouts` object for that date range. Append a new plan for each week instead of overwriting earlier plans; overlapping ranges are rejected. Leave out `endDate` for a plan that keeps going: it runs every week until the next plan starts. Each session has a `name` and ordered `exercises`, plus optional `warmup`, `duration` and `priority` notes. Exercises can specify `load`, `change`, `sets`, `rest` (between sets), and `transition` (before the next exercise). The supplied THE OPERATIVE targets for 21–27 December 2026 and 28 December 2026 – 3 January 2027 are included, and the second routine continues from 4 January 2027 with no end date. Without an ongoing plan, no loads are inferred or carried into a later week. Dates before the first supplied week show the old routine clearly labeled as an undated reference.

### Mark done and rate

On a supplied week's workout page, each exercise has **Mark done** plus **Easy** and **Moderate**. One tap saves it at the target weight; a rating also marks it done, and tapping again undoes it. On future sessions the buttons show but stay off until the day. The rating never changes the weight by itself. For the same exercise on the same weekday next week:

- **Easy**, or two **Moderates** in a row at the same weight: the exercise shows **Time to increase**, with the last weight, three steps (the suggested one outlined) and a box for any other weight. The pick becomes that session's load; tap it again to undo. Without a pick the load stays as it was.
- One Moderate, or done without a rating: same weight.

Suggested steps follow the load's unit: 2 for `kg/hand`, 2.5 for `kg/side`, 5 for `kg total`, 1.25 for plain `kg` (cables) and 5 for a machine setting. If the weight was too heavy and you used a lighter one, change it with **Edit log**; the next session starts from the weight you logged. An exercise without a load takes the first weight you log. Bodyweight exercises keep their target. A new plan with a different load or sets for an exercise starts it over. Ratings are part of the workout log below, so they live in one browser until you move the backup; a picked weight joins the log when the exercise is marked done.

### Mark a class done

Activities with `"training": true` (Muay Lao) have a **Mark done** button on the schedule; tap again to undo. Today's class stays visible after it ends until it is marked. The mark is saved in the workout log under that date, so it is part of the backup.

### Daily check

The box above the schedule has a **Body weight (kg)** field (its info icon opens the weighing and logging instructions) and **Food on target** for the shown day, and **Screens off last night** (marked the next morning, saved under the night before). Tap a button again to undo; save an empty weight to remove it. These are saved in the workout log, so they are part of the backup and never reach this repository, and the Fitness report sums them up. Go back a day to fill in one you forgot.

### Fitness report

**Fitness report** (on the workout page, and in the Week as text window) sums up one week as text: sessions and exercises logged against the plan and the week before, what was missed or not logged, weight changes, what is due for an increase, and every session with loads, ratings and notes. Closed gym days are not counted as missed. Muay Lao classes are listed as done or not marked. The arrows change the week; Copy and Download report work as in Week as text.

### Workout log

On a supplied week's workout page, **Log this session** adds a column to each exercise for what you actually did: load, reps and a note, plus a note for the whole session. A new log starts filled in with the day's targets, so you only change what was different. Logs save in the browser, appear under the rating buttons next to the targets, and are listed under each day in the text download. Future dates can't be logged until the day comes, and saving with every field empty removes that day's log. **Download log backup** writes `workout-log.js`, which git ignores so your history never reaches this public repository; keep it in the project folder to load the history on any browser (see `workout-log.example.js`). A browser save wins over the file unless the file's entry has a later `updated` date.

View workout opens a full page with columns ordered Number, Image, Exercise, Load, Sets × reps, Rest, and Before next when supplied. The page opens on the day shown in the schedule, or the next training day; the day buttons under the title stay within that week. For another week, go back and pick a day there. Wide screens use a roomy table; phones and tablets use exercise cards. Dated sessions have shareable links such as `#workout/activity-gym/2026-12-21`; old weekday links still work. Back to schedule restores your position; browser Back also returns to the schedule. The neutral-grip dead hang uses the detailed avatar illustration in `icons/dead-hang.png`. Clicking an exercise image opens the matching enlarged illustration, prescribed load, sets, both rest periods and technique notes. Close or Escape returns to the workout page. Text downloads include all supplied plans with their date ranges and dated sessions. Weekly plan imports update the gym exercise prescription; daily agenda times are configured separately.

Lat Pulldown uses `icons/lat-pulldown.gif`, a looping avatar animation in a bright teal sleeveless top, charcoal shorts and white trainers. Both the row and exercise modal use `icons/lat-pulldown.png` when reduced motion is enabled. Exercise artwork is mapped by name in `exerciseArt` in `console.js`.

Workout-group headings use static front/back muscle diagrams in `icons/muscles-*.png`, with neutral gray male figures and target muscles highlighted in red. The four groups are arms/forearms, legs/core, chest/shoulders/triceps and back/biceps/forearms. `muscleGroupArt` maps the session icon to its diagram; the header map is 128px on desktop and 96px on phones. Exercise demonstration images remain in the numbered exercise rows and detail windows. Prompts are saved in `icons/muscle-map-prompts.json`.

Monday exercises use the same teal gym outfit throughout: EZ-Bar Biceps Curl, Alternating Incline Dumbbell Curl, Hammer Curl, Wrist Curl, Reverse Wrist Curl, Rope Triceps Pushdown, Overhead Cable Triceps Extension and Farmer's Carry. Number 7, Overhead Cable Triceps Extension, uses a looping GIF with a PNG fallback for reduced motion. The other seven illustrations are static; Hammer Curl's lowered hand uses a straight wrist and neutral carry grip. Each image opens the matching enlarged exercise details. Shared exercises use the same image on other training days. The generation prompts are saved in `icons/monday-workout-prompts.json`.

Teaching items have a `classes` array. Each class uses `name`, `startDate`, and `finalExamDate` (`YYYY-MM-DD`), plus optional `days` to narrow the teaching days. Add the next term as another record; the displayed class changes automatically after the final-exam date. Enter the exact final-exam date for each term; leave `finalExamDate` out while it is unknown and the class shows "Final exam: Pending" and stays active until you add it. Add `"classDaysOnly": true` to a teaching item to show it only on dates with a running class (weekend teaching uses this, so it stays hidden before a term starts and after its final exam).

Class rosters live in `students.js`, which git ignores so student names never reach this public repository. Copy `students.example.js` to `students.js` and list names under each class name exactly as it appears in `schedule.json`; when one class runs in several rooms, key it as `Class name (room)` to narrow the roster to that room. To track work, give a class `{"students": [...], "activities": [...]}` instead: each activity has a `title`, an optional `date` and `marks` (short text per student name). A class with a roster shows a “Students (n)” button on its card that opens a table with one row per student and one column per activity or homework, and the roster and marks also appear in the text download; without `students.js` no rosters appear.

Class books live in `books/` and are listed in `books.js`; git ignores both, so the files never reach this public repository. Copy `books.example.js` to `books.js` and add one entry per book with `class` (the class name exactly as in `schedule.json`), an optional `room` to narrow it to one room, and `file` (a relative path such as `books/daily-conversation.pdf`). A matching class card shows a 📖 Open book link that opens the file in a new tab; without `books.js` no book links appear.

The Nutrition section opens with `plates`. Each plate has a `title`, an optional `total`, and `parts` with a `name`, `amount`, `grams` (sets the slice size) and `color` (`veg`, `grain`, `protein` or `fat`). Add `"swaps": "<id>"` to a part to make it a button that lists the foods in the matching `foodGroups` entry; without it the part shows as Fixed. Each food needs a `name`, with optional `amount`, `kcal`, `protein` and `note` text. To drop a food, delete its line. Plates and swaps also appear in the text download.

Sunday is a rest day: no alarm (Saturday sleep runs to 7:30 at the latest), a slow unscheduled morning, and nothing after lunch except meals and the usual evening.

After editing, refresh the embedded copy used by direct-file and restricted previews:

```sh
node scripts/sync-schedule.cjs
```

Reload the page. The timeline, current activity, index counts, and text download use the loaded routine.

Tuesday's seven exercises have matching static illustrations: Smith Machine Squat, Romanian Deadlift, Bulgarian Split Squat, Seated Leg Press, Standing Calf Raise, Hanging Knee Raise and Forearm Plank. Each image opens the exercise's dated prescription in the detail modal. The same files work when an older plan uses a different exercise order. Prompts are saved in `icons/tuesday-workout-prompts.json`.

Thursday's seven exercises have illustrations, reusing Rope Triceps Pushdown from Monday. Incline Dumbbell Press, Seated Dumbbell Shoulder Press and Dumbbell Lateral Raise use animated GIFs with static PNGs for reduced motion. Images follow the exercise name across dated and reference plans, including when bench press moves to the first position. Original prompts are saved in `icons/thursday-workout-prompts.json`; press-animation prompts are in `icons/thursday-motion-prompts.json`, and the lateral-raise animation prompt is in `icons/dumbbell-lateral-raise-v4.json`.

Friday's exercise artwork includes Seated Cable Row, Chest-Supported Dumbbell Row, Rear Delt Fly, Incline Hammer Curl, Cable Biceps Curl and Leg Curl Machine, alongside the existing Lat Pulldown animation and Dead Hang image. The 1 January plan uses Leg Curl Machine; older plans retain Cable Biceps Curl. The leg curl load stays unspecified until supplied. Prompts are saved in `icons/friday-workout-prompts.json`.

## Themes

Settings (top right) switches between **Windows 98** (the default), **Kingdom**, a royal blue and gold fantasy look with parchment windows, gold-trimmed frames and a heraldic crest, and **Lock In**, a dark concrete warehouse gym with steel panels and blue accents. Its wall is `themes/lock-in-concrete.webp`, a seamless 1024px image tiled at 512px. Its text uses Barlow, with Barlow Condensed for headings, loaded from `fonts/`. The choice is saved per device in `localStorage` and applied before first paint by a small snippet in `<head>`. Theme switching lives in `theme.js`; each extra theme is a stylesheet in `themes/` whose rules are scoped to `<html data-theme="name">` and mostly override the CSS variables in `console.css`. To add a theme, add its stylesheet, an entry in `themes` in `theme.js`, and a radio option in the Settings dialog.

## Avatar icons

Kingdom artwork lives in `icons/kingdom/`, including the approved `warrior-avatar-v1.png` reference and separate static Free time, Wake up, Americano, Protein Shake, Gym, Teaching, Office and Shower icons. Their JSON sidecars record the built-in imagegen prompts. These variants appear only with the Kingdom theme; other themes retain the original artwork and reduced-motion fallbacks. Each variant has its own picture element so the original animation's reduced-motion source cannot replace the Kingdom image.

Generated activity artwork uses the Cosmo's Cosmic Adventure pixel-art style and the identity in `main-avatar.png`. Static PNGs in `icons/` cover Americano, the black protein shaker, office in a black suit and black T-shirt, breakfast, chicken lunch, almonds, teaching in a blue blazer, fish dinner, and sleep. Breakfast uses `icons/breakfast-meal.png`: three eggs, brown rice and half an avocado, matching the existing meal plan. Shower uses `icons/shower-water.gif`, a Windows 98-style shower head and hose with animated water, designed at a native 48×48 pixels for schedule icons and doubled to 96×96 on the Now card. Its reduced-motion still is `icons/shower-water.png`. `activityArt` in `console.js` maps routine icon names to those assets. Weekday and weekend entries use the same artwork, including Now and Up next. Breakfast, lunch and dinner have separate icon names. Animation is added only when explicitly requested.

The remaining full-color pixel icons live in `icons/<name>.txt`. Each file holds a palette (`K = #111015`) and a 32×32 character grid, with `.` for transparent. After you edit or add one, rebuild the fallback `<symbol>`s in `index.html`, then use `"icon": "<name>"` in `schedule.json`:

```sh
node scripts/build-pixel-icons.cjs
```

To redraw the entire base set from the shared face, body, and prop helpers, run `node scripts/author-avatar-icons.cjs` before building. This replaces manual changes to the text grids. Timeline icons render at their native 32×32 size.

Wake up uses `icons/wake-bed.gif`, a shirtless avatar stretching in bed with a sunrise, generated from `main-avatar.png` and the supplied bed reference. It renders in both wake-up rows and the Now/Up next cards. `icons/wake-bed.png` is the still version used when reduced motion is enabled; rebuilding the text-grid symbols does not replace these images.

Muay Lao uses `icons/muay-lao.png`, a static avatar in a fighting guard wearing black shorts with gold trim, black gloves and white ankle wraps, based on the supplied outfit photograph. Both Wednesday and Saturday training entries use it, including Now and Up next.

Free time uses `icons/free-time.png`: the avatar reclining in a teal armchair with his feet up, wearing a black T-shirt, charcoal joggers and white sneakers. This static image appears on the Now card whenever there is a gap in the routine.

### Editing student scores

Open a class's Students window and choose **Edit names & scores**. Edit names or marks directly, add students, or enter an activity name and date and choose **Add activity**. Choose **Save changes** to keep the changes across refreshes in this browser. Cancel discards the draft. Names must be nonempty and unique; renaming a student preserves their scores.

These edits use browser storage and do not automatically change the workspace's `students.js` or sync to another device. **Download student backup** exports the current rosters as `students.js`; replace the private workspace file with that download to keep a file copy. Clearing browser data removes browser saves.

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
