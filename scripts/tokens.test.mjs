import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync('apps/web/src/styles/tokens.css', 'utf8');

function mockupTokens(file) {
  const html = readFileSync(`docs/design/beacon/${file}`, 'utf8');
  const style = html.match(/<div style="(--canvas:[^"]*)"/)[1];
  const pairs = style
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith('--'));
  return Object.fromEntries(
    pairs.map((pair) => [
      pair.slice(0, pair.indexOf(':')),
      pair.slice(pair.indexOf(':') + 1).trim(),
    ]),
  );
}

/** The custom properties the block that `selector` opens declares (no nested braces), comments left out. */
export function declarations(selector, text = css) {
  const start = text.indexOf(selector);
  assert.notEqual(start, -1, `${selector} is missing`);
  const body = text.slice(text.indexOf('{', start) + 1, text.indexOf('}', start));
  return Object.fromEntries(
    body
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split(';')
      .map((part) => part.trim())
      .filter((part) => part.startsWith('--'))
      .map((part) => [part.slice(0, part.indexOf(':')), part.slice(part.indexOf(':') + 1)]),
  );
}

test('the declaration parser keeps a declaration that follows a comment', () => {
  assert.deepEqual(declarations(':root {', ':root { /* the ring */ --a: #fff; --b: 1px; }'), {
    '--a': ' #fff',
    '--b': ' 1px',
  });
});

const same = (a, b) =>
  a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase();

/** The merged direction (docs/design/directions/d-beacon-signal, design 2026-11-23) wins over the Beacon mockups for the tokens it defines: its name on the left, the app's on the right. Dark --meter-future keeps the app's value: the direction's #56618A is 2.64:1 on a dark card, under the 3:1 a meter's only cue needs. */
const SIGNAL = readFileSync('docs/design/directions/d-beacon-signal/_src/base.css', 'utf8');
const SIGNAL_NAMES = {
  '--rail': '--rail',
  '--sheet': '--canvas',
  '--lane': '--lane',
  '--card': '--card',
  '--text': '--text',
  '--text2': '--text2',
  '--text3': '--text3',
  '--control': '--control-ring',
  '--hover': '--hover',
  '--press': '--press',
  '--accent': '--accent',
  '--on-accent': '--on-accent',
  '--signal-soft': '--signal-soft',
  '--sh-sheet': '--sheet-shadow',
  '--sh-card': '--card-shadow',
  '--sh-pop': '--menu-shadow',
  '--meter-future': '--meter-future',
  ...Object.fromEntries(
    ['todo', 'progress', 'review', 'readyqa', 'inqa', 'done'].map((s) => [
      `--st-${s}`,
      `--st-${s}`,
    ]),
  ),
};
const KEPT_DARK = ['--meter-future'];

/** The direction's tokens of one theme, under the app's names. */
function signalTokens(prelude) {
  const start = SIGNAL.indexOf(prelude);
  const body = SIGNAL.slice(SIGNAL.indexOf('{', start) + 1, SIGNAL.indexOf('}', start));
  return Object.fromEntries(
    body
      .split(';')
      .map((part) => part.trim())
      .filter((part) => part.startsWith('--'))
      .map((part) => [part.slice(0, part.indexOf(':')), part.slice(part.indexOf(':') + 1)])
      .filter(([name]) => name in SIGNAL_NAMES)
      .map(([name, value]) => [SIGNAL_NAMES[name], value]),
  );
}

for (const [prelude, selector] of [
  [':root{', ':root {'],
  ['[data-theme=dark]{', ":root[data-theme='dark']"],
  ['[data-theme=dark]{', ":root:not([data-theme='light'])"],
]) {
  test(`${selector} matches the merged direction`, () => {
    const actual = declarations(selector);
    const expected = signalTokens(prelude);
    assert.equal(Object.keys(expected).length, Object.keys(SIGNAL_NAMES).length);
    for (const [name, value] of Object.entries(expected)) {
      if (prelude !== ':root{' && KEPT_DARK.includes(name)) continue;
      assert.ok(name in actual, `${name} is missing`);
      assert.ok(same(actual[name], value), `${name} should be ${value}, is ${actual[name]}`);
    }
  });
}

// --canvas-clear is the sheet with no alpha (a fade's end), so it follows --canvas.
const OVERRIDDEN = new Set([...Object.values(SIGNAL_NAMES), '--canvas-clear', '--panel']); // and --panel is a card (README: "cards and panels")

for (const [file, selector] of [
  ['board-light.html', ':root {'],
  ['board-dark.html', ":root[data-theme='dark']"],
  ['board-dark.html', ":root:not([data-theme='light'])"],
]) {
  test(`${selector} matches ${file} where the merged direction says nothing`, () => {
    const actual = declarations(selector);
    for (const [name, value] of Object.entries(mockupTokens(file))) {
      if (name.startsWith('--face-') || OVERRIDDEN.has(name)) continue;
      assert.ok(name in actual, `${name} is missing`);
      assert.ok(same(actual[name], value), `${name} should be ${value}, is ${actual[name]}`);
    }
  });
}

test('the font tokens exist', () => {
  for (const name of ['--font-sans', '--font-mono', '--font-display'])
    assert.ok(css.includes(`${name}:`));
});

test('no colour literal outside tokens.css', () => {
  const literal = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b|\b(?:rgba?|hsla?)\(/i;
  const found = readdirSync('apps/web/src', { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`)
    .filter((path) => path !== 'apps/web/src/styles/tokens.css')
    .filter((path) => literal.test(readFileSync(path, 'utf8')));
  assert.deepEqual(found, []);
});

const faces = ['anna', 'piotr', 'jan', 'tom']; // the people drawings; the customer drawing is not a person's face

for (const [file, selector] of [
  ['board-light.html', ':root {'],
  ['board-dark.html', ":root[data-theme='dark']"],
  ['board-dark.html', ":root:not([data-theme='light'])"],
]) {
  test(`face tokens in ${selector} match ${file}`, () => {
    const actual = declarations(selector);
    const mockup = mockupTokens(file);
    faces.forEach((name, index) => {
      for (const part of ['', '-ink', '-shade']) {
        const expected = mockup[`--face-${name}${part}`];
        const token = `--face-${index + 1}${part}`;
        if (expected === undefined)
          assert.ok(!(token in actual), `${token} has no value in the mockup`);
        else
          assert.ok(
            token in actual && same(actual[token], expected),
            `${token} should be ${expected}, is ${actual[token]}`,
          );
      }
    });
    assert.ok(
      !Object.keys(actual).some((name) => name.startsWith('--face-5')),
      'there is no fifth face',
    );
    // The rule face (automation) and the edge ring around faces have names of their own in the mockup.
    for (const token of ['--face-rule', '--face-rule-ink', '--face-edge'])
      assert.ok(
        token in actual && same(actual[token], mockup[token]),
        `${token} should be ${mockup[token]}, is ${actual[token]}`,
      );
  });
}

const LIGHT = ':root {';
const DARK = ":root[data-theme='dark']";
const DARK_SYSTEM = ":root:not([data-theme='light'])";
const trimmed = (block) =>
  Object.fromEntries(Object.entries(block).map(([name, value]) => [name, value.trim()]));

test('both dark blocks declare the same tokens, and the light block the same names', () => {
  assert.deepEqual(trimmed(declarations(DARK_SYSTEM)), trimmed(declarations(DARK)));
  assert.deepEqual(Object.keys(declarations(LIGHT)).sort(), Object.keys(declarations(DARK)).sort());
});

// Section 2.4 and 4.1 of docs/design/design-system.md: the same in both themes.
const SCALE = [
  ...[2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 72].map(
    (n) => `--space-${n}`,
  ),
  ...[
    'bar',
    'xs',
    'sm',
    'md',
    'field',
    'lg',
    'xl',
    'pill',
    'round',
    'key',
    'nav',
    'tile',
    'lane',
    'sheet',
    'modal',
    'card',
    'panel',
    'control',
  ].map((name) => `--radius-${name}`),
  ...[
    'mono-xs',
    'mono-sm',
    'mono-md',
    'caption',
    'small',
    'body',
    'emphasis',
    'lead',
    'name',
    'display-page',
    'display-section',
    'display-brand',
    'display-issue',
    'display-workspace',
    'display-reading',
  ].flatMap((role) => [`--fs-${role}`, `--lh-${role}`]),
  '--lh-long',
  ...['regular', 'medium', 'ui', 'semibold', 'strong', 'bold', 'display'].map((w) => `--fw-${w}`),
  '--tracking-display',
  '--tracking-key',
  '--stretch-mono',
  '--stretch-chip',
  ...['sm', 'md', 'lg', 'xl', 'xxl', 'chip', 'tag'].map((size) => `--control-${size}`),
  '--bar-height',
  ...['hairline', 'control', 'chip', 'ink', 'frame', 'selected', 'invalid', 'gap', 'edge'].map(
    (ring) => `--ring-${ring}`,
  ),
  '--divider',
  '--hover-veil',
  '--focus-ring',
  '--focus-offset',
  '--focus-offset-inset',
  ...['backdrop', 'content', 'bar', 'sticky', 'toast'].map((layer) => `--z-${layer}`),
  '--toast-lift',
  '--save-bar-cover',
  ...[
    'sidebar-width',
    'sidebar-collapsed',
    'sidebar-over',
    'sidebar-box',
    'sidebar-pad',
    'sheet-inset',
    'sheet-pad',
  ].map((name) => `--${name}`),
  ...['reading-max', 'side-panel', 'measure-reading', 'lane-min', 'done-open', 'done-rail'].map(
    (name) => `--${name}`,
  ),
  '--page-wide',
  '--page-form',
  '--aside-width',
  '--rail-width',
  '--auth-width',
  '--measure',
  '--measure-prose',
  '--dialog-width',
  ...['width', 'top', 'input', 'row', 'list-max'].map((name) => `--command-${name}`),
  '--gutter',
  '--gutter-narrow',
  '--page-pad-top',
  '--page-pad-bottom',
  '--page-pad-bottom-form',
  ...['press', 'fast', 'base', 'slow', 'stagger', 'shimmer', 'spin', 'pulse', 'flow'].map(
    (name) => `--dur-${name}`,
  ),
  '--dur-reveal',
  '--dur-beacon',
  '--stagger-max',
  '--delay-busy',
  '--curve-out',
  '--curve-in',
  '--curve-move',
  '--shift-sm',
  '--shift-md',
  '--lift',
  '--press-scale',
  '--transition-colors',
  '--transition-press',
];
// Section 4.3: reduced motion turns these, and only these, into an instant change.
const REDUCED_MOTION = [
  '--dur-press',
  '--dur-fast',
  '--dur-base',
  '--dur-slow',
  '--dur-stagger',
  '--shift-sm',
  '--shift-md',
  '--lift',
  '--press-scale',
];

/** The text of the block that `prelude` opens, braces matched; `rest` is the text without it. */
export function cutBlock(text, prelude) {
  const start = text.indexOf(prelude);
  if (start === -1) return { body: null, rest: text };
  let depth = 0;
  for (let i = text.indexOf('{', start); i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0)
      return {
        body: text.slice(text.indexOf('{', start) + 1, i),
        rest: text.slice(0, start) + text.slice(i + 1),
      };
  }
  throw new Error(`${prelude} is not closed`);
}

const declared = (text, name) =>
  text.match(new RegExp(`(?<![\\w-])${name}\\s*:`, 'g'))?.length ?? 0;

test('every scale and motion token is declared exactly once, outside the reduced-motion block', () => {
  const { body, rest } = cutBlock(css, '@media (prefers-reduced-motion: reduce)');
  assert.notEqual(body, null, 'the reduced-motion block is missing');
  const wrong = SCALE.filter((name) => declared(rest, name) !== 1);
  assert.deepEqual(wrong, [], 'declared zero or several times');
});

test('the reduced-motion block declares only the nine motion tokens', () => {
  const { body } = cutBlock(css, '@media (prefers-reduced-motion: reduce)');
  const names = [...(body ?? '').matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]);
  assert.deepEqual(names.sort(), [...REDUCED_MOTION].sort());
});

/** Every file the app's styles live in, except tokens.css: CSS files whole, and the `styles` of components. */
function styleSources() {
  return readdirSync('apps/web/src', { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`)
    .filter((path) => path !== 'apps/web/src/styles/tokens.css')
    .flatMap((path) => {
      if (path.endsWith('.css')) return [{ path, css: readFileSync(path, 'utf8') }];
      if (path.endsWith('.ts') && !path.endsWith('.spec.ts'))
        return [{ path, css: componentStyles(readFileSync(path, 'utf8')) }];
      return [];
    })
    .filter((source) => source.css !== '');
}

/** The CSS of `styles:` in a component: one template literal, or each literal of an array. */
export const componentStyles = (ts) => literals(ts, 'styles').join('\n');

/** The string literals (backtick, single or double quote) a component's metadata gives under `key`: one, or each of an array. */
function literals(ts, key) {
  const found = [];
  for (const match of ts.matchAll(new RegExp(`\\b${key}:\\s*`, 'g'))) {
    let i = match.index + match[0].length;
    const array = ts[i] === '[';
    if (array) i++;
    while (true) {
      while (/[\s,]/.test(ts[i] ?? '')) i++;
      const quote = ts[i];
      if (!['`', "'", '"'].includes(quote ?? '')) break;
      let end = i + 1;
      while (end < ts.length && ts[end] !== quote) end += ts[end] === '\\' ? 2 : 1;
      found.push(ts.slice(i + 1, end));
      i = end + 1;
      if (!array) break;
    }
  }
  return found;
}

test('the style scanner reads one literal and each literal of an array', () => {
  assert.equal(componentStyles('styles: `a { b: c; }`, x: `no`'), 'a { b: c; }');
  assert.equal(
    componentStyles("styles: [`a[x='y'] { b: c; }`, `d { e: f; }`]"),
    "a[x='y'] { b: c; }\nd { e: f; }",
  );
  assert.equal(componentStyles('template: `<p></p>`'), '');
  assert.equal(componentStyles("styles: ':host { padding: 16px }'"), ':host { padding: 16px }');
  assert.equal(
    componentStyles("styles: [\":host { z-index: 5 }\", 'a { b: \\'c\\' }']"),
    ":host { z-index: 5 }\na { b: \\'c\\' }",
  );
});

/** The width conditions that break the rules of section 2.4: anything but the two named breakpoints. */
export function wrongBreakpoints(text) {
  return [...text.matchAll(/@media([^{]*)\{/g)]
    .flatMap((match) => match[1].match(/\([^()]*width[^()]*\)/g) ?? [])
    .filter((query) => !['(width < 640px)', '(width < 900px)'].includes(query));
}

test('the breakpoint check allows only the two named breakpoints', () => {
  assert.deepEqual(wrongBreakpoints('@media (width < 640px) { a { b: c } }'), []);
  assert.deepEqual(wrongBreakpoints('@media (prefers-reduced-motion: reduce) { }'), []);
  assert.deepEqual(wrongBreakpoints('@media (max-width: 900px) { }'), ['(max-width: 900px)']);
  assert.deepEqual(wrongBreakpoints('@media (width >= 640px) { }'), ['(width >= 640px)']);
});

test('styles use only the named breakpoints, and only tokens.css knows the theme', () => {
  const found = styleSources().flatMap(({ path, css: text }) => [
    ...wrongBreakpoints(text).map((query) => `${path}: ${query}`),
    ...['prefers-color-scheme', '[data-theme']
      .filter((word) => text.includes(word))
      .map((word) => `${path}: ${word}`),
  ]);
  assert.deepEqual(found, []);
});

/** Tailwind's min-width variants of the two breakpoints, which point up (section 2.4: breakpoints point down, use `tw:max-narrow:` and `tw:max-split:`). */
export const upwardVariants = (template) =>
  template.match(/(?<![\w:-])tw:(?:narrow|split):[\w-]+/g) ?? [];

test('the variant check finds tw:narrow: and tw:split:, not their max- forms', () => {
  assert.deepEqual(
    upwardVariants(
      '<a class="tw:narrow:hidden tw:max-narrow:p-8 tw:split:flex tw:max-split:hidden"></a>',
    ),
    ['tw:narrow:hidden', 'tw:split:flex'],
  );
});

test('templates use no min-width breakpoint variant', () => {
  const found = appFiles()
    .filter((path) => !path.endsWith('.css'))
    .flatMap((path) => {
      const text = readFileSync(path, 'utf8');
      const templates = path.endsWith('.html') ? text : literals(text, 'template').join('\n');
      return upwardVariants(templates).map((variant) => `${path}: ${variant}`);
    });
  assert.deepEqual(found, []);
});

test('every looping animation has a reduced-motion form in the same file', () => {
  const found = styleSources()
    .filter(({ css: text }) => /\binfinite\b/.test(text))
    .filter(({ css: text }) => !text.includes('prefers-reduced-motion: reduce'))
    .map(({ path }) => path);
  assert.deepEqual(found, []);
});

/** The WCAG contrast ratio of two opaque `#rrggbb` colours. */
export function contrast(a, b) {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

test('the contrast formula gives the known ratios', () => {
  assert.equal(contrast('#000000', '#ffffff').toFixed(2), '21.00');
  assert.equal(contrast('#ffffff', '#ffffff').toFixed(2), '1.00');
  assert.equal(contrast('#767676', '#ffffff').toFixed(2), '4.54');
});

// Section 2.5 rule 8: [foreground, background, floor]. Text pairs need 4.5:1, rings and dots 3:1.
const PAIRS = [
  ['--text3', '--canvas', 4.5],
  ['--text3', '--card', 4.5],
  ['--chip-warn', '--card', 4.5],
  ['--chip-warn', '--canvas', 4.5], // At risk on Briefing's canvas; light 4.98, and 4.56 under two hover veils on a card (2026-11-28)
  ['--text', '--canvas', 3], // the focus ring's colour
  ['--text', '--card', 3],
  ['--on-ink', '--ink', 3], // the focus ring of a control on an ink surface
  ['--control-ring', '--field', 3],
  ['--select-ring', '--card', 3],
  ['--select-dot', '--card', 3],
  ['--danger-text', '--canvas', 4.5], // the error line of a field
  ['--danger-text', '--card', 4.5],
  ['--danger-text', '--panel', 4.5], // a danger menu item ("Disable Piotr…", "Remove…")
  ['--danger-text', '--field', 3], // the invalid ring
  ['--chip-danger-text', '--chip-danger-bg', 4.5], // a danger button under the pointer
  ['--card', '--select-dot', 4.5], // the chosen segment's label, and the tick of a checked checkbox
  ['--chip-ok', '--canvas', 3], // the check beside "Copied" in a code block
  ['--chip-ok', '--card', 3], // the check beside "Copied" next to the secret
  ['--meter-future', '--card', 3], // the outline of a sprint meter's day still to come, its only cue
  ['--control-ring', '--canvas', 3], // the dashed slot where a dragged backlog row will land (backlog-c frame 09)
  ['--control-ring', '--card', 3], // the dashed drop area of an empty sprint (sprint frame 02), and today's outlined slot of a card's history strip (board-c frame 01)
  ['--text3', '--rail', 4.5], // the sidebar's quiet words (the email, "Your organisation")
  ['--text3', '--lane', 4.5], // a lane's quiet words
  ['--text2', '--rail', 4.5], // the sidebar's nav rows
  ['--accent', '--card', 3], // today's bar of the sprint meter, and the board's changed mark on a card (plan P2B Task 11)
  // An epic's tag: its name in the ink on the tint (epics design, "The web: the tag").
  ...['indigo', 'violet', 'plum', 'olive', 'moss'].map((colour) => [
    `--epic-${colour}-ink`,
    `--epic-${colour}-tint`,
    4.5,
  ]),
];

// The epics design's table, "The web: the tag": [ink, tint] in light and in dark, the prototype's values.
const EPIC = {
  indigo: [
    ['#5a4dcb', '#e5e2f8'],
    ['#b1aaf3', '#3a327b'],
  ],
  violet: [
    ['#793dc7', '#ece2f8'],
    ['#c7a6f2', '#4b2e70'],
  ],
  plum: [
    ['#9732ae', '#f4e2f8'],
    ['#e098f0', '#592964'],
  ],
  olive: [
    ['#596619', '#e5ecc6'],
    ['#abba5e', '#3b411b'],
  ],
  moss: [
    ['#3b6b1f', '#d9eecd'],
    ['#84c360', '#2a431b'],
  ],
};

for (const [selector, theme] of [
  [LIGHT, 0],
  [DARK, 1],
  [DARK_SYSTEM, 1],
]) {
  test(`${selector} declares the ten epic colours of the design`, () => {
    const block = trimmed(declarations(selector));
    for (const [colour, themes] of Object.entries(EPIC)) {
      const [ink, tint] = themes[theme];
      assert.equal(block[`--epic-${colour}-ink`]?.toLowerCase(), ink, `--epic-${colour}-ink`);
      assert.equal(block[`--epic-${colour}-tint`]?.toLowerCase(), tint, `--epic-${colour}-tint`);
    }
  });
}

for (const selector of [LIGHT, DARK]) {
  test(`declared pairs in ${selector} meet their contrast floor`, () => {
    const block = trimmed(declarations(selector));
    const resolve = (name) => {
      let value = block[name];
      for (let match; (match = value?.match(/^var\((--[\w-]+)\)$/));) value = block[match[1]];
      assert.match(value ?? '', /^#[0-9a-f]{6}$/i, `${name} is not an opaque colour: ${value}`);
      return value;
    };
    const low = PAIRS.map(([fg, bg, floor]) => [fg, bg, floor, contrast(resolve(fg), resolve(bg))])
      .filter(([, , floor, ratio]) => ratio < floor)
      .map(([fg, bg, floor, ratio]) => `${fg} on ${bg}: ${ratio.toFixed(2)} < ${floor}`);
    assert.deepEqual(low, []);
  });
}

/** Declarations that hold a raw length, duration, weight or z-index (section 2.5 rule 4). Custom properties are the component layer and may. */
export function rawValues(text) {
  const found = [];
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\([^)]*\)/g, 'url()');
  // A segment followed by `{` is a selector, a keyframe selector or an at-rule prelude; one that starts with `@` and ends in `;` is a statement such as @import.
  for (const match of clean.matchAll(/([^{};]*)([{};]|$)/g)) {
    const [, segment, end] = match;
    if (end === '{' || segment.trim().startsWith('@') || !segment.includes(':')) continue;
    const property = segment.slice(0, segment.indexOf(':')).trim();
    const value = segment.slice(segment.indexOf(':') + 1).trim();
    if (property.startsWith('--')) continue;
    if (
      /(?<![\w-])-?(?:\d*\.)?\d+(?:px|em|rem|ms|s)\b/.test(value) ||
      (property === 'font-weight' && /^\d+$/.test(value)) ||
      (property === 'font' && /(?:^|\s)\d{3}(?=\s|$)/.test(value)) ||
      (property === 'z-index' && /^-?\d+$/.test(value) && value !== '0')
    )
      found.push(`${property}: ${value}`);
  }
  return found;
}

test('the raw value check finds lengths, durations, weights and z-indexes, and nothing else', () => {
  assert.deepEqual(
    rawValues(`
      @import 'tailwindcss' prefix(tw);
      @media (width < 640px) { a { padding: 0 16px; } }
      @keyframes x { 50% { opacity: 0.5; } to { transform: translateY(var(--shift-sm)); } }
      @theme inline { --spacing-4: var(--space-4); --breakpoint-narrow: 640px; }
      b { --tile-size: 48px; inline-size: var(--tile-size); flex: 1 1 0; width: 100%; min-height: 100dvh; }
      c { background: url(data:image/png;base64,AAAA) no-repeat; transition: color 120ms; }
      d { font-weight: 600; z-index: 0; letter-spacing: 0.04em; }
      e { z-index: 10; margin: -2px; line-height: 1.5; font-size: var(--fs-body) }
      f { font: 600 var(--fs-body) var(--font-sans); font: inherit; font: var(--fw-ui) var(--fs-body) var(--font-sans) }
    `),
    [
      'padding: 0 16px',
      'transition: color 120ms',
      'font-weight: 600',
      'letter-spacing: 0.04em',
      'z-index: 10',
      'margin: -2px',
      'font: 600 var(--fs-body) var(--font-sans)',
    ],
  );
});

/** Static `style="` attributes in a template; `[style.--name]` bindings are allowed (rule 7). */
export const inlineStyles = (template) => template.match(/(?<![\w.[-])style="/g)?.length ?? 0;

test('the inline style check counts static style attributes only', () => {
  assert.equal(inlineStyles('<a style="x"></a><b [style.--i]="$index"></b><c [style]="s"></c>'), 1);
});

/** Patterns no file may contain, and `aria-describedby`, which only `ui/` may write (rule 9). */
export function forbidden(path, text) {
  const words = ['::ng-deep', 'ViewEncapsulation.None'];
  if (!path.startsWith('apps/web/src/app/ui/')) words.push('aria-describedby');
  return words.flatMap((word) =>
    text
      .split(word)
      .slice(1)
      .map(() => word),
  );
}

test('the forbidden pattern check allows aria-describedby inside ui/ only', () => {
  const text = '<input aria-describedby="x" /> ::ng-deep';
  assert.deepEqual(forbidden('apps/web/src/app/ui/atoms/input.ts', text), ['::ng-deep']);
  assert.deepEqual(forbidden('apps/web/src/app/projects/page.html', text), [
    '::ng-deep',
    'aria-describedby',
  ]);
});

function appFiles() {
  return readdirSync('apps/web/src', { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`)
    .filter((path) => /\.(ts|html|css)$/.test(path) && !path.endsWith('.spec.ts'));
}

/** Files that break rules 4, 7 and 9 today, with the number of violations each holds. A file may not gain one, and when it loses one the map is lowered in the same change. It is empty once the issue pages are migrated (section 2.5). The glyph templates under ui/ were moved there with their inline styles, which leave with the icon data-map rewrite; no other file under ui/ is ever in it (tested below). */
const LEGACY = {
  'raw values': {},
  'inline styles': {},
  'forbidden patterns': {},
};

// Section 2.5: files under ui/ are never in LEGACY. The glyph templates moved there with their inline styles are the one exception, until the icon data-map rewrite.
const MOVED_GLYPHS = ['priority-glyph.html', 'status-glyph.html', 'type-icon.html'].map(
  (name) => `apps/web/src/app/ui/atoms/${name}`,
);

test('no file under ui/ is in LEGACY but the moved glyph templates', () => {
  const found = Object.values(LEGACY)
    .flatMap((files) => Object.keys(files))
    .filter((path) => path.startsWith('apps/web/src/app/ui/') && !MOVED_GLYPHS.includes(path));
  assert.deepEqual(found, []);
});

function ratchet(rule, counts) {
  const actual = Object.fromEntries(
    Object.entries(counts)
      .filter(([, count]) => count > 0)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  const legacy = LEGACY[rule];
  const grew = Object.keys(actual).filter((path) => actual[path] > (legacy[path] ?? 0));
  const shrank = Object.keys(legacy).filter((path) => (actual[path] ?? 0) < legacy[path]);
  assert.ok(
    grew.length === 0 && shrank.length === 0,
    [
      grew.length ? `${rule} grew in: ${grew.join(', ')}. New code follows the rule.` : '',
      shrank.length ? `${rule} shrank in: ${shrank.join(', ')}. Lower the map.` : '',
      `LEGACY['${rule}'] for the current tree:`,
      JSON.stringify(actual, null, 2),
    ]
      .filter(Boolean)
      .join('\n'),
  );
}

test('no raw lengths, durations, weights or z-indexes in styles beyond the legacy ones', () => {
  ratchet(
    'raw values',
    Object.fromEntries(styleSources().map(({ path, css: text }) => [path, rawValues(text).length])),
  );
});

test('no static inline styles in templates beyond the legacy ones', () => {
  ratchet(
    'inline styles',
    Object.fromEntries(
      appFiles()
        .filter((path) => path.startsWith('apps/web/src/app/'))
        .map((path) => {
          const text = readFileSync(path, 'utf8');
          const templates = path.endsWith('.html') ? text : literals(text, 'template').join('\n');
          return [path, path.endsWith('.css') ? 0 : inlineStyles(templates)];
        }),
    ),
  );
});

test('no ::ng-deep, no ViewEncapsulation.None, and aria-describedby only in ui/, beyond the legacy ones', () => {
  ratchet(
    'forbidden patterns',
    Object.fromEntries(
      appFiles().map((path) => [path, forbidden(path, readFileSync(path, 'utf8')).length]),
    ),
  );
});

// Section 2.1 and 3.4: a part reads the colour tokens and never redeclares them; a parent recolours a child only through a component token the child documents as public (--priority-glyph-color, --type-icon-color).
test('no style redeclares a colour token of tokens.css', () => {
  const colours = new Set(Object.keys(declarations(LIGHT)));
  const found = styleSources().flatMap(({ path, css: text }) =>
    [...text.matchAll(/(?<![\w-])(--[\w-]+)\s*:/g)]
      .map((match) => match[1])
      .filter((name) => colours.has(name))
      .map((name) => `${path}: ${name}`),
  );
  assert.deepEqual(found, []);
});

test('a control on an ink surface rings in --on-ink, not the --text ring that matches the ink in light', () => {
  const styles = componentStyles(readFileSync('apps/web/src/app/toasts/toasts.ts', 'utf8'));
  const { body } = cutBlock(styles, 'button:focus-visible');
  assert.match(body ?? '', /outline-color:\s*var\(--on-ink\)/);
});

test('each face tone takes the colours of its own face tokens, tone 3 the tile shade', () => {
  const styles = componentStyles(readFileSync('apps/web/src/app/ui/atoms/face.ts', 'utf8'));
  const tokens = declarations(LIGHT);
  for (const n of [1, 2, 3, 4]) {
    const expected = {
      '--face-base': `var(--face-${n})`,
      '--face-ink': `var(--face-${n}-ink)`,
      // Face 3 has no shade (the mockup draws Jan S. without one): a drawing that shades in tone 3 takes the tile's (issue-c-rail frame 09).
      '--face-shade':
        `--face-${n}-shade` in tokens ? `var(--face-${n}-shade)` : 'var(--tile-3-shade)',
    };
    const actual = trimmed(declarations(`[data-tone='${n}']`, styles));
    assert.deepEqual(actual, expected, `tone ${n}`);
  }
});

test('a reorder never fades the page: the page transition rules skip the reorder type, which keeps the root out', () => {
  const motion = readFileSync('apps/web/src/styles/motion.css', 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
  const selectors = [...motion.matchAll(/([^{}]*)\{/g)].map((match) => match[1].trim());
  const page = selectors
    .flatMap((selector) => selector.split(/,\s*(?=html)/))
    .filter((selector) => /::view-transition-(old|new)\(root\)/.test(selector));
  assert.notDeepEqual(page, [], 'the page transition rules are missing');
  // The theme's circle (shell redesign) is the one other transition of the root: its own rules, under its own type.
  for (const selector of page)
    assert.match(
      selector,
      /^html:not\(:active-view-transition-type\(reorder, theme\)\)::view-transition-(old|new)\(root\)$|^html:active-view-transition-type\(theme\)::view-transition-(old|new)\(root\)$/,
    );
  assert.ok(
    selectors.includes('html:active-view-transition-type(reorder)'),
    'the reorder type keeps the root out of the transition',
  );
});

/** A length token of tokens.css in px, through the var() it names. */
const px = (name) => {
  const value = new RegExp(`(?<![\\w-])${name}\\s*:\\s*([^;]+);`).exec(css)?.[1].trim();
  assert.ok(value, `${name} is declared`);
  const named = /^var\((--[\w-]+)\)$/.exec(value);
  return named ? px(named[1]) : parseFloat(value);
};

// The board's lanes fill its strip in whole lanes (board-lanes.css, the owner 2026-12-20): k lanes fit from k × (--lane-min + --board-gap), less the last gap, with --space-4 before the first lane and after the last, written as a number in each container query. A token changed without them would clamp the lanes at --lane-min and cut the last one at the strip's edge. The strip starts at the gutter less those 4 px (the owner 2026-12-24), in that file alone, which the board and its skeleton both take, so the skeleton's lanes start where the board's do.
test('the board’s whole-lane breakpoints follow --lane-min, --board-gap and the 4 px at each end of a strip that starts at the gutter', () => {
  const lanes = readFileSync('apps/web/src/app/issues/board-lanes.css', 'utf8');
  assert.match(lanes, /max\(\s*var\(--lane-min\),/);
  assert.match(
    lanes,
    /100cqi - 2 \* var\(--space-4\) - \(var\(--lane-share\) - 1\) \* var\(--board-gap\)/,
  );
  assert.match(
    lanes,
    /\.strip \{[^}]*margin-inline-start: calc\(var\(--board-gutter\) - var\(--space-4\)\);/,
  );
  assert.match(lanes, /\.columns \{[^}]*padding-inline: var\(--space-4\);/);
  for (const file of ['board-page.css', 'board-skeleton.ts']) {
    const own = readFileSync(`apps/web/src/app/issues/${file}`, 'utf8');
    assert.doesNotMatch(own, /\.(strip|columns) \{[^}]*(margin|padding)[^}]*--board-gutter/, file);
    assert.match(own, /board-lanes\.css/, `${file} takes board-lanes.css`);
  }
  const fits = [
    ...lanes.matchAll(
      /@container board-strip \(width >= (\d+)px\) \{\s*\.columns \{\s*--lane-fit: (\d+);/g,
    ),
  ];
  // Every board-strip breakpoint, none skipped because its block reads another way.
  assert.ok(fits.length >= 2, `${fits.length} breakpoints`);
  assert.equal(
    fits.length,
    lanes.match(/@container board-strip\b/g).length,
    'a board-strip block not read',
  );
  const [lane, gap] = [px('--lane-min'), px('--board-gap')];
  for (const [, width, k] of fits)
    assert.equal(Number(width), Number(k) * (lane + gap) - gap + 2 * px('--space-4'), `${k} lanes`);
  // The board and its skeleton show the lane switcher below the two-lane breakpoint, read in px from the strip's width (jsdom runs no container queries).
  const page = readFileSync('apps/web/src/app/issues/board-lane-switch.ts', 'utf8');
  assert.equal(
    Number(/export const TWO_LANES = (\d+);/.exec(page)?.[1]),
    Number(fits.find(([, , k]) => k === '2')?.[1]),
    'TWO_LANES in board-lane-switch.ts is the strip width that holds two lanes',
  );
});

// Minors round 5 m5: an idea's Details skeleton lays a field's name out unseen in the rail's term column with fields, less the 8 before the rail's words. The two widths are typed in two parts, so a change to either fails here rather than letting the skeleton's rows drift from the drawn ones.
test('the skeleton’s field names are as wide as the rail’s term column with fields, less the 8 before its words', () => {
  const rail = readFileSync('apps/web/src/app/issues/details-rail.ts', 'utf8');
  const column = Number(rail.match(/\.with-fields \{\s*--rail-label: (\d+)px;/)[1]);
  assert.match(rail, /\n {4}dt \{[^}]*padding-inline-start: var\(--space-8\);/);
  const term = readFileSync('apps/web/src/app/issues/skeleton-term.ts', 'utf8');
  assert.equal(Number(term.match(/--term-w: (\d+)px;/)[1]), column - px('--space-8'));
});
