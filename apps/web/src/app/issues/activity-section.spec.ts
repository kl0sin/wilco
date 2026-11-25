import { DATE_PIPE_DEFAULT_OPTIONS } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import type { ActivityItem, ActivityShow, Comment } from '@wilco/contracts';
import { ANNOUNCE_DELAY_MS } from '../ui/atoms/announce';
import { BUSY_DELAY_MS } from '../ui/atoms/button';
import { ActivitySection } from './activity-section';
import { FLEET } from './testing';

type HistoryEntry = Extract<ActivityItem, { type: 'change' }>;
const created: HistoryEntry = {
  type: 'change',
  requestId: '019aa0c0-0000-7000-8000-000000000600',
  occurredAt: '2026-11-10T09:15:00.000Z',
  actor: { id: '019aa0c0-0000-7000-8000-000000000101', name: 'Anna K.', image: null },
  via: 'web',
  clientName: null,
  changes: [
    { kind: 'created', field: null, oldId: null, newId: null, oldDisplay: null, newDisplay: null },
  ],
};

const comment = (n: number, occurredAt: string, extra: Partial<Comment> = {}): ActivityItem => ({
  type: 'comment',
  id: `019aa0c0-0000-7000-8000-0000000009${String(n).padStart(2, '0')}`,
  issueKey: 'DSP-14',
  author: created.actor!,
  occurredAt,
  via: 'web',
  clientName: null,
  body: '1. first\n2. second',
  version: 1,
  editedAt: null,
  deleted: null,
  ...extra,
});

async function render(
  hasMore: boolean,
  entries: ActivityItem[] = [created],
  show: ActivityShow = 'changes',
) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: DATE_PIPE_DEFAULT_OPTIONS, useValue: { timezone: 'UTC' } }],
  });
  const fixture = TestBed.createComponent(ActivitySection);
  fixture.componentRef.setInput('items', entries);
  fixture.componentRef.setInput('show', show);
  fixture.componentRef.setInput('statuses', FLEET.statuses);
  fixture.componentRef.setInput('hasMore', hasMore);
  const more = vi.fn();
  fixture.componentInstance.more.subscribe(more);
  const shows: ActivityShow[] = [];
  fixture.componentInstance.showChange.subscribe((choice) => shows.push(choice));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
  const earlier = () =>
    [...el.querySelectorAll('button')].find((button) => text(button) === 'Show earlier changes');
  return { fixture, el, text, more, earlier, shows };
}

describe('ActivitySection', () => {
  it('shows the heading, the lead and the list', async () => {
    const { el, text } = await render(false);
    expect([
      text(el.querySelector('h2')),
      text(el.querySelector('.head + p')),
      el.querySelector('.head + p')?.classList.contains('wl-lead'),
      el.querySelectorAll('ol[aria-label="Activity"] li').length,
      el.querySelector('.card'),
      el.querySelector('ol')?.closest('.wl-card') !== null,
    ]).toEqual([
      'Activity',
      'Every change is kept with who made it, when and how.',
      false,
      1,
      null,
      true,
    ]);
  });

  it('offers Show earlier changes inside the card only while there are more, without a number', async () => {
    const more = await render(true);
    const button = more.earlier();
    expect([
      !!button?.closest('.box'),
      button?.closest('ol'),
      button?.classList.contains('wl-link'),
      /\d/.test(more.text(button) ?? ''),
    ]).toEqual([true, null, true, false]);
    const done = await render(false);
    expect(done.earlier()).toBeUndefined();
  });

  it('emits more once per press', async () => {
    const { earlier, more } = await render(true);
    earlier()?.click();
    earlier()?.click();
    expect(more.mock.calls.length).toBe(2);
  });

  it('draws no empty card for a history without entries', async () => {
    const { el } = await render(false, []);
    expect([el.querySelector('h2') !== null, el.querySelector('.box')]).toEqual([true, null]);
  });

  it('says politely that earlier changes are loading once the wait lasts, and nothing for a quick answer', async () => {
    const { fixture } = await render(true);
    const said = () => document.getElementById('wl-announcer')?.textContent ?? '';
    fixture.componentRef.setInput('loading', true);
    await fixture.whenStable();
    fixture.componentRef.setInput('loading', false);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, BUSY_DELAY_MS + ANNOUNCE_DELAY_MS + 50));
    expect(said()).not.toBe('Loading earlier changes…');
    fixture.componentRef.setInput('loading', true);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, BUSY_DELAY_MS + ANNOUNCE_DELAY_MS + 50));
    expect(said()).toBe('Loading earlier changes…');
  });

  it('finds the row of an entry by its place, for focus', async () => {
    const second = { ...created, requestId: '019aa0c0-0000-7000-8000-000000000601' };
    const { fixture, el } = await render(false, [created, second]);
    const section = fixture.componentInstance;
    expect([section.row(1) === el.querySelectorAll('ol > li')[1], section.row(2)]).toEqual([
      true,
      null,
    ]);
  });

  it('finds the shown row of an entry when order moves fold (plan decision 40)', async () => {
    const move = (n: number, minute: number): HistoryEntry => ({
      ...created,
      requestId: `019aa0c0-0000-7000-8000-00000000063${n}`,
      occurredAt: `2026-11-20T09:0${minute}:00.000Z`,
      changes: [
        {
          kind: 'field_changed',
          field: 'rank',
          oldId: null,
          newId: null,
          oldDisplay: null,
          newDisplay: `after FLT-${n}`,
        },
      ],
    });
    // Shown: move 3 (holding 2 and 1), then created. A page that arrived at index 1 or 2 starts inside the fold.
    const { fixture, el } = await render(false, [move(3, 3), move(2, 2), move(1, 1), created]);
    const rows = [...el.querySelectorAll('ol > li')];
    const section = fixture.componentInstance;
    expect([rows.length, section.row(1) === rows[1], section.row(3) === rows[1]]).toEqual([
      2,
      true,
      true,
    ]);
  });

  it('offers the filter as three toggles in a group named Show, beside the heading, one pressed', async () => {
    const { el, text } = await render(false, [created], 'comments');
    const group = el.querySelector('[role="group"]');
    const buttons = [...(group?.querySelectorAll('button') ?? [])];
    expect([
      group?.getAttribute('aria-label'),
      group?.classList.contains('wl-segmented'),
      group?.parentElement === el.querySelector('h2')?.parentElement,
      buttons.map((button) => [text(button), button.getAttribute('aria-pressed')]),
    ]).toEqual([
      'Show',
      true,
      true,
      [
        ['Everything', 'false'],
        ['Comments', 'true'],
        ['Changes', 'false'],
      ],
    ]);
  });

  it('asks for another filter on a click, keeps focus on the pressed button, and asks nothing for the one shown', async () => {
    const { el, fixture, shows } = await render(false, [created], 'everything');
    const button = (name: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('[role="group"] button')].find(
        (each) => each.textContent?.trim() === name,
      )!;
    button('Comments').focus();
    button('Comments').click();
    button('Everything').click();
    await fixture.whenStable();
    expect([shows, document.activeElement === button('Comments')]).toEqual([['comments'], true]);
  });

  it('marks the list busy while another filter’s page is on its way', async () => {
    const { el, fixture } = await render(false);
    expect(el.querySelector('ol.wl-entries')?.closest('[aria-busy="true"]')).toBeNull();
    fixture.componentRef.setInput('switching', true);
    await fixture.whenStable();
    expect(el.querySelector('.box')?.getAttribute('aria-busy')).toBe('true');
  });

  it.each([
    ['everything', 'Show earlier comments and changes', 'Loading earlier comments and changes…'],
    ['comments', 'Show earlier comments', 'Loading earlier comments…'],
    ['changes', 'Show earlier changes', 'Loading earlier changes…'],
  ] as const)('words the foot by the filter: %s', async (show, words, busy) => {
    const { el, fixture, text } = await render(true, [created], show);
    const foot = el.querySelector('app-entries-foot');
    const before = text(foot);
    fixture.componentRef.setInput('loading', true);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, BUSY_DELAY_MS + ANNOUNCE_DELAY_MS + 50));
    expect([before, document.getElementById('wl-announcer')?.textContent]).toEqual([words, busy]);
  });

  it('draws no card under Comments on an issue without comments (plan decision 9)', async () => {
    const { el } = await render(false, [], 'comments');
    expect([el.querySelector('[role="group"]') !== null, el.querySelector('.box')]).toEqual([
      true,
      null,
    ]);
  });

  it('clips the card without making it a scroll container', async () => {
    const { el } = await render(false);
    expect(getComputedStyle(el.querySelector('.box')!).overflow).toBe('clip');
  });

  it('finds the row of an entry when a comment stands between folded moves, never a list inside a comment', async () => {
    const move = (n: number, minute: number): ActivityItem => ({
      ...created,
      requestId: `019aa0c0-0000-7000-8000-00000000064${n}`,
      occurredAt: `2026-11-20T09:0${minute}:00.000Z`,
      changes: [
        {
          kind: 'field_changed',
          field: 'rank',
          oldId: null,
          newId: null,
          oldDisplay: null,
          newDisplay: `after FLT-${n}`,
        },
      ],
    });
    // Shown: the comment (its body a numbered list), move 3 (holding 2), move 1, created.
    const { fixture, el } = await render(
      false,
      [
        comment(1, '2026-11-20T09:05:00.000Z'),
        move(3, 3),
        move(2, 2),
        comment(2, '2026-11-20T09:01:30.000Z'),
        move(1, 1),
        created,
      ],
      'everything',
    );
    const rows = [...el.querySelectorAll('ol.wl-entries > li')];
    const section = fixture.componentInstance;
    expect([
      rows.length,
      section.row(0) === rows[0],
      section.row(1) === rows[1],
      section.row(2) === rows[2], // move 2 folded: the first row shown from there on, the comment
      section.row(4) === rows[3],
    ]).toEqual([5, true, true, true, true]);
  });
});
