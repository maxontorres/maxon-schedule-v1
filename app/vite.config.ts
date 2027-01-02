import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ command, mode, isPreview }) => ({
	plugins: [
		sveltekit({
			compilerOptions: {
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// SvelteKit writes the Supabase address into this folder. `npm run dev -- --mode production` gets its own,
			// so that a check, a test or a second dev server cannot switch it to the other database.
			outDir: command === 'serve' && mode === 'production' && !isPreview ? '.svelte-kit-hosted' : '.svelte-kit',
			// Single-page app: one index.html serves every route, in the browser and inside Capacitor.
			adapter: adapter({ fallback: 'index.html' })
		})
	],
	resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
	test: { include: ['src/**/*.test.ts'] }
}));
