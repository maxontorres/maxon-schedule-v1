# Tech stack for the real app

Decided December 30, 2026. The Svelte app in `app/` has replaced version 1, the plain HTML app, which is kept in git under the tag `v1-final`.

| Part | Choice |
|---|---|
| App | SvelteKit (Svelte 5) + TypeScript, `adapter-static` in SPA mode |
| Phone | Capacitor for Android, with local notifications |
| Data and login | Supabase (Postgres, Auth, Storage, row-level security) |
| Browser hosting | Cloudflare Pages |
| Watch | Kotlin + Compose for Wear OS, built last. Depends on the watch model, not confirmed yet |

## Why Svelte

- The HTML, CSS and themes from version 1 carry over with few changes.
- Less ceremony than React, and nothing here needs React.
- SvelteKit sets the routing and structure.
- Static output works with Capacitor.

Rejected: React, Next.js, Vue, Angular, Flutter, React Native, a custom backend, and a PWA alone.

## Privacy rules

- No personal data in the code or the repository. It lives only in Supabase.
- One account, public signups off, two-factor login.
- Row-level security on every table.
- Books go in a private storage bucket.
- Never put the Supabase secret or `service_role` key in the app.
- Keep an in-app export, since the free plan has no automatic backups.

## Order

1. Move the data to Supabase, with login and in-app editing.
2. Rebuild the UI in Svelte, reusing the CSS, date logic and tests.
3. Wrap it in Capacitor and add notifications, which normally show on the watch too.
4. Use it for two weeks, then decide whether the watch app is worth building.
