import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { ForYouItem } from '@wilco/contracts';
import { NOW } from '../ui/format/now';
import { DeskRow, type DeskGroup } from './desk-row';
import {
  FY_ANNA,
  FY_FOLLOW,
  FY_MAJA,
  FY_NEEDS,
  FY_NOW,
  FY_PIOTR,
  FY_TOM,
  FY_WORK,
  fyAct,
  fyAt,
  fyItem,
} from './testing';

@Component({
  imports: [DeskRow],
  template: `<div
    class="wl-card"
    style="container: desk / inline-size"
    [style.inline-size.px]="width()"
  >
    <table>
      <tbody>
        <tr
          appDeskRow
          [item]="item()"
          [me]="me"
          [group]="group()"
          [open]="open()"
          [opened]="opened()"
          [acted]="acted()"
          [place]="place()"
          [status]="status()"
        ></tr>
      </tbody>
    </table>
  </div>`,
})
class Host {
  readonly item = input.required<ForYouItem>();
  readonly group = input<DeskGroup>('needs');
  readonly open = input(false);
  readonly opened = input(false);
  readonly acted = input<string | null>(null);
  readonly place = input<string | null>(null);
  readonly status = input<{ name: string; color: string } | null>(null);
  readonly width = input(1200);
  protected readonly me = FY_ANNA.id;
}

interface More {
  group?: DeskGroup;
  open?: boolean;
  opened?: boolean;
  acted?: string | null;
  place?: string | null;
  status?: { name: string; color: string } | null;
  width?: number;
}

async function render(item: ForYouItem, more: More = {}) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: NOW, useValue: () => FY_NOW }],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentRef.setInput('item', item);
  for (const [name, value] of Object.entries(more)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  const row = (fixture.nativeElement as HTMLElement).querySelector('tr') as HTMLTableRowElement;
  return { row, fixture };
}

const words = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim();
const cell = (row: Element, name: string) => row.querySelector(`td.${name}`);
const work = (key: string) =>
  Object.values(FY_WORK)
    .flat()
    .find((item) => item.issue.key === key) as ForYouItem;
const byKey = (key: string) =>
  [...FY_NEEDS, ...FY_FOLLOW].find((item) => item.issue.key === key) as ForYouItem;

describe('DeskRow (2026-12-21 For you home design, "The columns")', () => {
  it('draws the five cells: the status in words, the key and the title as the link, where it stands, the plan, the last move', async () => {
    const { row } = await render(work('DSP-210'), { group: 'waiting' });
    expect([row.classList.contains('wl-row'), row.dataset['forYou']]).toEqual([true, 'DSP-210']);
    expect([...row.querySelectorAll('td')].map((td) => td.className.split(' ')[0])).toEqual([
      'status',
      'issue',
      'where',
      'plan',
      'when',
    ]);
    expect(cell(row, 'status')?.querySelector('app-status-glyph')).not.toBeNull();
    expect(words(cell(row, 'status'))).toBe('Review');
    expect(cell(row, 'issue')?.querySelector('app-issue-key')?.getAttribute('data-size')).toBe(
      'sm',
    );
    const link = cell(row, 'issue')?.querySelector('a.title');
    expect([words(link), link?.getAttribute('href'), link?.getAttribute('data-peek')]).toEqual([
      'Webhook for route changes',
      '/issues/DSP-210',
      'DSP-210',
    ]);
    expect(words(cell(row, 'where'))).toBe('#1163 waits for Jan S.’s review');
    expect(words(cell(row, 'plan'))).toBe('Sprint 2 · 1.1');
    expect(words(cell(row, 'when'))).toBe('Fri 27 Nov');
  });

  it('draws an idea with its Ideas glyph, its stage and its place', async () => {
    const { row } = await render(work('IDEA-7'), {
      group: 'progress',
      place: 'in Dispatch’s ideas',
    });
    expect(cell(row, 'status')?.querySelector('app-status-glyph')).toBeNull();
    expect(cell(row, 'status')?.querySelector('app-type-icon')).not.toBeNull();
    expect(words(cell(row, 'status'))).toBe('Being worked out');
    expect(words(cell(row, 'issue')?.querySelector('.place'))).toBe('in Dispatch’s ideas');
    expect(row.querySelector('a')?.getAttribute('href')).toBe('/issues/IDEA-7');
  });

  it('says the acts, then the fact line, on a Needs-you row that is mine', async () => {
    const item = fyItem(
      'DSP-215',
      'Audit trail for manual ETA overrides',
      [fyAct('created_assigned_you', FY_PIOTR, fyAt(27, 18, 5))],
      { status: 'todo', stands: work('DSP-215').stands, plan: work('DSP-215').plan },
    );
    const { row } = await render(item);
    const where = cell(row, 'where');
    expect(words(where?.querySelector('.why'))).toBe('Piotr created it and assigned it to you');
    expect(where?.querySelector('.why app-face')).not.toBeNull();
    expect(words(where?.querySelector('.fact'))).toBe(
      'Blocked by DSP-207, In progress with Jan S.',
    );
    // The blocker's key is drawn as a key, the comma right after it.
    expect(where?.querySelector('.fact app-issue-key')?.textContent?.trim()).toBe('DSP-207');
    expect(where?.querySelector('.fact')?.textContent).toContain('DSP-207, In progress');
    expect(words(cell(row, 'plan'))).toBe('Sprint 2 · 1.2');
  });

  it('says the fact line alone on a row of my work with no act', async () => {
    const { row } = await render(work('DSP-212'), { group: 'next' });
    expect(cell(row, 'where')?.querySelector('.why')).toBeNull();
    expect(words(cell(row, 'where'))).toBe('Moved back by Maja W. on Thu 26 Nov');
    const { row: plain } = await render(work('DPF-3'), { group: 'next' });
    expect(words(cell(plain, 'where'))).toBe('');
    expect(words(cell(plain, 'plan'))).toBe('');
  });

  it('has the title at 600 only on a Needs-you row not opened or still asked, 400 on my work, text2 on Done lately and Moved', async () => {
    const fresh = (await render(byKey('DSP-253'))).row;
    expect([fresh.classList.contains('unread'), fresh.classList.contains('faded')]).toEqual([
      true,
      false,
    ]);
    const opened = (await render(byKey('DPF-88'))).row;
    expect([opened.classList.contains('unread'), opened.classList.contains('faded')]).toEqual([
      false,
      true,
    ]);
    const asked = (
      await render({
        ...byKey('DPF-88'),
        waits: {
          since: fyAt(27, 14, 2),
          by: FY_TOM,
          commentId: '019aa0c0-0000-7000-8000-0000000000d1',
        },
      })
    ).row;
    expect(asked.classList.contains('unread')).toBe(true);
    const mine = (await render(work('DSP-216'), { group: 'progress' })).row;
    expect(['unread', 'faded', 'quiet'].map((name) => mine.classList.contains(name))).toEqual([
      false,
      false,
      false,
    ]);
    // A row of my work that tells a move by someone else, not opened, stays 400.
    const moved = (await render({ ...byKey('DSP-214'), opened: false }, { group: 'progress' })).row;
    expect(moved.classList.contains('unread')).toBe(false);
    for (const group of ['done', 'follow'] as const) {
      const quiet = (await render(work('DSP-239'), { group })).row;
      expect(quiet.classList.contains('quiet')).toBe(true);
    }
    expect(fresh.querySelector('[class*="mark"], [class*="band"]')).toBeNull();
  });

  it('says the last move as the act’s time, else the day it reached its status as "Wed 25 Nov"', async () => {
    const told = (await render(byKey('DSP-253'))).row;
    expect(words(cell(told, 'when'))).toBe('Fri 27 Nov');
    expect(cell(told, 'when')?.querySelector('time')?.getAttribute('datetime')).toBe(
      byKey('DSP-253').at,
    );
    const today = (await render({ ...byKey('DSP-253'), at: fyAt(30, 8, 40) })).row;
    expect(words(cell(today, 'when'))).toBe('1 hour ago');
    const day = (await render(work('DSP-216'), { group: 'progress' })).row;
    expect(words(cell(day, 'when'))).toBe('Wed 25 Nov');
    // The person's own act in the pane is no move by someone else: the row keeps its day, whenever it reached its status.
    const acted = (
      await render(
        { ...work('DSP-216'), at: fyAt(30, 8, 40) },
        { group: 'progress', acted: 'You sent it to In progress at 09:42' },
      )
    ).row;
    expect(words(cell(acted, 'when'))).toBe('Mon 30 Nov');
  });

  it('shows a newer status from the pane in place, with no move', async () => {
    const { row } = await render(work('DPF-3'), {
      group: 'next',
      status: { name: 'In progress', color: 'st-progress' },
    });
    expect(words(cell(row, 'status'))).toBe('In progress');
    expect(cell(row, 'status')?.querySelector('.name')?.classList.contains('wl-fade-in')).toBe(
      true,
    );
  });

  it('says a request’s due time on the plan, late in the danger tint', async () => {
    const due = (await render(work('DSP-242'), { group: 'next' })).row;
    expect(words(cell(due, 'plan'))).toBe('Reply by 13:00');
    expect(cell(due, 'plan')?.querySelector('.late')).toBeNull();
    expect(words(cell(due, 'issue')?.querySelector('.company'))).toBe('Northwind');
    const base = work('DSP-242');
    const late = (
      await render(
        {
          ...base,
          issue: {
            ...base.issue,
            request: {
              ...base.issue.request!,
              clock: { kind: 'due', target: 'solve', at: fyAt(30, 9, 0), soonAt: fyAt(30, 8, 0) },
            },
          },
          plan: { sprint: 'Sprint 2', release: null },
        },
        { group: 'next' },
      )
    ).row;
    expect(words(cell(late, 'plan'))).toBe('Sprint 2 · Solve late');
    expect(words(cell(late, 'plan')?.querySelector('.late'))).toBe('Solve late');
  });

  it('keeps the waiting words and Nothing to answer, and the acted line over the reason', async () => {
    const waiting = {
      ...byKey('DPF-88'),
      acts: [fyAct('mentioned', FY_TOM, fyAt(27, 14, 2))],
      waits: {
        since: fyAt(27, 14, 2),
        by: FY_TOM,
        commentId: '019aa0c0-0000-7000-8000-0000000000d2',
      },
    } as ForYouItem;
    const { row } = await render(waiting, { opened: true });
    expect(words(row.querySelector('.why .reason'))).toMatch(
      /^Waiting on your answer since Fri 27 Nov · Tom R\. mentioned you/,
    );
    expect(words(row.querySelector('.why button.release'))).toBe('Nothing to answer');
    const acted = (
      await render(byKey('DSP-253'), { opened: true, acted: 'You commented at 09:41' })
    ).row;
    expect(words(acted.querySelector('.why .acted'))).toBe('You commented at 09:41');
    const said = acted.querySelector('.why .said');
    expect([said?.classList.contains('gone'), said?.getAttribute('aria-hidden')]).toEqual([
      true,
      'true',
    ]);
    // A row of my work with no act says the line alone.
    const mine = (
      await render(work('DPF-3'), { group: 'next', acted: 'You sent it to In progress at 09:42' })
    ).row;
    expect(words(mine.querySelector('.why'))).toBe('You sent it to In progress at 09:42');
  });

  it('describes the link with its cells', async () => {
    const { row } = await render(work('DSP-242'), { group: 'next' });
    const link = row.querySelector('a.title');
    const described = (link?.getAttribute('aria-describedby') ?? '').split(' ');
    expect(described.map((id) => words(row.querySelector(`#${id}`)))).toEqual([
      'DSP-242',
      'To do',
      expect.stringMatching(/^Request of Northwind\. Reply due in .+\.$/),
      'Reply by 13:00',
      'Fri 27 Nov',
    ]);
  });

  it('wraps a 120-character title and a long fact line whole, nothing cut, in a 390 px card', async () => {
    const title =
      'Route sheet export leaves out the last stop when a driver swaps vans at the depot and the dispatcher reprints it later';
    expect(title.length).toBeGreaterThanOrEqual(110);
    const base = work('DSP-215');
    const { row } = await render(
      {
        ...base,
        issue: { ...base.issue, title, customer: 'Northwind Logistics and Freight Forwarding' },
        stands: {
          kind: 'blocked',
          blocker: {
            key: 'DSP-1234',
            status: 'Waiting for parts from the depot',
            assignee: FY_MAJA,
          },
          more: false,
        },
      },
      { group: 'blocked', width: 390 },
    );
    expect(words(row.querySelector('a.title'))).toBe(title);
    expect(words(row.querySelector('.company'))).toBe('Northwind Logistics and Freight Forwarding');
    expect(words(row.querySelector('.fact'))).toBe(
      'Blocked by DSP-1234, Waiting for parts from the depot with Maja W.',
    );
    for (const part of row.querySelectorAll('td, .title, .company, .fact')) {
      const style = getComputedStyle(part);
      expect([style.textOverflow, style.whiteSpace], part.className).not.toContain('ellipsis');
      if (!part.classList.contains('when')) expect(style.whiteSpace).not.toBe('nowrap');
    }
  });
});
