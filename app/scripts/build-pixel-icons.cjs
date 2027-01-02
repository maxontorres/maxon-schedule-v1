#!/usr/bin/env node
// Builds the full-color pixel-art icons in art/icons/*.txt into <symbol>s inside src/lib/sprite.html.
// Usage: node scripts/build-pixel-icons.cjs [--check]
"use strict";
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const iconsDir = path.join(root, "art", "icons");
const spritePath = path.join(root, "src", "lib", "sprite.html");
const START = "<!-- pixel-icons:start -->";
const END = "<!-- pixel-icons:end -->";
const SIZE = 32;

function parseIcon(file) {
  const palette = new Map([[".", null]]);
  const grid = [];
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line || line.startsWith("#")) continue;
    const color = line.match(/^(\S) = (#[0-9a-fA-F]{6})$/);
    if (color) palette.set(color[1], color[2].toLowerCase());
    else grid.push(line);
  }
  const name = path.basename(file, ".txt");
  if (!/^[a-z-]+$/.test(name)) throw new Error(`${file}: icon names use lowercase letters and hyphens only.`);
  if (grid.length !== SIZE) throw new Error(`${file}: expected ${SIZE} rows, found ${grid.length}.`);
  grid.forEach((row, y) => {
    if (row.length !== SIZE) throw new Error(`${file}: row ${y + 1} has ${row.length} characters, expected ${SIZE}.`);
    for (const ch of row) if (!palette.has(ch)) throw new Error(`${file}: row ${y + 1} uses "${ch}", which is not in the palette.`);
  });
  return {name, palette, grid};
}

// One <rect> per horizontal run of the same color; explicit fill/stroke so the badge's line-icon styles don't apply.
function toSymbol({name, palette, grid}) {
  const rects = [];
  grid.forEach((row, y) => {
    for (let x = 0; x < SIZE;) {
      const ch = row[x];
      let end = x + 1;
      while (end < SIZE && row[end] === ch) end++;
      const fill = palette.get(ch);
      if (fill) rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${fill}"/>`);
      x = end;
    }
  });
  return `<symbol id="icon-${name}" viewBox="0 0 ${SIZE} ${SIZE}" stroke="none" shape-rendering="crispEdges">${rects.join("")}</symbol>`;
}

const files = fs.readdirSync(iconsDir).filter((f) => f.endsWith(".txt")).sort();
const block = [START, ...files.map((f) => toSymbol(parseIcon(path.join(iconsDir, f)))), END].join("\n");
const html = fs.readFileSync(spritePath, "utf8");
const start = html.indexOf(START), end = html.indexOf(END);
if (start < 0 || end < start) throw new Error(`src/lib/sprite.html needs ${START} and ${END} markers.`);
const next = html.slice(0, start) + block + html.slice(end + END.length);

if (process.argv.includes("--check")) {
  if (next !== html) { console.error("Pixel icons are out of date. Run: node scripts/build-pixel-icons.cjs"); process.exit(1); }
  console.log("Pixel icons are up to date.");
} else {
  fs.writeFileSync(spritePath, next);
  console.log(`Built ${files.length} pixel icon(s) into src/lib/sprite.html.`);
}
