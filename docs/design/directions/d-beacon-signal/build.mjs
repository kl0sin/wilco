// Writes the standalone HTML files from _src. node build.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const src = f => readFileSync(path.join(dir, '_src', f), 'utf8');
const pages = ['board', 'issue', 'backlog-new-issue', 'issues', 'settings', 'overlays'];

for (const name of (process.argv.slice(2).length ? process.argv.slice(2) : pages)) {
  if (!existsSync(path.join(dir, '_src', name + '.mjs'))) continue;
  const p = (await import(`./_src/${name}.mjs?${Date.now()}`)).default;
  const side = src('side.html').replace(`data-nav="${p.nav}"`, `data-nav="${p.nav}" aria-current="page"`);
  const html = `<!doctype html>
<html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${p.title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Big+Shoulders:wght@600..900&family=Instrument+Sans:wdth,wght@75..100,400..700&family=Martian+Mono:wdth,wght@75..112.5,400..700&display=swap">
<style>
${src('base.css')}
/* ===== page ===== */
${p.css}
</style></head>
<body>
${src('defs.svg')}
${p.shell === false ? p.body : `<div class="shell">
${side}
${p.body}
</div>`}
${src('cmdk.html')}
<script>
${src('shell.js')}
${p.drag ? src('drag.js') : ''}
${p.js || ''}
</script>
</body></html>
`;
  writeFileSync(path.join(dir, name + '.html'), html);
  console.log('wrote', name + '.html');
}
