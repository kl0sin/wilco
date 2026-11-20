import type { ProjectDetail } from '@wilco/contracts';
import {
  cleanClientName,
  personLines,
  projectLines,
  schemaLines,
  sliceText,
  SLICE,
} from './text.js';

describe('cleanClientName', () => {
  it.each([
    ['Claude Code', 'Claude Code'],
    ['  codex-cli/0.9 \n', 'codex-cli/0.9'],
    ['a\u0000b\u001bc\u007f', 'abc'],
    ['x\uD800y', 'xy'],
    // A right-to-left override, a zero-width space and a left-to-right isolate: each could show the name reversed or hide part of it.
    ['Claude‮ edoC​⁦', 'Claude edoC'],
    ['🙂'.repeat(101), '🙂'.repeat(100)],
    ['\u0000\u0000', null],
    ['', null],
    ['   ', null],
    [undefined, null],
    [42, null],
    [null, null],
  ])('cleans %j to %j', (value, expected) => {
    expect(cleanClientName(value)).toBe(expected);
  });
  it('keeps 100 code points of a name of a megabyte', () => {
    expect(cleanClientName('n'.repeat(1024 * 1024))).toBe('n'.repeat(100));
  });
});

describe('sliceText', () => {
  it('answers short text whole', () => {
    expect(sliceText('Seen on tablets.')).toEqual({ text: 'Seen on tablets.', next: null });
  });
  it('cuts at the last blank line near the end of a slice, and goes on from there', () => {
    const first = 'a'.repeat(9_500) + '\n\n';
    const text = first + 'b'.repeat(4_000);
    const one = sliceText(text);
    expect(one.text).toBe(first);
    const two = sliceText(text, one.next!);
    expect([two.text, two.next]).toEqual(['b'.repeat(4_000), null]);
  });
  it('cuts at a line break when there is no blank line, and at the slice size when there is neither', () => {
    expect(sliceText('a'.repeat(9_200) + '\n' + 'b'.repeat(2_000)).text).toHaveLength(9_201);
    expect(sliceText('c'.repeat(25_000)).text).toHaveLength(SLICE);
  });
  it('looks for a cut only within the last 1,000 characters of a slice', () => {
    // A blank line early in the slice loses to a line break near its end.
    const early = 'a'.repeat(100) + '\n\n' + 'b'.repeat(8_950) + '\n' + 'c'.repeat(5_000);
    expect(sliceText(early).text).toHaveLength(9_053);
    // A line break early in the slice is no cut at all: the slice is whole.
    expect(sliceText('a'.repeat(100) + '\n' + 'b'.repeat(20_000)).text).toHaveLength(SLICE);
  });
  it('never cuts a surrogate pair in two', () => {
    const text = 'a'.repeat(SLICE - 1) + '😀' + 'b';
    const one = sliceText(text);
    expect(one.text).toBe('a'.repeat(SLICE - 1));
    expect(sliceText(text, one.next!).text).toBe('😀b');
  });
  it.each([
    '',
    'nope',
    Buffer.from('-1').toString('base64url'),
    Buffer.from('99999').toString('base64url'),
    Buffer.from('1.5').toString('base64url'),
    // Decodes to "1" like the canonical "MQ", but this function never makes it.
    'MR',
  ])('refuses the cursor %j', (cursor) => {
    expect(() => sliceText('short', cursor)).toThrow(
      expect.objectContaining({ response: expect.objectContaining({ code: 'invalid_cursor' }) }),
    );
  });
  it('refuses a cursor that points between the two halves of a surrogate pair', () => {
    expect(() => sliceText('😀b', Buffer.from('1').toString('base64url'))).toThrow(
      expect.objectContaining({ response: expect.objectContaining({ code: 'invalid_cursor' }) }),
    );
  });
});

describe('the lines a read tool answers', () => {
  it('lists projects with their keys, a description after a colon', () => {
    expect(
      projectLines([
        { key: 'FLT', name: 'Fleet', description: null },
        { key: 'OPS', name: 'Operations', description: 'Servers and on-call.' },
      ]),
    ).toBe('FLT  Fleet\nOPS  Operations: Servers and on-call.');
    expect(projectLines([])).toBe('No projects you can see.');
  });
  it('names each move when not every status can reach every other', () => {
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const status = (n: number, name: string) => ({
      id: id(n),
      name,
      category: 'todo' as const,
      color: 'st-todo',
      resolutions: [],
    });
    const project: ProjectDetail = {
      id: id(9),
      key: 'FLT',
      name: 'Fleet',
      description: null,
      types: [{ id: id(8), name: 'Task', icon: 'task', level: 'standard' }],
      statuses: [status(1, 'To do'), status(2, 'Doing')],
      transitions: [
        { id: id(3), name: 'Doing', fromStatusId: id(1), toStatusId: id(2) },
        { id: id(4), name: 'To do', fromStatusId: null, toStatusId: id(1) },
      ],
    };
    expect(schemaLines(project).split('\n')).toEqual([
      'Fleet (FLT)',
      'Types: Task',
      'Statuses: To do (todo), Doing (todo)',
      'Moves:',
      'To do → Doing',
      'Any status → To do',
      'Priorities: highest, high, medium, low, lowest',
      'Sizes: XS, S, M, L, XL',
    ]);
  });
  it('lists people with their ids, or says nobody matched', () => {
    expect(personLines([{ id: 'a1', name: 'Anna K.' }], 'ann')).toBe('Anna K.  a1');
    expect(personLines([], '_')).toBe('Nobody matches "_".');
  });
});
