// Refresh the preview fallback after editing schedule.json:
// node scripts/sync-schedule.cjs
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const routine = JSON.parse(fs.readFileSync(path.join(root, 'schedule.json'), 'utf8'));
const data = JSON.stringify(routine, null, 2).replace(/</g, '\\u003c');
const block = `<!-- schedule-data:start -->\n<script id="schedule-data" type="application/json">\n${data}\n</script>\n<!-- schedule-data:end -->`;
const file = path.join(root, 'index.html');
const html = fs.readFileSync(file, 'utf8');
const next = html.includes('<!-- schedule-data:start -->')
  ? html.replace(/<!-- schedule-data:start -->[\s\S]*?<!-- schedule-data:end -->/, () => block)
  : html.replace('</body>', `${block}\n</body>`);
if (process.argv.includes('--check')) {
  if (next !== html) { process.stderr.write('Run node scripts/sync-schedule.cjs to refresh the embedded routine.\n'); process.exitCode = 1; }
} else if (next !== html) fs.writeFileSync(file, next);
