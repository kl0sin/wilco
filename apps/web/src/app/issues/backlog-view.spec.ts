import { readClosed, readView, rememberClosed, rememberView } from './backlog-view';

describe('backlog view memory', () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('starts grouped by epic, and remembers One list or Grouped per browser under wilco:backlog:view', () => {
    expect(readView()).toBe('grouped');
    rememberView('one');
    expect(localStorage.getItem('wilco:backlog:view')).toBe('one');
    expect(readView()).toBe('one');
    rememberView('grouped');
    expect(readView()).toBe('grouped');
    localStorage.setItem('wilco:backlog:view', 'columns');
    expect(readView()).toBe('grouped');
  });

  it('remembers the closed folds per project as the epics\' keys, "none" for No epic', () => {
    expect(readClosed('DSP')).toEqual([]);
    rememberClosed('DSP', ['epic:DSP-180', 'epic:none']);
    expect(localStorage.getItem('wilco:backlog:DSP:closed')).toBe('["DSP-180","none"]');
    expect(readClosed('DSP')).toEqual(['epic:DSP-180', 'epic:none']);
    expect(readClosed('DPF')).toEqual([]);
    localStorage.setItem('wilco:backlog:DPF:closed', '{"broken"');
    expect(readClosed('DPF')).toEqual([]);
    localStorage.setItem('wilco:backlog:DPF:closed', '[3, "DPF-12"]');
    expect(readClosed('DPF')).toEqual(['epic:DPF-12']);
  });

  it('works without storage: grouped, every fold open, and nothing thrown', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readView()).toBe('grouped');
    expect(readClosed('DSP')).toEqual([]);
    expect(() => rememberView('one')).not.toThrow();
    expect(() => rememberClosed('DSP', ['epic:DSP-180'])).not.toThrow();
  });
});
