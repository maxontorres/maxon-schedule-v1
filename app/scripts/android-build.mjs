// Builds the debug APK: web build, copy into the Android project, Gradle. Usage: node scripts/android-build.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = fileURLToPath(new URL('..', import.meta.url)), android = join(app, 'android');
const windows = process.platform === 'win32';
const env = { ...process.env };
// Android Studio's own Java and SDK, for these commands only.
if (windows) {
	const java = 'C:\\Program Files\\Android\\Android Studio\\jbr';
	if (existsSync(java)) env.JAVA_HOME = java;
	env.ANDROID_HOME ||= join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'Android', 'Sdk');
}

function run(command, cwd = app) {
	console.log(`\n> ${command}`);
	const { status } = spawnSync(command, { cwd, env, shell: true, stdio: 'inherit' });
	if (status !== 0) { console.error(`\nFailed: ${command}`); process.exit(status ?? 1); }
}

run('npm run build');
run('npx cap sync android');
run(`${windows ? '.\\gradlew.bat' : './gradlew'} assembleDebug --no-daemon`, android);

// A phone cannot reach a Supabase that runs on this computer.
const bundled = join(android, 'app', 'src', 'main', 'assets', 'public');
const local = readdirSync(bundled, { recursive: true }).some((file) =>
	/\.js$/.test(file) && /https?:\/\/(127\.0\.0\.1|localhost:54321)/.test(readFileSync(join(bundled, file), 'utf8')));
if (local) console.warn('\nWarning: this build seems to use the Supabase on this computer, so it will not log in on a phone. Set the hosted address in app/.env.production and build again.');

console.log(`\nAPK: ${resolve(android, 'app/build/outputs/apk/debug/app-debug.apk')}`);
