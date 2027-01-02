# Maxon Agenda

A personal daily schedule for the browser and Android. It is a SvelteKit app in `app/`, with its data and login in Supabase. The reasons behind these choices are in [STACK.md](STACK.md).

## What it does

- **Schedule**: a Now card with the time left and what is next, and a list for each day. Change the week with the arrows or the ← → keys, and change the day with the day buttons or a swipe.
- **Workouts**: dated gym plans, with Mark done, Easy and Moderate buttons, and an Edit weights button. The app suggests a heavier weight after one Easy, or two Moderates in a row at the same weight.
- **Classes**: terms, final exams, lessons, books with audio, student lists and scores.
- **Daily check**: screens off last night. If you turn it on, the top bar counts your days without alcohol.
- **Body weight and drinks**: logged in Settings for any day, and included in the weekly fitness report.
- **Nutrition**: plates, food swaps and rules.
- **Text**: any week, or a weekly fitness report, as text to copy or download.
- **Sync**: changes are saved on the device first and sent when the server answers, so a loaded schedule still shows when the server cannot be reached.
- **Notifications**: on Android only, when each activity starts.

## Run on localhost

### First time

You need Node.js 24 or later, Docker, and the [Supabase CLI](https://supabase.com/docs/guides/local-development). Start Docker, and run every command in this README from `app/`.

```sh
cd app
npm install
cp .env.example .env
supabase start
supabase status
```

Copy the API URL and the publishable key from `supabase status` into `.env`. Then make a demo user and start the app:

```sh
node supabase/tests/seed-demo.mjs
npm run dev
```

Open <http://localhost:5173> and sign in as `demo@example.com` with the password `demo-password-1`. The demo user exists only in the local Supabase, and running the script again resets it.

Public signups are off. To add another user, create it in Supabase Studio. A new account starts empty: fill it in Settings with **Import from version 1** or **Restore backup**.

### Every other time

Start Docker, then:

```sh
cd app
supabase start
npm run dev
```

Open <http://localhost:5173>. If that port is busy, the terminal shows the address to use instead. Press Ctrl+C to stop the app, and run `supabase stop` to stop the database. Its data is kept.

After you pull changes, run `npm install` and `supabase migration up` to get new packages and database changes.

### With the hosted database

To use your real account on localhost, put the hosted Supabase address and publishable key in `.env.production`, then run:

```sh
npm run dev -- --mode production
```

This needs neither Docker nor the local Supabase. **Changes you make here are saved to your real data.**

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server |
| `npm run build` | Builds the static app into `build/` |
| `npm run preview` | Serves the last build |
| `npm test` | Runs the unit tests |
| `npm run check` | Checks the types and Svelte files |
| `node scripts/android-build.mjs` | Builds a debug APK |
| `node supabase/tests/rls.test.mjs` | Tests data access rules; needs the local Supabase running |

`npm run build` uses the values in `.env.production` if that file exists, and `.env` otherwise. Git ignores both.

### Android

The APK build needs Android Studio and its SDK. Set the hosted Supabase address and publishable key in `.env.production` first, because a phone cannot reach the Supabase on your computer. The script prints where it saved the APK. The app needs Android 8.0 or later.

`scripts/android-icons.ps1` redraws the launcher icons from `static/icon-512.png`. Run it only when that image changes.

## Edit the data

Use **Settings > Edit schedule** for activities, classes, workout plans, holidays, maid days and places. Edit student names and scores from the class card on the schedule.

There is no editor yet for nutrition or for adding a book entry. Both come from an import or a backup. **Settings > Books** uploads the book files.

**Settings > Backup** exports everything except the book files. Export from a computer, as the Android app can only restore.

## Layout

| Path | Contents |
|---|---|
| `app/src/routes` | Pages: schedule, workout, edit, settings and login |
| `app/src/lib` | Components, schedule logic (`domain`), sync and login (`data`), notifications (`native`) |
| `app/static` | Files served as they are: images, themes, fonts and `console.css` |
| `app/art` | Artwork sources that are not served: pixel grids, prompts, sprite sheets and previews |
| `app/scripts` | Icon and Android scripts |
| `app/supabase` | Local config, database migrations and tests |
| `app/android` | The Capacitor Android project |
| `app/fixtures/v1` | Frozen version 1 files, used only by the tests and the demo user |

## Pixel icons

Each `app/art/icons/<name>.txt` file holds a palette (`K = #111015`) and a 32×32 grid of characters, with `.` for transparent. Use lowercase letters and hyphens in the name. After you edit or add one, rebuild the sprite, `src/lib/sprite.html`:

```sh
node scripts/build-pixel-icons.cjs
node scripts/build-pixel-icons.cjs --check
```

The second command only checks that the sprite is up to date. New icons appear in the activity editor. If `activityArt` in `src/lib/domain/art.ts` has an image for the same name, the app shows that image instead.

`node scripts/author-avatar-icons.cjs` redraws the base set of grids and **overwrites manual edits** to them.

## Themes

Settings switches between **Lock In** (the default), **Windows 98** and **Kingdom**. The choice is saved on each device.

To add a theme:

1. Add `app/static/themes/<name>.css`, with its rules under `[data-theme="<name>"]`.
2. Link it in `app/src/app.html`.
3. Add it to `themes` in `app/src/routes/settings/theme.ts`.
4. Add a `.theme-swatch--<name>` rule to `app/static/console.css`.

## Privacy

This repository is public. Keep personal data out of it: student names, places, books, logs and backups belong only in Supabase or in files that git ignores.

- Each user can read only their own rows and book files.
- Two-factor login is optional. Turn it on in Settings.
- The app needs only the Supabase URL and publishable key, and both end up in the build. Never put a secret or `service_role` key in an `.env` file here.

## Version 1

Version 1 was a plain HTML and JavaScript app in the root of this repository. It is still in git: `v1.0.0` is its first release, and `v1-final` is the last commit that contains it. To look at it:

```sh
git switch --detach v1-final
```

The tests compare this app's logic with version 1's `console.js` in `app/fixtures/v1`.

Private version 1 files (`books/`, `books.js`, `students.js`, `places.js` and `workout-log.js`) were never in git, so **git cannot restore them**. Keep a copy until you have imported them and checked the result. The import also needs `schedule.json`, which is in `app/fixtures/v1`.

## Licences

The font licences are in `app/static/fonts`.
