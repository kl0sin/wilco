// Writes the four standalone HTML mockups (each self-contained) from lib.mjs and page-*.mjs.
import { writeFileSync, existsSync } from 'node:fs';
const DIR = new URL('.', import.meta.url).pathname;
for (const n of ['board', 'issue', 'backlog-new-issue', 'overlays']) {
  if (!existsSync(`${DIR}page-${n}.mjs`)) continue;
  const { default: html } = await import(`./page-${n}.mjs`);
  writeFileSync(`${DIR}${n}.html`, html());
  console.log('built', `${n}.html`);
}
