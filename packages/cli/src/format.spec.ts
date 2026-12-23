import { describe, expect, it } from 'vitest';
import {
  ANSI,
  colours,
  columns,
  dayOf,
  lastChange,
  localTimes,
  paragraphs,
  plainText,
  table,
  wrap,
} from './format.js';

describe('colours', () => {
  it('only on a terminal, never with NO_COLOR or a dumb terminal', () => {
    expect(colours({ isTTY: true }, {})).toBe(true);
    expect(colours({ isTTY: false }, {})).toBe(false);
    expect(colours({}, {})).toBe(false);
    expect(colours({ isTTY: true }, { NO_COLOR: '1' })).toBe(false);
    expect(colours({ isTTY: true }, { TERM: 'dumb' })).toBe(false);
    // An empty NO_COLOR is no request (no-color.org).
    expect(colours({ isTTY: true }, { NO_COLOR: '' })).toBe(true);
  });
});

describe('wrap', () => {
  it('breaks between words only, and hangs the lines after the first', () => {
    expect(wrap('Sign-in loop on the driver app after an update', 20)).toEqual([
      'Sign-in loop on the',
      'driver app after an',
      'update',
    ]);
    expect(wrap('Sign-in loop on the driver app', 14, 2)).toEqual([
      'Sign-in loop',
      '  on the',
      '  driver app',
    ]);
  });

  it('keeps a word longer than the line whole, and never breaks in a pipe', () => {
    expect(wrap('see https://wilco.example.com/issues/DSP-12 now', 12)).toEqual([
      'see',
      'https://wilco.example.com/issues/DSP-12',
      'now',
    ]);
    const long = 'word '.repeat(100).trim();
    expect(wrap(long, Number.POSITIVE_INFINITY)).toEqual([long]);
  });
});

describe('columns', () => {
  it('counts a wide character as two, a cluster as one character', () => {
    expect(columns('Dark map')).toBe(8);
    expect(columns('地図が暗い')).toBe(10);
    expect(columns('ｱ')).toBe(1);
    expect(columns('ＡＢ')).toBe(4);
    expect(columns('Ship 🚚')).toBe(7);
    expect(columns('❤️ é')).toBe(4);
  });

  it('wraps by columns, and breaks text without spaces between its wide characters', () => {
    expect(wrap('配送アプリの地図が暗い', 10)).toEqual(['配送アプリ', 'の地図が暗', 'い']);
    expect(wrap('Map 地図が暗い after the update', 12)).toEqual([
      'Map 地図が暗',
      'い after the',
      'update',
    ]);
  });
});

describe('table', () => {
  const rows = [
    ['KEY', 'STATUS', 'TITLE'],
    ['DSP-12', 'In progress', 'Sign-in loop on the driver app after an update'],
    ['DSP-9', 'To do', 'Dark map'],
  ];

  it('aligns the columns and wraps the last one under itself', () => {
    expect(table(rows, 47)).toEqual([
      'KEY     STATUS       TITLE',
      'DSP-12  In progress  Sign-in loop on the driver',
      '                     app after an update',
      'DSP-9   To do        Dark map',
    ]);
  });

  it('puts the last column under its row where it would have under 20 columns, and never runs wider', () => {
    const issues = [
      ['KEY', 'STATUS', 'ASSIGNEE', 'UPDATED', 'TITLE'],
      [
        'DSP-12',
        'In progress',
        'Anna K.',
        'Today, 09:05',
        'Sign-in loop on the driver app after an update',
      ],
      ['DSP-9', 'To do', '-', 'Yesterday', '配送アプリの地図が暗い時がある'],
    ];
    const lines = table(issues, 40);
    // Every row breaks at the same cell as the header: UPDATED is as wide as its widest cell.
    expect(lines).toEqual([
      'KEY     STATUS       ASSIGNEE',
      '  UPDATED',
      '  TITLE',
      'DSP-12  In progress  Anna K.',
      '  Today, 09:05',
      '  Sign-in loop on the driver app after',
      '  an update',
      'DSP-9   To do        -',
      '  Yesterday',
      '  配送アプリの地図が暗い時がある',
    ]);
    expect(Math.max(...lines.map(columns))).toBeLessThanOrEqual(40);
    // The later lines are two spaces in, so their room is 20 at 22: ASSIGNEE and UPDATED (8 + 2 + 12) take a line each.
    expect(table(issues, 22)).toEqual([
      'KEY     STATUS',
      '  ASSIGNEE',
      '  UPDATED',
      '  TITLE',
      'DSP-12  In progress',
      '  Anna K.',
      '  Today, 09:05',
      '  Sign-in loop on the',
      '  driver app after an',
      '  update',
      'DSP-9   To do',
      '  -',
      '  Yesterday',
      '  配送アプリの地図が暗',
      '  い時がある',
    ]);
    expect(table(rows, 32)).toEqual([
      'KEY     STATUS',
      '  TITLE',
      'DSP-12  In progress',
      '  Sign-in loop on the driver app',
      '  after an update',
      'DSP-9   To do',
      '  Dark map',
    ]);
  });

  it('at 12 columns and below, wraps an indented cell by words, and drops the indent where it would push a line past the end', () => {
    const issues = [
      ['KEY', 'STATUS', 'ASSIGNEE', 'UPDATED', 'TITLE'],
      ['DSP-12', 'In progress', 'Anna K.', 'Today, 09:05', 'Sign-in loop after an update'],
      ['DSP-9', 'To do', '-', 'Yesterday', '配送アプリの地図が暗い'],
    ];
    expect(table(issues, 12)).toEqual([
      'KEY',
      '  STATUS',
      '  ASSIGNEE',
      '  UPDATED',
      '  TITLE',
      'DSP-12',
      '  In',
      '  progress',
      '  Anna K.',
      '  Today,',
      '  09:05',
      '  Sign-in',
      '  loop after',
      '  an update',
      'DSP-9',
      '  To do',
      '  -',
      '  Yesterday',
      '  配送アプリ',
      '  の地図が暗',
      '  い',
    ]);
    for (const width of [12, 11, 10, 9])
      expect(Math.max(...table(issues, width).map(columns))).toBeLessThanOrEqual(width);
    expect(table(issues, 8).slice(0, 5)).toEqual([
      'KEY',
      '  STATUS',
      'ASSIGNEE',
      'UPDATED',
      '  TITLE',
    ]);
    // Narrower still, a cell's word wider than the whole line ("Yesterday" at 8) starts the line too: no indented line runs past.
    for (const width of [8, 7])
      for (const line of table(issues, width).filter((each) => each.startsWith('  ')))
        expect(columns(line), line).toBeLessThanOrEqual(width);
    // A word wider than the whole line stays whole, two spaces in, as before.
    expect(table([['DSP-3', 'Done', 'https://yard.example.com/gate']], 12)).toEqual([
      'DSP-3  Done',
      '  https://yard.example.com/gate',
    ]);
  });

  it('aligns columns and wraps the last one by the columns a wide character takes', () => {
    expect(
      table(
        [
          ['DSP-3', '地図', 'Dark map on the driver app at night'],
          ['DSP-12', 'Done', '配送アプリの地図が暗い時がある'],
        ],
        40,
      ),
    ).toEqual([
      'DSP-3   地図  Dark map on the driver app',
      '              at night',
      'DSP-12  Done  配送アプリの地図が暗い時が',
      '              ある',
    ]);
  });

  it('is one line a row in a pipe', () => {
    expect(table(rows, Number.POSITIVE_INFINITY)).toHaveLength(3);
  });

  it('dims the header on a terminal, after the columns are measured', () => {
    const lines = table(rows, 80, { header: true, style: ANSI });
    expect(lines[0]).toBe('\u001b[2mKEY     STATUS       TITLE\u001b[22m');
    expect(lines[1]).toBe('DSP-12  In progress  Sign-in loop on the driver app after an update');
  });

  it('prints nothing for no rows', () => {
    expect(table([], 80)).toEqual([]);
  });
});

describe('dates', () => {
  const now = new Date(2026, 11, 10, 16, 0);

  it('says when as the app does', () => {
    expect(lastChange(new Date(2026, 11, 10, 9, 5), now)).toBe('Today, 09:05');
    expect(lastChange(new Date(2026, 11, 9, 23, 59), now)).toBe('Yesterday');
    expect(lastChange(new Date(2026, 11, 7, 12, 0), now)).toBe('Mon 7 Dec');
    expect(lastChange(new Date(2026, 10, 16, 12, 0), now)).toBe('16 Nov');
    expect(lastChange(new Date(2025, 10, 16, 12, 0), now)).toBe('16 Nov 2025');
    expect(lastChange(new Date('nonsense'), now)).toBe('');
  });

  it('writes a day alone as the app does', () => {
    expect(dayOf('2026-12-01', now)).toBe('1 Dec');
    expect(dayOf('2027-01-14', now)).toBe('14 Jan 2027');
  });

  it("turns the tools' UTC times into the app's words in this zone", () => {
    const at = new Date(Date.UTC(2026, 11, 10, 10, 2));
    expect(localTimes('DSP-12 Sign-in loop: assigned to you (2026-12-10 10:02 UTC)', now)).toBe(
      `DSP-12 Sign-in loop: assigned to you (${lastChange(at, now)})`,
    );
  });
});

describe('plainText', () => {
  it('reads Markdown as plain words', () => {
    const markdown = [
      '## Steps',
      '',
      '* Open the **driver app** and sign in as [@Tom R.](mention:user/019aa0c0-0000-7000-8000-000000000001)',
      '2. See `/login` again, as in [the log](https://logs.example.com/1) and [DSP-3](/issues/DSP-3)',
      '',
      '![screen.png](/api/v1/attachments/1/view)',
      '',
      '```',
      'GET /login 302',
      '```',
      'Not \\*bold\\*, but *this* and ~~that~~.',
    ].join('\n');
    expect(plainText(markdown)).toBe(
      [
        'Steps',
        '',
        '- Open the driver app and sign in as @Tom R.',
        '2. See /login again, as in the log (https://logs.example.com/1) and DSP-3',
        '',
        '[picture: screen.png]',
        '',
        '    GET /login 302',
        'Not *bold*, but this and that.',
      ].join('\n'),
    );
  });
});

describe('paragraphs', () => {
  it('wraps prose, hangs list items, leaves code as it is', () => {
    const text = [
      'The driver app asks to sign in again after each update.',
      '- Open the app after the update',
      '    GET /login 302 GET /login 302 GET /login 302',
    ].join('\n');
    expect(paragraphs(text, 24, 2)).toEqual([
      '  The driver app asks to',
      '  sign in again after',
      '  each update.',
      '  - Open the app after',
      '    the update',
      '      GET /login 302 GET /login 302 GET /login 302',
    ]);
  });
});
