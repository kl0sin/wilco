import { Component, LOCALE_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { groupIdeas, ideaMatches, type IdeaFilters, type IdeasBoard } from '@wilco/contracts';
import { fakeClock } from '../ui/atoms/testing';
import { Briefing } from './briefing';
import { dayWords } from './idea-words';
import { IDEAS, IDEA_FIELDS, STAGES, idea, ideaNumbered, ideasBoard } from './testing';

/** Friday 27 November 2026, 10:00 in the browser's zone (ideas plan, call 8). */
const CLOCK = new Date(2026, 10, 27, 10, 0);
const F = IDEA_FIELDS;
const by = `field:${F.horizon.id}`;

@Component({
  imports: [Briefing],
  template: `<app-briefing
    [board]="board()"
    [now]="now"
    (opened)="opened.push($event)"
    (rest)="rest.push($event)"
    ><p empty i18n>No idea matches these filters.</p>
    <p foot i18n>the adder</p></app-briefing
  >`,
})
class Host {
  readonly board = signal<IdeasBoard>(ideasBoard());
  readonly now = CLOCK;
  readonly opened: string[] = [];
  readonly rest: string[] = [];
}

async function render(board: IdeasBoard = ideasBoard()) {
  const fixture = TestBed.createComponent(Host);
  const pass = fakeClock(fixture);
  vi.setSystemTime(CLOCK);
  fixture.componentInstance.board.set(board);
  document.body.append(fixture.nativeElement as HTMLElement);
  await pass(0);
  const el = fixture.nativeElement as HTMLElement;
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const section = (key: string) => el.querySelector<HTMLElement>(`section[data-group="${key}"]`);
  const keys = (key: string) =>
    [...(section(key)?.querySelectorAll<HTMLElement>('[data-key]') ?? [])].map(
      (item) => item.dataset['key'],
    );
  return { fixture, el, pass, words, section, keys };
}

/** The list's group of that key under the same board, as the list draws it. */
const listGroup = (board: IdeasBoard, key: string) =>
  groupIdeas(board.items, board.view.group, board.fields, board.statuses)
    .find((group) => group.key === key)
    ?.items.map((row) => row.key)
    .sort();
const filtered = (filters: IdeaFilters) => {
  const board = ideasBoard();
  return { ...board, items: board.items.filter((row) => ideaMatches(row, filters, board.fields)) };
};
const now = F.horizon.options[0]!.id;
const next = F.horizon.options[1]!.id;
const later = F.horizon.options[2]!.id;

describe('Briefing', () => {
  afterEach(() => document.querySelectorAll('app-briefing').forEach((each) => each.remove()));

  it('heads the page “The week in ideas” with today’s date in its lead', async () => {
    const { el, words } = await render();
    expect(words(el.querySelector('h2'))).toBe('The week in ideas');
    expect(words(el.querySelector('header p'))).toBe(
      'Friday 27 November. What we are doing now, what comes next and later, and what shipped, in the list’s order. Every line opens the idea.',
    );
  });

  it('draws the list’s groups by Horizon in its option order, with the list’s names and sentences and no count', async () => {
    const { el, words } = await render();
    const heads = [...el.querySelectorAll('section > h3')].map((head) => words(head));
    expect(heads).toEqual([
      'Now Being built, or about to be',
      'Next Agreed, starting after what is now',
      'Later Worth doing, not planned yet',
      'Not placed Waiting for a place on a horizon',
      'Shipped Delivered lately',
      'Not doing Decided against, with the reason',
    ]);
    expect(heads.join(' ')).not.toMatch(/\d/);
  });

  it('holds in Now exactly the list’s Now under the same filters, each idea a paragraph under its stage', async () => {
    for (const filters of [
      {},
      { health: ['on_track'] },
      { owner: [IDEAS[0]!.owner!.id] },
    ] as IdeaFilters[]) {
      const board = filtered(filters);
      const { keys, section, words } = await render(board);
      expect(keys(now).sort()).toEqual(listGroup(board, now));
      if (!filters.health && !filters.owner)
        expect([...section(now)!.querySelectorAll('h4.sub')].map((sub) => words(sub))).toEqual([
          'Being built',
          'Being worked out',
        ]);
      document.querySelectorAll('app-briefing').forEach((each) => each.remove());
    }
  });

  it('draws a full paragraph: the title, the health and the share with its “from”, the owner, the sentence signed', async () => {
    const { el, words } = await render();
    const item = el.querySelector<HTMLElement>('[data-key="IDEA-3"]')!;
    expect(words(item.querySelector('h4 a'))).toBe('Drivers can work a whole shift without signal');
    const meta = item.querySelector('.meta')!;
    expect(
      ['app-health', '.share b', '.share .from', '.person'].map((part) =>
        words(meta.querySelector(part)),
      ),
    ).toEqual(['On track', '37% done', 'from 27% a week ago', 'Jan S.']);
    expect(words(item.querySelector('p.say'))).toBe(
      '“Tunnel test passed at the Northgate depot; car parks are next week.” Jan S., Tue 24 Nov',
    );
  });

  it('words its days in the app’s locale (LOCALE_ID), as the list’s rows do', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: LOCALE_ID, useValue: 'pl-PL' }] });
    const { el, words } = await render();
    const long = (part: 'weekday' | 'month') =>
      new Intl.DateTimeFormat('pl-PL', { [part]: 'long' })
        .formatToParts(CLOCK)
        .find((each) => each.type === part)!.value;
    const said = ideaNumbered(3).latestUpdate!;
    expect([
      words(el.querySelector('header p')).split('.')[0],
      words(el.querySelector('[data-key="IDEA-3"] p.say .by')),
    ]).toEqual([
      `${long('weekday')} 27 ${long('month')}`,
      `Jan S., ${dayWords(said.occurredAt, CLOCK, 'pl-PL')}`,
    ]);
    expect(dayWords(said.occurredAt, CLOCK, 'pl-PL')).not.toBe(
      dayWords(said.occurredAt, CLOCK, 'en-US'),
    );
  });

  it('signs every sentence it draws, Next and Later included', async () => {
    const { el } = await render();
    const said = [...el.querySelectorAll<HTMLElement>('section p.say')];
    expect(said.length).toBeGreaterThan(10);
    for (const line of said) expect(line.querySelector('.by')?.textContent?.trim()).toBeTruthy();
  });

  it('draws Next and Later as short lines, Next with the share, holding the list’s groups', async () => {
    const board = ideasBoard();
    const { keys, section } = await render(board);
    expect(keys(next).sort()).toEqual(listGroup(board, next));
    expect(keys(later).sort()).toEqual(listGroup(board, later));
    expect(section(next)!.querySelectorAll('.short').length).toBe(keys(next).length);
    expect(section(next)!.querySelector('[data-key="IDEA-24"] .share')).not.toBeNull();
    expect(section(later)!.querySelector('.share')).toBeNull();
  });

  it('draws the newest six of Later, then the way to the rest in the list', async () => {
    const extra = [50, 51, 52].map((n) =>
      idea(n, `Later idea ${n}`, 'A pitch.', {
        stage: 'triage',
        horizon: 'Later',
        owner: null,
        raised: 'olek',
        created: `01-0${n - 49}`,
      }),
    );
    const board = ideasBoard({ items: [...IDEAS, ...extra] });
    const { el, keys, section, fixture, pass } = await render(board);
    expect(keys(later)).toHaveLength(6);
    expect(keys(later)).not.toContain('IDEA-50');
    const link = section(later)!.querySelector<HTMLAnchorElement>('a.rest')!;
    expect(link.textContent?.trim()).toBe('The rest of Later is in the list');
    link.click();
    await pass(0);
    expect(fixture.componentInstance.rest).toEqual([later]);
    expect(el.querySelector(`section[data-group="${now}"] a.rest`)).toBeNull();
  });

  it('draws Not placed with who raised each, Shipped with its day and note, Not doing with its reason, signed', async () => {
    const { section, words } = await render();
    expect(words(section('none')!.querySelector('[data-key="IDEA-38"] .say .by'))).toMatch(
      /^Raised by /,
    );
    const shipped = section('shipped')!.querySelector('.short')!;
    expect([words(shipped.querySelector('a')), words(shipped.querySelector('.ended'))]).toEqual([
      'Routes come in from the planner without a spreadsheet',
      'Thu 12 Nov',
    ]);
    expect(shipped.querySelector('.say .by')).not.toBeNull();
    expect(words(section('not_doing')!.querySelector('.say'))).toBe(
      'Every customer we asked takes the digital note; printers at five depots would cost more than they save. Anna K.',
    );
  });

  it('keeps a renamed Now in full with its sentence, and draws an option with no role in full, in the option order', async () => {
    const urgent = {
      id: '019aa0c0-0000-7000-8000-000000000899',
      label: 'Urgent',
      color: 'st-todo' as const,
      retired: false,
    };
    const horizon = {
      ...F.horizon,
      options: [
        urgent,
        { ...F.horizon.options[0]!, label: 'This quarter' },
        ...F.horizon.options.slice(1),
      ],
    };
    const items = IDEAS.map((row) =>
      row.key === 'IDEA-12' || row.key === 'IDEA-15'
        ? { ...row, customValues: { ...row.customValues, [F.horizon.id]: urgent.id } }
        : row,
    );
    const board = ideasBoard({
      fields: Object.values(F).map((field) => (field.id === F.horizon.id ? horizon : field)),
      items,
    });
    const { el, keys, section, words } = await render(board);
    const heads = [...el.querySelectorAll('section > h3')].map((head) => words(head));
    expect(heads.slice(0, 2)).toEqual(['Urgent', 'This quarter Being built, or about to be']);
    expect(keys(urgent.id).sort()).toEqual(listGroup(board, urgent.id));
    expect(section(urgent.id)!.querySelectorAll('article.full').length).toBe(2);
    expect(section(urgent.id)!.querySelector('h4.sub')).toBeNull();
    expect(section(now)!.querySelectorAll('article.full').length).toBe(keys(now).length);
  });

  it('is grouped by stage when no field has the horizon role', async () => {
    const board = ideasBoard({
      fields: Object.values(F).map((field) =>
        field.id === F.horizon.id ? { ...field, retiredAt: '2026-11-20T09:00:00.000Z' } : field,
      ),
    });
    const { el, words } = await render(board);
    expect([...el.querySelectorAll('section > h3')].map((head) => words(head))[0]).toBe(
      `${STAGES.triage.name} Nobody has placed these yet`,
    );
  });

  it('opens a title through the page (openIdea) on a plain click and leaves a modified click to the browser', async () => {
    const { el, fixture, pass } = await render();
    const title = el.querySelector<HTMLAnchorElement>('[data-key="IDEA-3"] h4 a')!;
    expect(title.getAttribute('href')).toBe('/issues/IDEA-3');
    title.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }),
    );
    title.click();
    await pass(0);
    expect(fixture.componentInstance.opened).toEqual(['IDEA-3']);
  });

  it('offers no Update and no editing: its only controls are the titles and the way to the rest', async () => {
    const { el } = await render();
    expect(el.querySelectorAll('section button, section select, section input')).toHaveLength(0);
  });

  it('draws what the page gives it when nothing matches, and its foot', async () => {
    const { el, words } = await render({ ...ideasBoard(), items: [] });
    expect(el.querySelectorAll('section')).toHaveLength(0);
    expect(words(el.querySelector('[empty]'))).toBe('No idea matches these filters.');
    expect(words(el.querySelector('[foot]'))).toBe('the adder');
  });

  it('marks nothing as a count: no number of ideas anywhere', async () => {
    const { el } = await render();
    const text = el.textContent ?? '';
    expect(text).not.toMatch(/\b\d+ ideas?\b/);
    expect(by).toContain('field:');
  });
});
