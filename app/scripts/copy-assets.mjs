// Version 1 still owns the artwork, fonts and stylesheets. Copy what the app uses into static/ (git-ignored)
// and lift the pixel-icon sprite out of its index.html.
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const v1 = join(app, '..');
const out = join(app, 'static');
const unused = /-preview-v\d|-sprites\.png$|-v3\.png$|warrior-avatar|wake-avatar-v2|\.(txt|json)$/;
const copy = (name, filter = () => true) =>
	cpSync(join(v1, name), join(out, name), { recursive: true, preserveTimestamps: true, filter });
mkdirSync(out, { recursive: true });
copy('icons', (source) => !unused.test(basename(source)));
copy('themes');
copy('fonts', (source) => !/\.ttf$/.test(source) || existsSync(source));
for (const file of ['console.css', 'favicon.ico', 'favicon-16.png', 'favicon-32.png', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png']) copy(file);
const sprite = readFileSync(join(v1, 'index.html'), 'utf8').match(/<svg[^>]*class="icon-library"[\s\S]*?<\/svg>/)?.[0];
if (!sprite) throw new Error('The icon sprite is missing from index.html.');
mkdirSync(join(app, 'src/lib/generated'), { recursive: true });
writeFileSync(join(app, 'src/lib/generated/sprite.html'), sprite);
