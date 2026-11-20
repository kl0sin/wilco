import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SRC = join(import.meta.dirname, '..');
const EXEMPT = ['access/ability.ts', 'access/ability.spec.ts', 'access/ability-usage.spec.ts'];
// A method call `.can(` or `.cannot(`, with optional chaining and spaces: services ask through allowed(), which takes tagged rows only.
const DIRECT_CHECK = /\.\s*(?:can|cannot)\s*\(/;

it('checks abilities only through allowed()', () => {
  const offenders = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => relative(SRC, join(SRC, file)).split('\\').join('/'))
    .filter((file) => !EXEMPT.includes(file))
    .filter((file) => DIRECT_CHECK.test(readFileSync(join(SRC, file), 'utf8')));
  expect(offenders).toEqual([]);
});
