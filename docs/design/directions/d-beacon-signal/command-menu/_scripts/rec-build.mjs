// Writes recommended/index.html: the shell, data and page drawings of c-actions, with the menu from rec-menu.css, .html and .js.
// Run: node rec-build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const c = readFileSync(path.join(here, '../c-actions/index.html'), 'utf8').split('\n');
const lines = (a, b) => c.slice(a - 1, b).join('\n'); // 1-based, inclusive
const part = f => readFileSync(path.join(here, f), 'utf8');

const expect = (n, s) => { if (!c[n - 1].includes(s)) throw new Error(`c-actions line ${n} is not "${s}"`); };
expect(180, '===== command menu');
expect(267, '</style>');
expect(381, '');
expect(402, '<script>');
expect(500, '===== matching');
expect(548, '===== the page behind');
expect(610, '===== entries');

let html = [lines(1, 179), part('rec-menu.css'), lines(267, 381), part('rec-menu.html'), lines(402, 498), lines(548, 608), part('rec-menu.js')].join('\n');
html = html
  .replace('<title>Command menu, C. Actions first</title>', '<title>Command menu, recommended</title>')
  .replace('<span>C. Actions first, with second steps</span>', '<span>Recommended: one list, with second steps</span>')
  .replace("let ctx = 'issue';", "let ctx = 'board';")
  .replace('data-ctx="board" aria-pressed="false"', 'data-ctx="board" aria-pressed="true"')
  .replace('data-ctx="issue" aria-pressed="true"', 'data-ctx="issue" aria-pressed="false"');
mkdirSync(path.join(here, '../recommended'), { recursive: true });
writeFileSync(path.join(here, '../recommended/index.html'), html);
console.log('wrote recommended/index.html', html.length, 'bytes');
