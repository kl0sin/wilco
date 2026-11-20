import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

// apps/web/public/theme-boot.js runs in <head> before the app, so a stored dark choice does not flash light (docs/design/design-system.md 2.2).
const script = readFileSync('apps/web/public/theme-boot.js', 'utf8');

function boot(localStorage) {
  const attributes = {};
  const documentElement = { setAttribute: (name, value) => (attributes[name] = value) };
  runInNewContext(script, { localStorage, document: { documentElement } });
  return attributes['data-theme'];
}

// The key and the choices come from ThemeService, so a rename there fails here instead of bringing the flash back.
const service = readFileSync('apps/web/src/app/theme/theme.service.ts', 'utf8');
const KEY = service.match(/const STORAGE_KEY = '([^']+)'/)[1];
const CHOICES = [...service.match(/const CHOICES[^=]*= \[([^\]]*)\]/)[1].matchAll(/'(\w+)'/g)].map(
  (m) => m[1],
);

const stored = (value) => ({ getItem: (key) => (key === KEY ? value : null) });

test('knows the key and the choices ThemeService stores', () => {
  assert.deepEqual(CHOICES.toSorted(), ['dark', 'light', 'system']);
  for (const choice of CHOICES)
    assert.equal(boot(stored(choice)), choice === 'system' ? undefined : choice, choice);
});

test('sets the stored light or dark choice on <html>', () => {
  assert.equal(boot(stored('light')), 'light');
  assert.equal(boot(stored('dark')), 'dark');
});

test('leaves the system choice, nothing stored and anything else to the system', () => {
  assert.equal(boot(stored('system')), undefined);
  assert.equal(boot(stored(null)), undefined);
  assert.equal(boot(stored('dark; x')), undefined);
});

test('does not throw when storage is blocked', () => {
  const blocked = {
    getItem: () => {
      throw new Error('SecurityError');
    },
  };
  assert.equal(boot(blocked), undefined);
});
