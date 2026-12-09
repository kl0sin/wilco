import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const mcp = join(root, 'apps/api/src/mcp');

// Every registerTool in apps/api/src/mcp, with whether its annotations are READ.
function registered() {
  const tools = { read: new Set(), change: new Set() };
  for (const file of readdirSync(mcp).filter((f) => f.endsWith('.ts') && !f.endsWith('.spec.ts')))
    for (const [, name, , kind] of readFileSync(join(mcp, file), 'utf8').matchAll(
      /registerTool\(\s*'([a-z_]+)'([\s\S]*?)annotations:\s*([A-Z]+|\{)/g,
    ))
      tools[kind === 'READ' ? 'read' : 'change'].add(name);
  return tools;
}

// The names in backticks at the start of each item under a "### Read" or "### Change" heading.
function listed() {
  const doc = readFileSync(join(root, 'docs/release/mcp-smoke.md'), 'utf8');
  const part = (heading) => {
    const from = doc.indexOf(`### ${heading}`);
    const to = doc.indexOf('\n#', from + 1);
    return new Set([...doc.slice(from, to).matchAll(/^- `([a-z_]+)`/gm)].map((m) => m[1]));
  };
  return { read: part('Read'), change: part('Change') };
}

test('mcp-smoke.md lists every MCP tool, read and change apart', () => {
  const code = registered();
  const doc = listed();
  assert.ok(code.read.size + code.change.size > 30, 'the tools were not found in the code');
  assert.deepEqual([...doc.read].sort(), [...code.read].sort());
  assert.deepEqual([...doc.change].sort(), [...code.change].sort());
});
