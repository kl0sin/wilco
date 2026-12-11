import { describe, expect, it } from 'vitest';
import { AUTH, CliError, REFUSED, USAGE } from './errors.js';
import { ANSI } from './format.js';
import { clean, failure, pick, render } from './output.js';

// What a person's text in wilco may hold to take over a terminal: a clipboard write (OSC 52), a screen clear (CSI), a link that shows other words than it opens (OSC 8), a CSI in its one-character C1 form, a carriage return that overwrites the line, DEL and BEL.
const HOSTILE = [
  '\u001b]52;c;ZXZpbA==\u0007',
  '\u001b[2J\u001b[H',
  '\u001b]8;;https://evil.example.com\u001b\\docs\u001b]8;;\u001b\\',
  '\u009b2J',
  '\r',
  '\u007f',
  '\u0007',
].join('');
const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/;

describe('clean', () => {
  it('removes every control character but line breaks and tabs', () => {
    const shown = clean(`Fix ${HOSTILE}the map\tnow\n`, false);
    expect(shown).not.toMatch(CONTROLS);
    expect(shown).toContain('Fix ');
    expect(shown).toContain('the map\tnow\n');
  });

  it("keeps the CLI's own bold and dim on a terminal, and only those", () => {
    const line = `${ANSI.bold('DSP-12')} ${HOSTILE}${ANSI.dim('Today')}`;
    // What is left of the hostile sequences is plain, harmless text.
    expect(clean(line, true)).toBe(
      '\u001b[1mDSP-12\u001b[22m ]52;c;ZXZpbA==[2J[H]8;;https://evil.example.com\\docs]8;;\\2J\u001b[2mToday\u001b[22m',
    );
    expect(clean(line, false)).not.toMatch(CONTROLS);
  });
});

describe('render', () => {
  const secrets = new Set<string>();

  it('prints the lines cleaned', () => {
    const text = render(
      { lines: [`DSP-12  ${HOSTILE}Sign-in loop`] },
      { json: false, styled: false, secrets },
    );
    expect(text).not.toMatch(CONTROLS);
    expect(text).toMatch(/^DSP-12 {2}.*Sign-in loop\n$/);
  });

  it('escapes every control character in --json, C1 and DEL included, and stays JSON', () => {
    const data = { issue: { title: `Sign-in ${HOSTILE}loop` } };
    const text = render({ lines: [], data }, { json: true, styled: true, secrets });
    expect(text).not.toMatch(CONTROLS);
    expect(text).toContain('\\u009b');
    expect(text).toContain('\\u007f');
    expect(JSON.parse(text)).toEqual(data);
  });

  it('prints the lines for --json when a command has no data', () => {
    expect(render({ lines: ['Done.'] }, { json: true, styled: false, secrets })).toBe('Done.\n');
  });
});

describe('failure', () => {
  it('is one cleaned line on stderr with the exit code of the error', () => {
    expect(failure(new CliError(`Issue ${HOSTILE}not found.`, REFUSED), new Set())).toEqual({
      text: expect.not.stringMatching(CONTROLS),
      code: REFUSED,
    });
    expect(failure(new CliError('wilco move takes KEY and STATUS.', USAGE), new Set()).code).toBe(
      USAGE,
    );
    expect(failure(new Error('boom'), new Set())).toEqual({ text: 'boom\n', code: REFUSED });
    expect(failure('odd', new Set())).toEqual({ text: 'odd\n', code: REFUSED });
  });

  it('never shows a token, also when the server echoes it back', () => {
    const secrets = new Set(['wl_live_7f3a9c']);
    // A 401 body that echoes the header, and a tool refusal that quotes it.
    const echoed = failure(
      new CliError('Refused header Authorization: Bearer wl_live_7f3a9c.', AUTH),
      secrets,
    );
    expect(echoed).toEqual({ text: 'Refused header Authorization: Bearer [token].\n', code: AUTH });
    const quoted = failure(new CliError('No issue "wl_live_7f3a9c".', REFUSED), secrets);
    expect(quoted.text).toBe('No issue "[token]".\n');
    // Echoed with a control character inside: whole again once cleaned, and hidden then.
    expect(failure(new CliError('Got wl_live_\u001b7f3a9c.'), secrets).text).toBe('Got [token].\n');
    const printed = render(
      { lines: ['title wl_live_7f3a9c'], data: { title: 'wl_live_7f3a9c' } },
      { json: true, styled: false, secrets },
    );
    expect(printed).not.toContain('wl_live_7f3a9c');
  });

  it('hides a token holding a control character, as sent and as cleaned', () => {
    const secrets = new Set(['wl_ab\ncd']);
    expect(failure(new CliError('Saw wl_ab\ncd and wl_abcd.'), secrets).text).toBe(
      'Saw [token] and [token].\n',
    );
    expect(
      render({ lines: [], data: { said: 'wl_ab\ncd' } }, { json: true, styled: false, secrets }),
    ).not.toContain('cd');
  });
});

describe('pick', () => {
  const list = {
    issues: [
      { key: 'DSP-1', title: 'One', status: { name: 'To do', category: 'todo' } },
      { key: 'DSP-2', title: 'Two', status: { name: 'Done', category: 'done' } },
    ],
    nextCursor: null,
  };

  it('keeps the fields of each item of a list, a field inside another with a dot', () => {
    expect(pick(list, ['key', 'status.name'])).toEqual([
      { key: 'DSP-1', status: { name: 'To do' } },
      { key: 'DSP-2', status: { name: 'Done' } },
    ]);
    expect(pick({ issues: [], nextCursor: null }, ['key'])).toEqual([]);
  });

  it('keeps the fields of the record a view answers, or of the answer itself', () => {
    const view = { issue: { key: 'DSP-1', title: 'One', labels: [] }, links: [] };
    expect(pick(view, ['key', 'labels'])).toEqual({ key: 'DSP-1', labels: [] });
    expect(pick({ url: 'https://w.example.com', name: 'Tom R.' }, ['name'])).toEqual({
      name: 'Tom R.',
    });
  });

  it('keeps the list or record that has every field asked for, an issue with files and comments', () => {
    const view = {
      comments: [{ id: 'c1', body: 'Seen it', author: { name: 'Tom R.' } }],
      issue: { id: 'i1', key: 'DSP-1', title: 'One', version: 3 },
      descriptionNextCursor: null,
      attachments: [{ id: 'f1', name: 'trace.csv', size: 5 }],
    };
    expect(pick(view, ['id', 'body'])).toEqual([{ id: 'c1', body: 'Seen it' }]);
    expect(pick(view, ['key', 'title'])).toEqual({ key: 'DSP-1', title: 'One' });
    expect(pick(view, ['id', 'version'])).toEqual({ id: 'i1', version: 3 });
    expect(pick(view, ['id', 'name', 'size'])).toEqual([{ id: 'f1', name: 'trace.csv', size: 5 }]);
  });

  it('names the fields there are when one is not', () => {
    expect(() => pick(list, ['key', 'nope'])).toThrow(
      '--json has no field nope here. Its fields: key, title, status.',
    );
    expect(() => pick({ issue: { key: 'DSP-1' }, links: [] }, ['owner'])).toThrow(
      '--json has no field owner here. Its fields: key.',
    );
  });

  it('prints only the picked fields with --json', () => {
    expect(
      render(
        { lines: ['ignored'], data: list },
        { json: true, fields: ['key'], styled: false, secrets: new Set() },
      ),
    ).toBe('[\n  {\n    "key": "DSP-1"\n  },\n  {\n    "key": "DSP-2"\n  }\n]\n');
  });
});
