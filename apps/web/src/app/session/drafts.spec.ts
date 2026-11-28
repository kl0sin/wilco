import { dropDraft, keepDraft, keepOnlyDraftsOf, readDraft, wasClosed } from './drafts';

const ANNA = '019aa0c0-0000-7000-8000-000000000001';
const PIOTR = '019aa0c0-0000-7000-8000-000000000002';

describe('drafts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });
  it('keeps a draft per person and issue until it is dropped', () => {
    expect(keepDraft(ANNA, 'FLT-2', 'A long draft')).toBe(true);
    expect([readDraft(ANNA, 'FLT-2'), readDraft(PIOTR, 'FLT-2'), readDraft(ANNA, 'FLT-3')]).toEqual(
      ['A long draft', null, null],
    );
    dropDraft(ANNA, 'FLT-2');
    expect(readDraft(ANNA, 'FLT-2')).toBeNull();
  });
  it("keeps only one person's drafts, or nobody's, and leaves other keys alone", () => {
    keepDraft(ANNA, 'FLT-2', 'Anna wrote');
    keepDraft(PIOTR, 'FLT-2', 'Piotr wrote');
    sessionStorage.setItem('other', 'kept');
    keepOnlyDraftsOf(PIOTR);
    expect([readDraft(ANNA, 'FLT-2'), readDraft(PIOTR, 'FLT-2')]).toEqual([null, 'Piotr wrote']);
    keepOnlyDraftsOf(null);
    expect([readDraft(PIOTR, 'FLT-2'), sessionStorage.getItem('other')]).toEqual([null, 'kept']);
  });
  it('tells a draft closed by Escape from one left open, an older or plain one reading as left open', () => {
    expect(
      [
        JSON.stringify({ markdown: 'Typed', baseline: '', version: 3, closed: true }),
        JSON.stringify({ markdown: 'Typed', id: 'c1', closed: true }),
        JSON.stringify({ markdown: 'Typed', baseline: '', version: 3 }),
        JSON.stringify({ markdown: 'Typed', closed: 'yes' }),
        'Typed as plain text by an older page',
        'null',
        null,
      ].map(wasClosed),
    ).toEqual([true, true, false, false, false, false, false]);
  });
  it('does without when storage is blocked', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    expect(keepDraft(ANNA, 'FLT-2', 'A long draft')).toBe(false);
    expect(() => {
      dropDraft(ANNA, 'FLT-2');
      keepOnlyDraftsOf(null);
    }).not.toThrow();
    expect(readDraft(ANNA, 'FLT-2')).toBeNull();
  });
});
