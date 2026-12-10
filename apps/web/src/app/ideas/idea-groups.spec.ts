import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { IdeaRow, IdeasBoard } from '@wilco/contracts';
import { IdeaGroups } from './idea-groups';
import { CLOSED_KEY } from './ideas.store';
import { DEFAULT_VIEW, IDEAS, idea, ideasBoard } from './testing';

const NOW = new Date('2026-11-27T10:00:00');

/** Sixty ideas, forty in Later (ideas design, "The web: states"): today's twenty-one, four more in Next and thirty-five more in Later. */
function sixty(): IdeaRow[] {
  const extra = Array.from({ length: 39 }, (_, at) =>
    idea(100 + at, `Another idea, number ${at + 1}`, 'A pitch.', {
      stage: 'triage',
      horizon: at < 4 ? 'Next' : 'Later',
      owner: 'tom',
      raised: 'olek',
      created: '11-01',
    }),
  );
  return [...IDEAS, ...extra];
}

async function render(board: IdeasBoard | null = ideasBoard()) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(IdeaGroups);
  fixture.componentRef.setInput('board', board);
  fixture.componentRef.setInput('now', NOW);
  const el = fixture.nativeElement as HTMLElement;
  document.body.append(el);
  await fixture.whenStable();
  const heads = () =>
    [...el.querySelectorAll('section.group')].map((section) => ({
      name: section.querySelector('h2 .gname')?.textContent?.trim() ?? null,
      sentence: section.querySelector('.gsay')?.textContent?.trim() ?? null,
      open: section.querySelector('h2 button')?.getAttribute('aria-expanded') ?? null,
      rows: section.querySelectorAll('li[data-key]').length,
    }));
  const fold = async (name: string) => {
    [...el.querySelectorAll<HTMLButtonElement>('h2 button')]
      .find((button) => button.textContent?.trim() === name)
      ?.click();
    await fixture.whenStable();
  };
  return { fixture, el, heads, fold };
}

describe('IdeaGroups', () => {
  beforeEach(() => localStorage.removeItem(CLOSED_KEY));
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(CLOSED_KEY);
    document.querySelectorAll('app-idea-groups').forEach((el) => el.remove());
  });

  it('groups by the view’s Horizon in its options’ order, then Not placed, then Shipped and Not doing last and closed; each head the fold’s button in an h2 with its sentence and no count', async () => {
    const { el, heads } = await render();
    expect(heads()).toEqual([
      { name: 'Now', sentence: 'Being built, or about to be', open: 'true', rows: 6 },
      { name: 'Next', sentence: 'Agreed, starting after what is now', open: 'true', rows: 5 },
      { name: 'Later', sentence: 'Worth doing, not planned yet', open: 'true', rows: 5 },
      { name: 'Not placed', sentence: 'Waiting for a place on a horizon', open: 'true', rows: 2 },
      { name: 'Shipped', sentence: 'Delivered lately', open: 'false', rows: 0 },
      { name: 'Not doing', sentence: 'Decided against, with the reason', open: 'false', rows: 0 },
    ]);
    // No totals anywhere a person reads (invariant 5).
    expect([...el.querySelectorAll('.gh')].some((head) => /\d/.test(head.textContent ?? ''))).toBe(
      false,
    );
  });

  it('keeps the rows in the answer’s order inside each group (our order)', async () => {
    const { el } = await render();
    const now = [...el.querySelectorAll('section.group')][0]!;
    expect(
      [...now.querySelectorAll('li[data-key]')].map((li) => li.getAttribute('data-key')),
    ).toEqual(['IDEA-3', 'IDEA-7', 'IDEA-9', 'IDEA-14', 'IDEA-12', 'IDEA-15']);
  });

  it('opens and closes a group by its head, and remembers it in this browser (wilco:ideas:closed)', async () => {
    const first = await render();
    await first.fold('Shipped');
    await first.fold('Now');
    expect(first.heads().map((head) => [head.name, head.open, head.rows])).toEqual([
      ['Now', 'false', 0],
      ['Next', 'true', 5],
      ['Later', 'true', 5],
      ['Not placed', 'true', 2],
      ['Shipped', 'true', 2],
      ['Not doing', 'false', 0],
    ]);
    const horizon = ideasBoard().fields[0]!;
    expect(JSON.parse(localStorage.getItem(CLOSED_KEY) ?? 'null')).toEqual([
      'not_doing',
      horizon.options[0]!.id,
    ]);
    first.el.remove();
    TestBed.resetTestingModule();
    const again = await render();
    expect(again.heads().map((head) => head.open)).toEqual([
      'false',
      'true',
      'true',
      'true',
      'true',
      'false',
    ]);
  });

  it('works without the browser’s storage: the done groups start closed and fold for the visit', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const { heads, fold } = await render();
    expect(heads().map((head) => head.open)).toEqual([
      'true',
      'true',
      'true',
      'true',
      'false',
      'false',
    ]);
    await fold('Not doing');
    expect(heads().at(-1)).toEqual({
      name: 'Not doing',
      sentence: 'Decided against, with the reason',
      open: 'true',
      rows: 1,
    });
  });

  it('shows twelve ideas of a group, then “Show more” with no number for the next twelve, focus on the first new row', async () => {
    const { el, fixture, heads } = await render(ideasBoard({ items: sixty() }));
    const later = () => [...el.querySelectorAll('section.group')][2]!;
    expect([heads()[2]?.rows, later().querySelector('.lmore button')?.textContent?.trim()]).toEqual(
      [12, 'Show more'],
    );
    later().querySelector<HTMLButtonElement>('.lmore button')?.click();
    await fixture.whenStable();
    const rows = later().querySelectorAll('li[data-key]');
    await vi.waitFor(() => expect(document.activeElement).toBe(rows[12]?.querySelector('a.title')));
    expect([rows.length, rows[12]?.classList.contains('wl-fade-in')]).toEqual([24, true]);
    later().querySelector<HTMLButtonElement>('.lmore button')?.click();
    await fixture.whenStable();
    later().querySelector<HTMLButtonElement>('.lmore button')?.click();
    await fixture.whenStable();
    expect([
      later().querySelectorAll('li[data-key]').length,
      later().querySelector('.lmore button'),
    ]).toEqual([40, null]);
  });

  it('ends an opened Shipped or Not doing group with the way to its older ideas in the plain list, filtered to its statuses', async () => {
    const { el, fold } = await render();
    await fold('Shipped');
    await fold('Not doing');
    const links = [...el.querySelectorAll<HTMLAnchorElement>('.older a')];
    expect(links.map((link) => [link.textContent?.trim(), link.getAttribute('href')])).toEqual([
      ['Older ideas are in the plain list', '/projects/IDEA/issues?status=Shipped'],
      ['Older ideas are in the plain list', '/projects/IDEA/issues?status=Not%20doing'],
    ]);
  });

  it('moves between titles with ↑ and ↓, across group heads: each row stays one tab stop', async () => {
    const { el } = await render();
    const titles = [...el.querySelectorAll<HTMLAnchorElement>('a.title')];
    const press = (key: string) =>
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
    titles[5]!.focus(); // the last of Now
    press('ArrowDown');
    expect(document.activeElement?.closest('li')?.getAttribute('data-key')).toBe('IDEA-18');
    press('ArrowUp');
    press('ArrowUp');
    expect(document.activeElement?.closest('li')?.getAttribute('data-key')).toBe('IDEA-12');
    titles[0]!.focus();
    press('ArrowUp');
    expect(document.activeElement).toBe(titles[0]);
    expect(
      titles.every((title) => title.closest('li')?.querySelectorAll('a, button').length === 1),
    ).toBe(true);
  });

  it('draws no head over the open ideas when the view is not grouped, Shipped and Not doing still last under theirs; names health groups by their words', async () => {
    const ungrouped = await render(
      ideasBoard({ view: { ...DEFAULT_VIEW, group: 'none', mine: false } }),
    );
    const sections = [...ungrouped.el.querySelectorAll('section.group')];
    expect([
      sections.length,
      sections[0]?.querySelector('h2'),
      sections[0]?.querySelectorAll('li[data-key]').length,
      ungrouped.heads().map((head) => head.name),
    ]).toEqual([3, null, 12, [null, 'Shipped', 'Not doing']]);
    ungrouped.el.remove();
    TestBed.resetTestingModule();
    const health = await render(
      ideasBoard({ view: { ...DEFAULT_VIEW, group: 'health', mine: false } }),
    );
    expect(health.heads().map((head) => head.name)).toEqual([
      'Off track',
      'At risk',
      'On track',
      'No update yet',
      'Shipped',
      'Not doing',
    ]);
  });

  it('reveals an idea just put in: its closed group opens, it is shown though past the twelfth, and it fades in', async () => {
    const items = sixty();
    const added = idea(200, 'Weekly delivery summary for each customer', 'Every Monday.', {
      stage: 'triage',
      horizon: 'Later',
      owner: null,
      raised: 'olek',
      created: '11-27',
    });
    const { el, fixture, fold } = await render(ideasBoard({ items }));
    await fold('Later');
    fixture.componentRef.setInput('board', ideasBoard({ items: [...items, added] }));
    await fixture.whenStable();
    expect(fixture.componentInstance.reveal('IDEA-200')).toBe('Later');
    await fixture.whenStable();
    const row = el.querySelector('li[data-key="IDEA-200"]');
    expect([
      row?.closest('section')?.querySelector('h2 button')?.getAttribute('aria-expanded'),
      row?.classList.contains('wl-fade-in'),
    ]).toEqual(['true', true]);
  });

  it('while the board is on its way, keeps a group head’s room above six skeleton rows', async () => {
    const { el } = await render(null);
    expect([
      el.querySelector('.gh-room')?.getAttribute('aria-hidden'),
      el.querySelectorAll('app-idea-list .skeleton li').length,
    ]).toEqual(['true', 6]);
  });
});
