import { ANNA } from '../session/testing';
import { readRecent, rememberRecent, switchTarget, switcherRows } from './recent-projects';

const ME = ANNA.user.id;

describe('recent projects', () => {
  beforeEach(() => localStorage.clear());

  it('lists the recent projects of this browser first, newest first, and keeps at most five', async () => {
    rememberRecent('OPS', ME);
    expect(readRecent(ME)).toEqual(['OPS']);
    for (const key of ['A1', 'A2', 'A3', 'A4', 'A5', 'A6']) rememberRecent(key, ME);
    expect(readRecent(ME)).toEqual(['A6', 'A5', 'A4', 'A3', 'A2']);
    // A project visited again moves to the top once, never twice in the list.
    rememberRecent('A4', ME);
    expect(readRecent(ME)).toEqual(['A4', 'A6', 'A5', 'A3', 'A2']);
    const rows = [
      { key: 'FLT', name: 'Fleet' },
      { key: 'OPS', name: 'Operations' },
      { key: 'A2', name: 'Two' },
    ];
    expect(switcherRows(rows, ['A2', 'OPS'], '').map((row) => row.key)).toEqual([
      'A2',
      'OPS',
      'FLT',
    ]);
  });
  it('falls back to the first projects when storage is empty, unreadable or blocked', () => {
    localStorage.setItem(`wilco.recent-projects.${ME}`, '{not json');
    expect(readRecent(ME)).toEqual([]);
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    try {
      expect(readRecent(ME)).toEqual([]);
      expect(() => rememberRecent('FLT', ME)).not.toThrow();
    } finally {
      Storage.prototype.getItem = original;
    }
  });
  it('finds a project by name or key and stays short among hundreds', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ key: `P${i}`, name: `Project ${i}` }));
    expect(switcherRows(many, [], '').length).toBe(5);
    expect(switcherRows(many, [], 'project').length).toBe(8);
    expect(switcherRows(many, [], 'p29').map((row) => row.key)).toEqual([
      'P29',
      'P290',
      'P291',
      'P292',
      'P293',
      'P294',
      'P295',
      'P296',
    ]);
    expect(switcherRows([{ key: 'OPS', name: 'Operations' }], [], 'nothing')).toEqual([]);
  });
  it("keeps each person's recent projects apart: another person on this browser starts with none, and nobody's list is cleared", () => {
    rememberRecent('OPS', ME);
    expect([readRecent('someone-else'), readRecent(null)]).toEqual([[], []]);
    rememberRecent('FLT', 'someone-else');
    expect([readRecent(ME), readRecent('someone-else')]).toEqual([['OPS'], ['FLT']]);
  });
  it('keeps the view when switching: Board stays Board, an issue or a section goes to the view', () => {
    expect([
      switchTarget('/projects/FLT/board?scope=open', 'OPS'),
      switchTarget('/projects/FLT/backlog', 'OPS'),
      switchTarget('/projects/FLT/settings/types', 'OPS'),
      switchTarget('/projects/FLT', 'OPS'),
      switchTarget('/issues/FLT-4', 'OPS'),
    ]).toEqual([
      '/projects/OPS/board',
      '/projects/OPS/backlog',
      '/projects/OPS/settings',
      '/projects/OPS',
      '/projects/OPS',
    ]);
  });
});
